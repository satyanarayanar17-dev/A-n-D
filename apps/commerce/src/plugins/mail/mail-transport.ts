import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertLocalDevelopment, commerceDirectory } from '../../environment';

export interface OutboundMessage {
  /** UUID-shaped and derived from the outbox row, so sending the same row twice writes one message. */
  id: string;
  createdAt: string;
  kind: string;
  recipient: string;
  subject: string;
  text: string;
  html: string;
  /** Always absolute. Test helpers and the dashboard inbox read it from every message. */
  url: string;
  headers: Record<string, string>;
}

/** A real provider (SES, Postmark, SMTP) is a future implementation of this interface plus a gate review. */
export interface MailTransport {
  readonly name: string;
  send(message: OutboundMessage): Promise<void>;
}

export const DEV_OUTBOX_DIRECTORY = path.join(commerceDirectory, 'private/dev-outbox');

/** Deterministic UUID-shaped id (matches the inbox's /^[a-f0-9-]{36}\.json$/ filter) for a dedupe key. */
export function messageIdFor(dedupeKey: string): string {
  const hex = createHash('sha256').update(`ad-mail:${dedupeKey}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * The only transport: a private JSON file per message in an ignored directory, in the shape the dashboard
 * inbox, `localDevelopmentMessages` and the e2e `messageUrl` helper already read (id, createdAt, kind,
 * recipient, subject, body, url), plus html and headers for inspection. No email leaves this machine.
 */
export class LocalFileTransport implements MailTransport {
  readonly name = 'local-file';
  constructor(private readonly directory: string = DEV_OUTBOX_DIRECTORY) {}

  async send(message: OutboundMessage): Promise<void> {
    assertLocalDevelopment('Private local message outbox');
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    const target = path.join(this.directory, `${message.id}.json`);
    // The target name is deterministic, so a retry after a crash finds the file already there: that is success.
    if (await fs.access(target).then(() => true, () => false)) return;
    const record = {
      id: message.id, createdAt: message.createdAt, kind: message.kind, recipient: message.recipient,
      subject: message.subject, body: message.text, url: message.url, html: message.html, headers: message.headers,
    };
    const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });
    try {
      await fs.rename(temporary, target);
    } catch (error) {
      await fs.unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
}

/** Collects messages in memory. For tests that must not touch the filesystem. */
export class NullTransport implements MailTransport {
  readonly name = 'null';
  readonly sent: OutboundMessage[] = [];
  async send(message: OutboundMessage): Promise<void> { this.sent.push(message); }
}
