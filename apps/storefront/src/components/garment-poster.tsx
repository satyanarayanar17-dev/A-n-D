'use client';
import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { ProductImage } from './product-image';

/** Generated posters progressively replace the original approved cutouts. */
export function GarmentPoster({ rendered, original, alt, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'|'alt'> & {rendered?:string|null;original:string|null;alt:string}) {
  const [loaded,setLoaded]=useState<string|null>(null);
  useEffect(()=>{if(!rendered)return;let cancelled=false;const image=new Image();image.onload=()=>{if(!cancelled)setLoaded(rendered);};image.onerror=()=>{if(!cancelled)setLoaded(null);};image.src=rendered;return()=>{cancelled=true;image.onload=null;image.onerror=null;};},[rendered]);
  const useRender=!!rendered&&rendered===loaded;
  return <ProductImage {...props} source={useRender?rendered:original} alt={alt} onError={()=>{if(useRender)setLoaded(null);}}/>;
}
