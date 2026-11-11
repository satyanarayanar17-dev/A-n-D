/** Maps the old wardrobe-home deep links (`/?realm=`, `/?piece=`) to their new routes. */
type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
const SLUG = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,199}$/u;

export function legacyHomeTarget(params: Params): { href: string } | null {
  const piece = first(params.piece);
  if (piece && SLUG.test(piece)) {
    const query = new URLSearchParams();
    const view = first(params.view);
    const size = first(params.size);
    if (view && /^[a-z0-9]{1,12}$/i.test(view)) query.set('view', view);
    if (size && size.length <= 30 && /^[A-Za-z0-9._-]+$/.test(size)) query.set('size', size);
    const suffix = query.toString();
    return { href: `/products/${encodeURIComponent(piece)}${suffix ? `?${suffix}` : ''}` };
  }
  const realm = first(params.realm);
  if (realm === 'angels' || realm === 'demons') return { href: `/${realm}` };
  return null;
}
