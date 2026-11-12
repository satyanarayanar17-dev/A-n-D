import type { ImgHTMLAttributes } from 'react';
import { publicMediaUrl } from '@/lib/media';

export function ProductImage({ source, alt, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & { source: string | null | undefined; alt: string }) {
  const url = publicMediaUrl(source);
  if (!url) return <div className={`ad-media-placeholder ${props.className ?? ''}`} role="img" aria-label={`${alt}. Product image pending.`}><span>Image pending</span></div>;
  return <img {...props} src={url} alt={alt} />;
}
