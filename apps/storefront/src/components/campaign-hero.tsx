'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { gsap } from 'gsap';
import { useRealm, type Realm } from './realm-provider';

/** Campaign imagery is separate from catalogue product facts and purchase media. */
export function CampaignHero({ realm }: { realm: Realm }) {
  const root = useRef<HTMLElement>(null);
  const { phase } = useRealm();
  useEffect(() => {
    if (phase !== 'idle') return;
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo('.campaign-copy>*', { y: 18, opacity: .7 }, { y: 0, opacity: 1, duration: .9, stagger: .075, ease: 'power3.out' });
        gsap.fromTo('.campaign-image img', { scale: 1.025 }, { scale: 1, duration: 1.5, ease: 'power2.out' });
      });
    }, root);
    return () => ctx.revert();
  }, [realm]);
  return <section ref={root} className="campaign-hero realm-swap-surface" aria-labelledby="campaign-title" data-realm={realm}>
    <picture className="campaign-image"><img src={`/media/campaign/${realm}.webp`} alt={realm === 'angels' ? 'Two models wearing Heaven Worn in warm morning light' : 'Two models wearing Inner Fire in a wine-lit studio'} width="1536" height="1024" fetchPriority="high" /></picture>
    <div className="campaign-light" aria-hidden="true" />
    <div className="campaign-copy"><p className="eyebrow">Angels & Demons / The {realm} collection</p><h1 id="campaign-title">{realm === 'angels' ? <>A little<br /><em>more light.</em></> : <>Let the<br /><em>dark speak.</em></>}</h1><p className="campaign-description">{realm === 'angels' ? 'For your softer days. And everything you carry beneath them.' : 'Some feelings belong on the outside. Give your other instinct a voice.'}</p><div className="campaign-actions"><a className="campaign-cta" href="#wardrobe">Explore the wardrobe<span aria-hidden="true">↗</span></a><Link className="text-link" href={`/collections?realm=${realm}`}>Shop {realm}<span aria-hidden="true">→</span></Link></div></div>
    <div className="campaign-bottom"><span>Two sides. One you.</span><a href="#story">Meet your other instinct <span aria-hidden="true">↓</span></a></div>
  </section>;
}
