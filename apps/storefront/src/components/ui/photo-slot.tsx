import type { ReactNode } from 'react';

export type PhotoRatio = '4/5' | '3/2' | '1/1' | '16/9';

/**
 * A photograph with a fixed aspect ratio. Without an image it shows a clearly labelled holding
 * frame, so real photography can drop in later (an image path in content) with no layout change.
 * `standIn` marks a temporary image that is not the final real-people photography.
 */
export function PhotoSlot({ ratio = '4/5', src, alt, label = 'Photography coming', standIn = false, priority = false, children }: {
  ratio?: PhotoRatio;
  src?: string | null;
  alt: string;
  label?: string;
  standIn?: boolean;
  priority?: boolean;
  children?: ReactNode;
}) {
  return (
    <figure className="ad-photo" data-ratio={ratio} data-stand-in={standIn || undefined} style={{ margin: 0 }}>
      {src
        ? <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" />
        : <div className="ad-photo-holding" role="img" aria-label={`${alt}. ${label}.`}><span className="ad-eyebrow">{label}</span><span>{alt}</span></div>}
      {src && standIn && <span className="ad-photo-tag">Temporary image</span>}
      {children}
    </figure>
  );
}
