'use client';

import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import type { Product } from '@/lib/commerce';
import type { Realm } from './realm-provider';
import { garmentAsset } from '@/lib/garment-assets';
import { GarmentPoster } from './garment-poster';

function useChapterReveal() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = root.current;
    if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let animation: gsap.core.Tween | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      animation = gsap.fromTo(node.querySelectorAll('[data-reveal]'), { y: 22, opacity: .65 }, { y: 0, opacity: 1, duration: .85, stagger: .1, ease: 'power3.out', clearProps: 'transform,opacity' }); observer.disconnect();
    }, { threshold: .12 });
    observer.observe(node);
    return () => { observer.disconnect(); animation?.revert(); };
  }, []);
  return root;
}
export function BrandManifesto() {
  const root = useChapterReveal();
  return <section id="story" className="brand-manifesto" ref={root} aria-labelledby="manifesto-heading"><p className="eyebrow" data-reveal>One wardrobe.<br />Two instincts.</p><div><h2 id="manifesto-heading" data-reveal>You were never<br /><em>just one thing.</em></h2><p data-reveal>Softness and defiance. Quiet days and louder nights. Angels & Demons gives both sides room to exist — through the art you choose to wear.</p><p data-reveal>Choose an instinct with the sculpture above. Follow it through the wardrobe. Change your mind whenever you feel like it.</p></div></section>;
}
export function ArtworkChapter({ realm, product, onExplore }: { realm: Realm; product: Product; onExplore: () => void }) {
  const root = useChapterReveal();
  const asset = garmentAsset(product);
  const signature = asset?.id === (realm === 'angels' ? 'angels-heaven' : 'demons-fire');
  return <section className="artwork-chapter" ref={root} aria-labelledby="artwork-heading"><div className="artwork-chapter-image"><GarmentPoster rendered={asset?.detail} original={asset?.artwork ?? product.frontCutout} alt={`${product.title}, a close study of its print`} width="960" height="960" loading="lazy" /></div><div className="artwork-chapter-copy"><p className="eyebrow" data-reveal>A closer look / {realm}</p><h2 id="artwork-heading" data-reveal>{signature ? realm === 'angels' ? <>Quiet has<br /><em>a voice.</em></> : <>What burns<br /><em>within.</em></> : product.title}</h2><p data-reveal>{signature ? realm === 'angels' ? 'Heaven Worn carries the Angels instinct in its artwork: a little light, held close. A piece for the part of you that finds strength in softness.' : 'Inner Fire gives the Demons instinct a visible form. The artwork holds that restless energy — the part of you that keeps pushing forward.' : product.description || product.slogan}</p><p className="artwork-name" data-reveal>{product.title} / “{product.slogan}”</p><button className="text-link" onClick={onExplore} data-reveal>Explore {product.title}<span aria-hidden="true">↗</span></button></div></section>;
}
