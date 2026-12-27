'use client';
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { ProductImage } from './product-image';

/** The picture taken of the made-up shirt; the approved cutout stands in where there is none, or when it cannot be loaded. */
export function GarmentPoster({ rendered, original, alt, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'|'alt'> & {rendered?:string|null;original:string|null;alt:string}) {
  const [failed,setFailed]=useState<string|null>(null), box=useRef<HTMLSpanElement>(null);
  // A picture that failed before the page was awake has already told nobody.
  useEffect(()=>{const image=box.current?.querySelector('img');if(rendered&&image?.complete&&!image.naturalWidth&&image.getAttribute('src')===rendered)setFailed(rendered);},[rendered]);
  const useRender=!!rendered&&rendered!==failed;
  return <span ref={box} style={{display:'contents'}}><ProductImage {...props} source={useRender?rendered:original} alt={alt} onError={()=>{if(useRender)setFailed(rendered);}}/></span>;
}
