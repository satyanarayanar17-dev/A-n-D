'use client';
import { useSearchParams } from 'next/navigation';
import type { Variant } from '@/lib/commerce';
import { BuyBox } from './buy-box';

export function ProductPurchase({variants}:{variants:Variant[]}) {
  const params=useSearchParams();
  return <BuyBox variants={variants} initialSize={params.get('size')??''} onSizeChange={size=>{const url=new URL(window.location.href);url.searchParams.set('size',size);window.history.replaceState(null,'',url);}}/>;
}
