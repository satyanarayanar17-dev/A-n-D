import type { CSSProperties } from 'react';
import { MARK_VIEWBOX, markSource, type MarkDetail } from '@/lib/brand';

/**
 * The A&D emblem: angel wing | dagger | demon wing. Each piece is addressed by id inside one
 * cached SVG file and coloured from CSS variables, so a side can tint its own wing
 * (--ad-mark-angel, --ad-mark-dagger, --ad-mark-demon) without shipping the path data in HTML.
 */
export function BrandMark({ detail = 'lite', className = '', title, style }: { detail?: MarkDetail; className?: string; title?: string; style?: CSSProperties }) {
  const source = markSource(detail);
  const piece = (id: string, variable: string) => <use href={`${source}#${id}`} style={{ fill: `var(${variable}, currentColor)`, fillRule: 'evenodd' }} />;
  return (
    <svg className={`ad-mark ${className}`.trim()} viewBox={MARK_VIEWBOX} style={style} focusable="false" {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}>
      {piece('angel-wing', '--ad-mark-angel')}
      {piece('dagger', '--ad-mark-dagger')}
      {piece('demon-wing', '--ad-mark-demon')}
    </svg>
  );
}
