import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AccountRegistrationEvent, EventBus, IdentifierChangeRequestEvent, Logger, PasswordResetEvent, RequestContext, User } from '@vendure/core';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertLocalDevelopment } from '../../environment';
import { dedupeKeys } from '../mail/mail-keys';
import { DEV_OUTBOX_DIRECTORY } from '../mail/mail-transport';
import { MailService } from '../mail/mail.service';

export type DevelopmentMessage = {
  id: string; createdAt: string; kind: string; recipient: string; subject: string; body: string; url: string;
};

type AccountMailKind = 'verification' | 'password-reset' | 'email-change';

/**
 * Account mail (verification, password reset, email change) rides the durable MailService like every other
 * message; the JSON written to the private dev outbox is unchanged. This service keeps two jobs: translating
 * Vendure's account events into outbox rows, and reading the dev outbox for the SuperAdmin-only inbox.
 */
@Injectable()
export class LocalOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly directory = DEV_OUTBOX_DIRECTORY;
  private readonly subscriptions: Array<{ unsubscribe(): void }> = [];
  constructor(private readonly events: EventBus, private readonly mail: MailService) {}

  onModuleInit() {
    // Vendure ofType emits only after an active transaction commits. A rolled-back
    // registration/reset must never produce a message containing an unusable token.
    this.subscriptions.push(this.events.ofType(AccountRegistrationEvent).subscribe(event => this.enqueueWrite(event.ctx, event.user, 'verification')));
    this.subscriptions.push(this.events.ofType(PasswordResetEvent).subscribe(event => this.enqueueWrite(event.ctx, event.user, 'password-reset')));
    this.subscriptions.push(this.events.ofType(IdentifierChangeRequestEvent).subscribe(event => this.enqueueWrite(event.ctx, event.user, 'email-change')));
  }

  onModuleDestroy() { for (const subscription of this.subscriptions) subscription.unsubscribe(); }

  private enqueueWrite(ctx: RequestContext, user: User, kind: AccountMailKind) {
    void this.record(ctx, user, kind).catch(() => Logger.error('A local development message could not be queued. Retry the verification/reset request.', 'LocalOutbox'));
  }

  private async record(ctx: RequestContext, user: User, kind: AccountMailKind) {
    assertLocalDevelopment('Private local message outbox');
    const native = user.getNativeAuthenticationMethod(false);
    const token = kind === 'verification' ? native?.verificationToken : kind === 'password-reset' ? native?.passwordResetToken : native?.identifierChangeToken;
    if (!native || !token) return;
    await this.mail.enqueue(ctx, {
      kind,
      to: kind === 'email-change' ? native.pendingIdentifier ?? native.identifier : native.identifier,
      data: { token },
      dedupeKey: dedupeKeys.account(kind, user.id, token),
    });
  }

  async list(take = 25): Promise<DevelopmentMessage[]> {
    assertLocalDevelopment('Read private local outbox');
    let names: string[];
    try { names = await fs.readdir(this.directory); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    const limit = Math.max(1, Math.min(take, 100));
    // The directory only ever grows during development. Stat every file (cheap), then read and parse only the newest few.
    const files = (await Promise.all(names.filter(name => /^[a-f0-9-]{36}\.json$/.test(name)).map(async name => {
      const stat = await fs.stat(path.join(this.directory, name)).catch(() => null);
      return stat ? { name, modified: stat.mtimeMs } : null;
    }))).filter((file): file is { name: string; modified: number } => file !== null).sort((a, b) => b.modified - a.modified).slice(0, limit);
    const messages = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(this.directory, file.name), 'utf8')) as DevelopmentMessage));
    return messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
