import { mintReceipt, RECEIPT_LINK_TTL_SECONDS } from '../local-workflows/receipt';
import { makeUnsubscribeToken } from './tokens';

// Pure module: no Vendure, no database, no environment reads. Everything it needs arrives as arguments, so
// templates, links and headers are unit-testable. Every link is built from SHOP_ORIGIN and nothing else.

export type MailKind =
  | 'verification' | 'password-reset' | 'email-change'
  | 'order-confirmation' | 'community-invitation'
  | 'newsletter-confirm' | 'notify-confirm' | 'notify-drop-live'
  | 'payment-auto-refund' | 'thread-reply';

export const MAIL_KINDS: readonly MailKind[] = [
  'verification', 'password-reset', 'email-change', 'order-confirmation', 'community-invitation',
  'newsletter-confirm', 'notify-confirm', 'notify-drop-live', 'payment-auto-refund', 'thread-reply',
];

/** Kinds whose stored `data` holds a secret that works as a credential. Scrubbed once the mail is sent. */
export const TOKEN_BEARING_KINDS: ReadonlySet<MailKind> = new Set<MailKind>([
  'verification', 'password-reset', 'email-change', 'newsletter-confirm', 'notify-confirm', 'community-invitation',
]);

export interface RenderEnvironment { shopOrigin: string; cookieSecret: string; nowMs?: number }
export interface RenderedMail {
  subject: string;
  /** Plain-text body. */
  text: string;
  html: string;
  /** The one absolute link the message is about. Every message has one (the dev inbox and tests rely on it). */
  url: string;
  headers: Record<string, string>;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

/** A header value may never contain a line break (header injection). */
export function headerSafe(value: unknown): string {
  return String(value ?? '').replace(/\p{Zl}|\p{Zp}|[\r\n]+/gu, ' ').trim();
}

export function formatMinor(amount: number, currency: string): string {
  if (!Number.isSafeInteger(amount)) return 'Unavailable';
  try {
    const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency });
    return format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
  } catch { return 'Unavailable'; }
}

/** Build a link on the shop origin. A path that would leave the origin is a programming error, never rendered. */
export function shopUrl(shopOrigin: string, pathname: string, params: Record<string, string> = {}): string {
  const base = new URL(shopOrigin);
  if (!pathname.startsWith('/') || pathname.startsWith('//')) throw new Error('Mail links need an absolute path on the shop origin.');
  const url = new URL(pathname, base);
  if (url.origin !== base.origin || url.username || url.password) throw new Error('Mail links must stay on the shop origin.');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.href;
}

const LOCAL_NOTE = 'LOCAL DEVELOPMENT ONLY. No email was sent. Only the store administrator can read this inbox.';
const ACCOUNT_BODY = 'LOCAL DEVELOPMENT ONLY. No email was sent. Open this one-time link to continue. Only the store administrator can read this inbox.';

type Data = Record<string, unknown>;
function str(data: Data, key: string, max = 200, optional = false): string {
  const value = data[key];
  if (typeof value === 'string' && value.length > 0 && value.length <= max) return value;
  if (optional) return '';
  throw new Error(`Mail data "${key}" is missing or invalid.`);
}
/** "freedom-and-desire" reads as "Freedom And Desire" when the sender did not supply a drop name. */
function dropLabel(data: Data, slug: string): string {
  return str(data, 'dropName', 80, true) || slug.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}
function int(data: Data, key: string): number {
  const value = data[key];
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  throw new Error(`Mail data "${key}" is missing or invalid.`);
}

function page(title: string, intro: string, url: string, cta: string, extraHtml = '', footerHtml = ''): string {
  return `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#0b0b0d;color:#f3efe6;font-family:Georgia,'Times New Roman',serif">`
    + `<div style="max-width:560px;margin:0 auto"><p style="letter-spacing:.2em;font-size:12px;color:#c9a46a;margin:0 0 24px">ANGELS &amp; DEMONS</p>`
    + `<h1 style="font-size:22px;font-weight:normal;margin:0 0 16px">${escapeHtml(title)}</h1>`
    + `<p style="line-height:1.6;margin:0 0 16px">${escapeHtml(intro)}</p>${extraHtml}`
    + `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="color:#0b0b0d;background:#c9a46a;padding:12px 20px;text-decoration:none;display:inline-block">${escapeHtml(cta)}</a></p>`
    + `<p style="font-size:12px;color:#9c9689;line-height:1.5">${escapeHtml(LOCAL_NOTE)}</p>${footerHtml}</div></body></html>`;
}

function unsubscribe(env: RenderEnvironment, email: string, kind: 'NEWSLETTER' | 'DROP_NOTIFY', topic: string) {
  const pathname = kind === 'NEWSLETTER' ? '/newsletter/unsubscribe' : '/notify/unsubscribe';
  const url = shopUrl(env.shopOrigin, pathname, { token: makeUnsubscribeToken(env.cookieSecret, { email, kind, topic }) });
  return {
    url,
    // RFC 8058 one-click: the storefront route accepts the POST and calls unsubscribeMarketing.
    headers: { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    footerHtml: `<p style="font-size:12px;color:#9c9689;line-height:1.5"><a href="${escapeHtml(url)}" style="color:#c9a46a">Unsubscribe</a></p>`,
    footerText: `Unsubscribe: ${url}`,
  };
}

/** Renders one message. Throws on malformed data: the caller treats that as a permanent failure, not a retry. */
export function renderMail(kind: MailKind, recipient: string, data: Data, env: RenderEnvironment): RenderedMail {
  const nowMs = env.nowMs ?? Date.now();
  const done = (subject: string, text: string, html: string, url: string, headers: Record<string, string> = {}): RenderedMail => ({
    subject: headerSafe(subject), text, html, url, headers: Object.fromEntries(Object.entries(headers).map(([name, value]) => [headerSafe(name), headerSafe(value)])),
  });

  switch (kind) {
    case 'verification': {
      const url = shopUrl(env.shopOrigin, '/account/verify', { token: str(data, 'token', 2048) });
      return done('Verify your local account', ACCOUNT_BODY, page('Verify your account', 'Open this one-time link to verify your email address.', url, 'Verify account'), url);
    }
    case 'password-reset': {
      const url = shopUrl(env.shopOrigin, '/account/reset-password', { token: str(data, 'token', 2048) });
      return done('Reset your local password', ACCOUNT_BODY, page('Reset your password', 'Open this one-time link to choose a new password.', url, 'Reset password'), url);
    }
    case 'email-change': {
      const url = shopUrl(env.shopOrigin, '/account/verify-email', { token: str(data, 'token', 2048) });
      return done('Verify your new email address', ACCOUNT_BODY, page('Confirm your new email address', 'Open this one-time link to confirm the change.', url, 'Confirm email'), url);
    }
    case 'order-confirmation': {
      const code = str(data, 'orderCode', 64);
      const currency = str(data, 'currencyCode', 3);
      const lines = (Array.isArray(data.lines) ? data.lines : []).slice(0, 50).map(line => {
        const entry = line as Data;
        return { name: str(entry, 'name', 200), quantity: int(entry, 'quantity'), price: formatMinor(int(entry, 'linePriceWithTax'), currency) };
      });
      const total = formatMinor(int(data, 'totalWithTax'), currency);
      // The receipt is minted here, at send time, so the stored row never holds a usable credential.
      const url = shopUrl(env.shopOrigin, `/order/${encodeURIComponent(code)}`, { t: mintReceipt(env.cookieSecret, code, RECEIPT_LINK_TTL_SECONDS, nowMs) });
      const name = str(data, 'customerName', 120, true);
      const rows = lines.map(line => `<tr><td style="padding:4px 12px 4px 0">${escapeHtml(line.name)} × ${line.quantity}</td><td style="text-align:right">${escapeHtml(line.price)}</td></tr>`).join('');
      const html = page(
        `Thank you${name ? `, ${name}` : ''}. Order ${code} is confirmed.`,
        'Your payment was received. Keep this email: the link below opens your order without an account.', url, 'View your order',
        `<table style="width:100%;border-collapse:collapse;margin:16px 0">${rows}<tr><td style="padding-top:12px;border-top:1px solid #3a372f">Total</td><td style="text-align:right;padding-top:12px;border-top:1px solid #3a372f">${escapeHtml(total)}</td></tr></table>`,
      );
      const text = [
        `Order ${code} is confirmed${name ? `, ${name}` : ''}.`, '',
        ...lines.map(line => `- ${line.name} x ${line.quantity}: ${line.price}`), `Total: ${total}`, '',
        `View your order: ${url}`, '', LOCAL_NOTE,
      ].join('\n');
      return done(`Order ${code} confirmed — Angels & Demons`, text, html, url);
    }
    case 'community-invitation': {
      const variant = data.variant === 'guest' ? 'guest' : data.variant === 'member' ? 'member' : null;
      if (!variant) throw new Error('Mail data "variant" is missing or invalid.');
      const url = shopUrl(env.shopOrigin, '/after-hours/join', { invite: str(data, 'inviteToken', 200) });
      const name = str(data, 'displayName', 60, true);
      const subject = variant === 'member' ? 'Welcome to A&D After Hours' : 'Your A&D After Hours invitation';
      const intro = variant === 'member'
        ? `You are in${name ? `, ${name}` : ''}. Your order unlocked A&D After Hours: polls, ideas, events and the community.`
        : 'Your order unlocked A&D After Hours. Create your account with this email address to claim your place.';
      const text = [subject, '', intro, '', `${variant === 'member' ? 'Open After Hours' : 'Claim your invitation'}: ${url}`, '', LOCAL_NOTE].join('\n');
      return done(subject, text, page(subject, intro, url, variant === 'member' ? 'Open After Hours' : 'Claim your invitation'), url);
    }
    case 'newsletter-confirm': {
      const url = shopUrl(env.shopOrigin, '/newsletter/confirm', { token: str(data, 'token', 200) });
      const off = unsubscribe(env, recipient, 'NEWSLETTER', '');
      const intro = 'Confirm your email address to receive Angels & Demons news. If you did not ask for this, ignore this message and nothing will be sent.';
      return done('Confirm your Angels & Demons newsletter', [intro, '', `Confirm: ${url}`, '', off.footerText, LOCAL_NOTE].join('\n'),
        page('Confirm your subscription', intro, url, 'Confirm subscription', '', off.footerHtml), url, off.headers);
    }
    case 'notify-confirm': {
      const slug = str(data, 'dropSlug', 64);
      const label = dropLabel(data, slug);
      const url = shopUrl(env.shopOrigin, '/notify/confirm', { token: str(data, 'token', 200) });
      const off = unsubscribe(env, recipient, 'DROP_NOTIFY', slug);
      const intro = `Confirm your email address and we will tell you the moment ${label} goes live. If you did not ask for this, ignore this message.`;
      return done(`Confirm your ${label} reminder`, [intro, '', `Confirm: ${url}`, '', off.footerText, LOCAL_NOTE].join('\n'),
        page('Confirm your reminder', intro, url, 'Confirm reminder', '', off.footerHtml), url, off.headers);
    }
    case 'notify-drop-live': {
      const slug = str(data, 'dropSlug', 64);
      const label = dropLabel(data, slug);
      const url = shopUrl(env.shopOrigin, `/drops/${encodeURIComponent(slug)}`);
      const off = unsubscribe(env, recipient, 'DROP_NOTIFY', slug);
      const intro = `${label} is live now. Both sides are waiting.`;
      return done(`${label} is live`, [intro, '', `Shop the drop: ${url}`, '', off.footerText, LOCAL_NOTE].join('\n'),
        page(`${label} is live`, intro, url, 'Shop the drop', '', off.footerHtml), url, off.headers);
    }
    case 'payment-auto-refund': {
      const code = str(data, 'orderCode', 64);
      const amount = formatMinor(int(data, 'amountMinor'), str(data, 'currencyCode', 3));
      const url = shopUrl(env.shopOrigin, '/cart');
      const intro = `We could not complete order ${code}, so the full ${amount} is being returned to your original payment method automatically. Nothing was kept, and your order was not placed.`;
      return done(`Your payment for order ${code} is being refunded`, [intro, '', `Return to your bag: ${url}`, '', LOCAL_NOTE].join('\n'),
        page('Your payment is being refunded', intro, url, 'Return to your bag'), url);
    }
    case 'thread-reply': {
      const url = shopUrl(env.shopOrigin, `/after-hours/discuss/${int(data, 'threadId')}`);
      const title = str(data, 'threadTitle', 140);
      const who = str(data, 'replierName', 60);
      const intro = `${who} replied to "${title}".`;
      return done(`New reply in "${title}"`, [intro, '', `Open the thread: ${url}`, '', LOCAL_NOTE].join('\n'), page('New reply', intro, url, 'Open the thread'), url);
    }
    default:
      throw new Error('Unknown mail kind.');
  }
}
