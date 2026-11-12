import { apiOrigin, sessionToken } from '@/lib/after-hours';
import { MAX_UPLOAD_BYTES, friendlyMessage, validMediaId } from '@/lib/community';

/**
 * POST /api/community/uploads: the browser cannot send the member's bearer token (it lives in an HttpOnly cookie), so a
 * photo goes through here. This route checks it is the member's own browser on this site, caps the body at the API's
 * 5 MB (plus multipart overhead) before anything is forwarded, adds the token on the way out, and hands back only the
 * few fields the form needs, in wording written for members. The API re-checks the image bytes, type, size and quotas.
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const OVERHEAD = 64 * 1024;
const NO_STORE = { 'Cache-Control': 'no-store' } as const;
/** Any client error (the contract lists 400, 401, 403, 413 and 429; the API also answers 415 for a wrong type) and "busy" pass through; anything else is a bad gateway. */
const passes = (status: number) => (status >= 400 && status < 500) || status === 503;

function reply(status: number, code: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  const ok = status === 201;
  return Response.json({ ok, code, ...(ok ? {} : { message: friendlyMessage(code, 'upload') }), ...extra }, { status, headers: { ...NO_STORE, ...headers } });
}

/** Reads a request body up to a hard limit. Returns null (after cancelling the stream) as soon as the limit is passed. */
async function readBounded(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Buffer | null> {
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function POST(request: Request) {
  // Only this site's own pages may upload: a cross-site form post is refused before the cookie is even looked at.
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return reply(403, 'FORBIDDEN');
  const origin = request.headers.get('origin');
  if (origin) {
    let sameHost = false;
    try { sameHost = new URL(origin).host === request.headers.get('host'); } catch { sameHost = false; }
    if (!sameHost) return reply(403, 'FORBIDDEN');
  }

  const token = await sessionToken();
  if (!token) return reply(401, 'SIGN_IN_REQUIRED');

  const contentType = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data;\s*boundary=[^\s;]{1,200}$/i.test(contentType)) return reply(400, 'NO_FILE');
  const declared = Number(request.headers.get('content-length'));
  const limit = MAX_UPLOAD_BYTES + OVERHEAD;
  if (Number.isFinite(declared) && declared > limit) return reply(413, 'FILE_TOO_LARGE');

  const bytes = await readBounded(request.body, limit);
  if (!bytes) return reply(413, 'FILE_TOO_LARGE');
  if (bytes.byteLength === 0) return reply(400, 'NO_FILE');

  let upstream: Response;
  try {
    upstream = await fetch(`${apiOrigin()}/community/uploads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType },
      body: new Uint8Array(bytes),
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
  } catch { return reply(503, 'UNAVAILABLE'); }

  const body = await upstream.json().catch(() => null) as { ok?: unknown; code?: unknown; media?: { id?: unknown; purpose?: unknown; status?: unknown; width?: unknown; height?: unknown; bytes?: unknown } } | null;
  if (upstream.status === 201 && body?.ok === true && validMediaId(body.media?.id)) {
    const media = body.media;
    const whole = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
    return reply(201, 'OK', { media: { id: media.id, purpose: media.purpose === 'IDEA' ? 'IDEA' : 'FIT', status: 'PENDING_REVIEW', width: whole(media.width), height: whole(media.height), bytes: whole(media.bytes) } });
  }

  const code = typeof body?.code === 'string' && /^[A-Z_]{2,40}$/.test(body.code) ? body.code : upstream.status === 413 ? 'FILE_TOO_LARGE' : upstream.status === 429 ? 'RATE_LIMITED' : 'UNAVAILABLE';
  const status = passes(upstream.status) ? upstream.status : 502;
  const retry = upstream.headers.get('retry-after');
  return reply(status, code, {}, retry && /^\d{1,6}$/.test(retry) ? { 'Retry-After': retry } : {});
}
