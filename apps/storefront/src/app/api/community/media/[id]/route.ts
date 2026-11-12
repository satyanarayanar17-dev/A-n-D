import { apiOrigin, sessionToken } from '@/lib/after-hours';
import { validMediaId } from '@/lib/community';

/**
 * GET /api/community/media/<id>[?size=thumb]: member photos are served by the API only to signed-in members (and to the
 * owner for their own photo while it waits for review). The browser cannot send the bearer token, so this route adds it
 * from the HttpOnly cookie and streams the image back. Every failure is the same bare 404, so nothing can be probed,
 * and only the image and its safety headers are passed on: never a cookie, a token or an upstream detail.
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!validMediaId(id)) return missing();
  const token = await sessionToken();
  if (!token) return missing();
  const thumb = new URL(request.url).searchParams.get('size') === 'thumb';

  let upstream: Response;
  try {
    upstream = await fetch(`${apiOrigin()}/community/media/${encodeURIComponent(id)}${thumb ? '?size=thumb' : ''}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'image/webp' },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch { return missing(); }
  if (!upstream.ok || !upstream.body || !/^image\/webp\b/i.test(upstream.headers.get('content-type') ?? '')) {
    await upstream.body?.cancel().catch(() => undefined);
    return missing();
  }

  const headers: Record<string, string> = {
    'Content-Type': 'image/webp',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox; default-src \'none\'',
    'Cache-Control': 'private, max-age=60',
    Vary: 'Cookie',
  };
  return new Response(upstream.body, { status: 200, headers });
}
