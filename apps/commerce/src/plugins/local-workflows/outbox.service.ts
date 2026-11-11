import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AccountRegistrationEvent, EventBus, IdentifierChangeRequestEvent, Logger, PasswordResetEvent, User } from '@vendure/core';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertLocalDevelopment, commerceDirectory, readEnvironment } from '../../environment';

export type DevelopmentMessage = {
  id: string; createdAt: string; kind: string; recipient: string; subject: string; body: string; url: string;
};

@Injectable()
export class LocalOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly directory = path.join(commerceDirectory, 'private/dev-outbox');
  private readonly subscriptions: Array<{ unsubscribe(): void }> = [];
  constructor(private readonly events: EventBus) {}

  onModuleInit() {
    // Vendure ofType emits only after an active transaction commits. A rolled-back
    // registration/reset must never produce a message containing an unusable token.
    this.subscriptions.push(this.events.ofType(AccountRegistrationEvent).subscribe(event => this.enqueueWrite(event.user, 'verification')));
    this.subscriptions.push(this.events.ofType(PasswordResetEvent).subscribe(event => this.enqueueWrite(event.user, 'password-reset')));
    this.subscriptions.push(this.events.ofType(IdentifierChangeRequestEvent).subscribe(event => this.enqueueWrite(event.user, 'email-change')));
  }

  onModuleDestroy() { for (const subscription of this.subscriptions) subscription.unsubscribe(); }

  private enqueueWrite(user: User, kind: string) {
    void this.record(user, kind).catch(() => Logger.error('A local development message could not be saved. Retry the verification/reset request.', 'LocalOutbox'));
  }

  private async record(user: User, kind: string) {
    assertLocalDevelopment('Private local message outbox');
    const native = user.getNativeAuthenticationMethod(false);
    const token = kind === 'verification' ? native?.verificationToken : kind === 'password-reset' ? native?.passwordResetToken : native?.identifierChangeToken;
    if (!native || !token) return;
    const route = kind === 'verification' ? '/account/verify' : kind === 'password-reset' ? '/account/reset-password' : '/account/verify-email';
    const subject = kind === 'verification' ? 'Verify your local account' : kind === 'password-reset' ? 'Reset your local password' : 'Verify your new email address';
    const message: DevelopmentMessage = {
      id: randomUUID(), createdAt: new Date().toISOString(), kind,
      recipient: kind === 'email-change' ? native.pendingIdentifier ?? native.identifier : native.identifier,
      subject, body: 'LOCAL DEVELOPMENT ONLY. No email was sent. Open this one-time link to continue. Only the store administrator can read this inbox.',
      url: `${readEnvironment().shopOrigin}${route}?token=${encodeURIComponent(token)}`,
    };
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    const target = path.join(this.directory, `${message.id}.json`);
    const temporary = `${target}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(message, null, 2), { flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, target);
  }

  async list(take = 25): Promise<DevelopmentMessage[]> {
    assertLocalDevelopment('Read private local outbox');
    let names: string[];
    try { names = await fs.readdir(this.directory); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    const messages = await Promise.all(names.filter(name => /^[a-f0-9-]{36}\.json$/.test(name)).map(async name => {
      return JSON.parse(await fs.readFile(path.join(this.directory, name), 'utf8')) as DevelopmentMessage;
    }));
    return messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, Math.max(1, Math.min(take, 100)));
  }
}
