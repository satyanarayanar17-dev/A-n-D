const commerceOrigin = 'http://127.0.0.1:3001';
const approvedOrigins = new Set([commerceOrigin, 'http://localhost:3001', 'http://127.0.0.1:3000', 'http://localhost:3000']);

function safePath(pathname: string): boolean {
  let decoded = pathname;
  try { for (let pass = 0; pass < 4; pass++) { const next = decodeURIComponent(decoded); if (next === decoded) break; decoded = next; } } catch { return false; }
  return !/[\\\u0000-\u001f\u007f]/.test(decoded) && !decoded.split('/').some(segment => segment === '.' || segment === '..');
}

/** Local media allowlist. Production CDN origins must be explicitly added at deployment. */
export function publicMediaUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) return null;
  const input = value.trim();
  if (!safePath(input) || input.startsWith('//')) return null;
  if (input.startsWith('assets/')) return `/legacy/${input}`;
  if (input.startsWith('/legacy/assets/') || input.startsWith('/media/')) return input;
  if (input.startsWith('/assets/')) return `${commerceOrigin}${input}`;
  try {
    const url = new URL(input);
    if (!approvedOrigins.has(url.origin) || url.username || url.password || url.hash || !safePath(url.pathname)) return null;
    const commerce = url.port === '3001';
    if (!(commerce ? url.pathname.startsWith('/assets/') : url.pathname.startsWith('/legacy/assets/') || url.pathname.startsWith('/media/'))) return null;
    return url.href;
  } catch { return null; }
}
