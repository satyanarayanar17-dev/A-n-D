'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { house } from './bridge';
import type { House, Stop, Tier } from './house';

/** A guess from what the browser tells us; the running stage corrects it from real frame times. */
function tier(): Tier {
  const asked = new URLSearchParams(location.search).get('tier'); if (asked === 'high' || asked === 'middle' || asked === 'low') return asked;
  const cores = navigator.hardwareConcurrency || 4, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, touch = matchMedia('(pointer: coarse)').matches;
  if (touch) return cores >= 8 && memory >= 6 ? 'middle' : 'low';
  return cores >= 8 && memory >= 8 ? 'high' : 'middle';
}

/** Data saver, or `?house=still` to look at the version made of pictures. */
const plain = () => new URLSearchParams(location.search).get('house') === 'still' || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/** Asked before the renderer is downloaded: no WebGL, or only a slow software one, means pictures instead of a room. */
function able() {
  try { const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
}

/** The gap between the header (or `[data-over]`) and the controls (`[data-under]`) of a section, as it is when the section fills the screen. */
function gapOf(section: HTMLElement): [number, number] | undefined {
  const under = section.querySelector('[data-under]'); if (!under) return undefined;
  const top = (section.querySelector('[data-pin]') ?? section).getBoundingClientRect().top, over = section.querySelector('[data-over]')?.getBoundingClientRect().bottom, head = document.querySelector('.ad-header')?.getBoundingClientRect().height ?? 0;
  const from = (over === undefined ? head : over - top) + 8, to = under.getBoundingClientRect().top - top - Number(under.getAttribute('data-under') || 0) - 8;
  return to - from > 120 ? [from / innerHeight, to / innerHeight] : undefined;
}

function measure(): Stop[] {
  const vh = innerHeight, narrow = innerWidth / vh < .82, stops: Stop[] = [];
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(el => {
    const box = el.getBoundingClientRect(); if (!box.height) return;
    const top = box.top + scrollY, hold = Number(el.dataset.hold ?? '.18') * vh, tall = box.height > vh * 1.25;
    // A tall section holds for its whole length; a short one holds for a moment around its middle.
    const middle = Math.max(0, top + box.height / 2 - vh / 2), from = tall ? Math.max(0, top - (el.dataset.early ? vh * .25 : 0)) : Math.max(0, middle - hold), to = tall ? top + box.height - vh : middle + hold;
    stops.push({ view: el.dataset.view!, from: stops.length ? Math.max(from, stops[stops.length - 1].to + 1) : 0, to: Math.max(to, from), dim: el.dataset.dim ? Number(el.dataset.dim) : undefined, soft: el.dataset.soft ? Number(el.dataset.soft) : undefined, gap: narrow ? gapOf(el) : undefined });
  });
  const end = document.documentElement.scrollHeight - vh;
  // A page that is read: one look at the hall, then the room steps back behind the words.
  if (!stops.length && house.wish.quiet) return [{ view: house.wish.opening, from: 0, to: vh * .05 }, { view: 'quiet', from: vh * .72, to: Math.max(end, vh) }];
  if (stops.length) { const last = stops[stops.length - 1]; last.to = Math.max(last.to, end); if (last.from > end) last.from = Math.max(stops[stops.length - 2]?.to ?? 0, end - vh * .4); }
  return stops;
}

/** Which stretch of the page is on screen: the header turns solid over long lists and text, and on phones as soon as the page moves under it. */
function stamp() { document.documentElement.toggleAttribute('data-scrolled', scrollY > 24); const stops = measure(), at = stops.find(s => scrollY <= s.to) ?? stops[stops.length - 1]; if (at) document.documentElement.dataset.at = at.view; else delete document.documentElement.dataset.at; }

/** The house itself, behind every page. It is set up once and never leaves while people move between pages. */
export function HouseStage() {
  const canvas = useRef<HTMLCanvasElement>(null), running = useRef<House | null>(null), survey = useRef<() => void>(() => undefined), pathname = usePathname();
  useEffect(() => {
    const surface = canvas.current; if (!surface) return;
    let gone = false, stage: House | null = null, timer = 0; const off: (() => void)[] = [], root = document.documentElement;
    const still = () => { root.dataset.house = 'still'; house.tell({ mode: 'still', ready: false }); };
    const listen = <K extends keyof WindowEventMap>(name: K, run: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions) => { addEventListener(name, run, options); off.push(() => removeEventListener(name, run, options)); };
    if (plain() || !able()) { still(); return () => { delete root.dataset.house; }; }
    root.dataset.house = 'waiting';
    void import('./house').then(({ House, watchLoading }) => {
      if (gone) return;
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      try { stage = new House(surface, tier(), motion.matches); } catch { still(); return; }
      off.push(watchLoading(part => { if (!house.news.ready) house.tell({ progress: Math.max(house.news.progress, part) }); }));
      running.current = stage; const own = stage;
      const size = () => { own.resize(surface.clientWidth, surface.clientHeight, devicePixelRatio); look(); };
      const look = () => { own.setStops(measure()); own.setScroll(scrollY); const map = new Map<string, HTMLElement>(); document.querySelectorAll<HTMLElement>('[data-anchor]').forEach(el => map.set(el.dataset.anchor!, el)); own.setAnchors(map); };
      survey.current = look;
      new ResizeObserver(size).observe(surface); const body = new ResizeObserver(look); body.observe(document.body); off.push(() => body.disconnect());
      listen('scroll', () => own.setScroll(scrollY), { passive: true });
      // A press may have opened or closed something that the room makes space for.
      listen('click', () => requestAnimationFrame(look)); listen('keyup', () => requestAnimationFrame(look));
      listen('pointermove', e => { const over = e.target as Element | null; own.point(e.clientX, e.clientY, !over?.closest?.('[data-cover]')); own.setHover(over?.closest?.<HTMLElement>('[data-anchor]')?.dataset.anchor ?? null); }, { passive: true });
      listen('pointerdown', e => own.point(e.clientX, e.clientY, !(e.target as Element | null)?.closest?.('[data-cover]')), { passive: true });
      const leave = () => own.point(innerWidth / 2, innerHeight / 2, false); document.addEventListener('pointerleave', leave); off.push(() => document.removeEventListener('pointerleave', leave));
      const seen = () => { if (document.hidden) own.stop(); else own.start(); }; document.addEventListener('visibilitychange', seen); off.push(() => document.removeEventListener('visibilitychange', seen));
      const calm = () => own.setCalm(motion.matches); motion.addEventListener('change', calm); off.push(() => motion.removeEventListener('change', calm));
      surface.addEventListener('webglcontextlost', e => { e.preventDefault(); own.stop(); still(); });
      timer = window.setInterval(look, 700);
      off.push(house.subscribe(() => { const { mode, ready, moving } = house.news; if (moving) root.dataset.moving = ''; else delete root.dataset.moving; if (mode === 'still') { root.dataset.house = 'still'; own.stop(); } else if (ready && root.dataset.house !== 'live') { root.dataset.house = 'live'; look(); void own.prepare((['angels', 'demons', 'hall'] as const).filter(p => p !== house.wish.place)); } }));
      size(); seen(); if (process.env.NODE_ENV !== 'production') (window as unknown as { house: unknown }).house = own;
    }).catch(still);
    return () => { gone = true; clearInterval(timer); off.forEach(f => f()); stage?.dispose(); running.current = null; delete root.dataset.house; delete root.dataset.moving; };
  }, []);
  useEffect(() => { const id = requestAnimationFrame(() => { survey.current(); stamp(); }); return () => cancelAnimationFrame(id); }, [pathname]);
  useEffect(() => { let wait = 0; const run = () => { wait ||= requestAnimationFrame(() => { wait = 0; stamp(); }); }; addEventListener('scroll', run, { passive: true }); addEventListener('resize', run); return () => { cancelAnimationFrame(wait); removeEventListener('scroll', run); removeEventListener('resize', run); }; }, []);
  return <canvas ref={canvas} className="house-canvas" aria-hidden="true" />;
}
