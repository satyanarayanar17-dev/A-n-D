import { json, NextFunction, Request, Response } from 'express';
import { parse, visit } from 'graphql';

// Fields that take a guessable identifier (an email address) or mint account state are throttled per field,
// 60 per five minutes per socket address. setCustomerForOrder attaches a guest email to a cart and answers
// differently for registered addresses, so it is limited like the authentication calls. The limit shares the
// one local socket bucket (every request here comes from 127.0.0.1): a known limit, so batch API tests.
const authFields = new Set(['login', 'authenticate', 'registerCustomerAccount', 'requestPasswordReset', 'resetPassword', 'verifyCustomerAccount', 'refreshCustomerVerification', 'requestUpdateCustomerEmailAddress', 'updateCustomerEmailAddress', 'setCustomerForOrder']);

export function inspectLocalGraphqlPayload(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Send one GraphQL operation per request.');
  const query = (body as { query?: unknown }).query;
  if (typeof query !== 'string' || query.length > 32_000) throw new Error('A GraphQL query of at most 32,000 characters is required.');
  const document = parse(query, { maxTokens: 5000 });
  let fields = 0;
  let aliases = 0;
  const auth: string[] = [];
  visit(document, { Field(node) {
    fields++;
    if (node.alias) aliases++;
    if (authFields.has(node.name.value)) auth.push(node.name.value);
  } });
  if (fields > 750 || aliases > 50) throw new Error('The GraphQL request exceeds local query limits.');
  if (auth.length > 1) throw new Error('Send authentication operations separately; alias batching is disabled.');
  return auth[0] ?? null;
}

export class LocalRequestBudget {
  private readonly entries = new Map<string, { used: number; resetAt: number }>();
  constructor(private readonly now: () => number = Date.now) {}
  consume(key: string, limit: number, windowMs = 300_000): boolean {
    const now = this.now();
    if (this.entries.size > 5000) {
      for (const [entryKey, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(entryKey);
    }
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { used: 0, resetAt: now + windowMs };
      this.entries.set(key, entry);
    }
    entry.used++;
    return entry.used <= limit;
  }
  /** Without consuming anything: has this key already used up `limit` in its current window? */
  exhausted(key: string, limit: number): boolean {
    const entry = this.entries.get(key);
    return !!entry && entry.resetAt > this.now() && entry.used >= limit;
  }
}

const budget = new LocalRequestBudget();
const parseJson = json({ limit: '64kb', strict: true, inflate: false });

/** Single-process developer safeguards; production needs shared limits and an edge policy. */
export function localApiRequestLimits(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'OPTIONS') return next();
  const client = req.socket.remoteAddress ?? 'local-unknown';
  const scope = req.originalUrl.startsWith('/admin-api') ? 'admin' : 'shop';
  if (!budget.consume(`${client}:${scope}:all`, 1500)) {
    res.setHeader('Retry-After', '300');
    return res.status(429).json({ errors: [{ message: 'Local API request limit reached. Try again later.' }] });
  }
  // Native authenticated Admin asset uploads have their separate upload size limit.
  if (req.method === 'POST' && req.is('multipart/form-data')) return next();
  parseJson(req, res, error => {
    if (error) return res.status(error.status === 413 ? 413 : 400).json({ errors: [{ message: 'Invalid JSON or request body exceeds 64 KiB.' }] });
    try {
      const payload = req.method === 'GET' ? { query: req.query.query } : req.body;
      const authField = inspectLocalGraphqlPayload(payload);
      if (authField && !budget.consume(`${client}:${scope}:auth:${authField}`, 60)) {
        res.setHeader('Retry-After', '300');
        return res.status(429).json({ errors: [{ message: 'Too many authentication requests. Try again later.' }] });
      }
      return next();
    } catch {
      return res.status(400).json({ errors: [{ message: 'Invalid GraphQL request, query limit exceeded, or authentication operations were batched.' }] });
    }
  });
}
