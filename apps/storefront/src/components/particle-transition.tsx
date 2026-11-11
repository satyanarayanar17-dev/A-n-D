'use client';

import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import type * as Three from 'three';
import type { Realm } from './realm-provider';
import { realmMotion, type RealmPhase } from '@/lib/realm-motion';

const planeVertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const flowField = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float arrival(vec2 uv,vec2 resolution,float dark){
 float aspect=resolution.x/resolution.y;
 vec2 p=vec2((uv.x-.5)*aspect,1.-uv.y);
 float radius=length(p)/length(vec2(aspect*.5,1.));
 float warp=noise(p*5.5+vec2(noise(p*3.1),noise(p*3.1+7.)));
 return radius+(warp-.5)*mix(.07,.15,dark)+sin(p.x*15.+p.y*9.+warp*4.)*mix(.012,.028,dark);
}
`;
const planeFragment = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uOld;uniform sampler2D uNew;
uniform float uProgress;uniform float uDark;uniform vec2 uResolution;
${flowField}
void main(){
 float level=mix(-.15,1.3,uProgress);float field=arrival(vUv,uResolution,uDark);
 float width=mix(.13,.085,uDark);float blend=1.-smoothstep(level-width,level+width,field);
 float edge=exp(-pow((field-level)/width,2.))*sin(uProgress*3.14159265);
 vec2 curl=vec2(sin(vUv.y*12.+uProgress*5.),cos(vUv.x*10.-uProgress*4.));
 vec2 bend=curl*edge*mix(.012,.024,uDark);
 vec3 old=texture2D(uOld,clamp(vUv+bend,0.,1.)).rgb;
 vec3 next=texture2D(uNew,clamp(vUv-bend*.7,0.,1.)).rgb;
 gl_FragColor=vec4(mix(old,next,blend),1.);
}`;
const particleVertex = `
attribute vec2 home;attribute float seed;
uniform vec2 uResolution;uniform float uProgress;uniform float uCell;uniform float uDark;
varying vec2 vUv;varying float vFlow;varying float vProgress;
${flowField}
void main(){
 vUv=home;float level=mix(-.15,1.3,uProgress);float field=arrival(home,uResolution,uDark);
 float width=mix(.13,.085,uDark);vProgress=1.-smoothstep(level-width,level+width,field);
 float flow=exp(-pow((field-level)/width,2.))*sin(uProgress*3.14159265);vFlow=flow;
 vec2 drift=vec2(sin(home.y*14.+seed*3.+uProgress*5.),cos(home.x*12.+seed*2.-uProgress*4.))*flow*mix(.018,.04,uDark);
 drift+=vec2((seed-.5)*.035,.025*seed)*flow;
 vec2 pos=home+drift;
 gl_Position=vec4(pos*2.-1.,0.,1.);
 gl_PointSize=uCell*(.25+seed*.75);
}`;
const particleFragment = `
precision highp float;
uniform sampler2D uOld;uniform sampler2D uNew;uniform vec2 uResolution;uniform float uCell;uniform float uDark;
varying vec2 vUv;varying float vFlow;varying float vProgress;
void main(){
 vec2 point=gl_PointCoord-.5;
 float circle=1.-smoothstep(.28,.5,length(point));
 vec2 uv=vUv+vec2(point.x,-point.y)*uCell/uResolution;
 vec3 old=texture2D(uOld,uv).rgb;vec3 next=texture2D(uNew,uv).rgb;
 vec3 color=mix(old,next,smoothstep(.4,.6,vProgress));
 color=mix(color,color+mix(vec3(.11,.08,.035),vec3(.16,.035,.015),uDark),vFlow*.15);
 float alpha=circle*vFlow*.6;
 gl_FragColor=vec4(color,alpha);
}`;

type Props = { target: Realm; phase: RealmPhase; sequence: number; onCovered: () => void; onRevealed: () => void; onInterrupted: () => void };
type FlowUniforms = { uOld: { value: Three.Texture | null }; uNew: { value: Three.Texture | null }; uProgress: { value: number }; uDark: { value: number }; uCell: { value: number }; uResolution: { value: Three.Vector2 } };
type Engine = { uniforms: FlowUniforms; available: () => boolean; draw: () => void; resize: (width: number, height: number) => void; texture: (canvas: HTMLCanvasElement) => Three.CanvasTexture; dispose: () => void };

/** Two real section captures blend along a flowing edge, with image-coloured particles. */
export function ParticleTransition(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const latest = useRef(props); latest.current = props;
  const engine = useRef<Promise<Engine | null> | null>(null);
  const hidden = useRef(new Set<HTMLElement>());
  const textures = useRef<Three.Texture[]>([]);
  const state = useRef({ progress: 0 });
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);
  const [blending, setBlending] = useState(false);
  const [kind, setKind] = useState<'section' | 'garments'>('section');
  const activeKind = useRef<'section' | 'garments'>('section');
  const bounds = useRef({ top: 0, left: 0, width: 1, height: 1 });
  function restore() { hidden.current.forEach(node => { delete node.dataset.flowHidden; }); hidden.current.clear(); }

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cancelled = false, instance: Engine | null = null;
    // Preload the capture module without photographing or persisting customer data.
    void import('modern-screenshot').catch(() => {});
    engine.current = import('three').then(THREE => {
      if (cancelled || !canvas.current) return null;
      let renderer: Three.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, alpha: true, antialias: false, powerPreference: 'low-power' }); } catch { return null; }
      renderer.setPixelRatio(1); renderer.setClearColor(0, 0);
      const scene = new THREE.Scene(), camera = new THREE.Camera();
      const uniforms = { uOld: { value: null as Three.Texture | null }, uNew: { value: null as Three.Texture | null }, uProgress: { value: 0 }, uDark: { value: 1 }, uCell: { value: 6 }, uResolution: { value: new THREE.Vector2(1, 1) } };
      const planeGeometry = new THREE.PlaneGeometry(2, 2);
      const planeMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: planeVertex, fragmentShader: planeFragment, transparent: true, depthTest: false, depthWrite: false });
      const plane = new THREE.Mesh(planeGeometry, planeMaterial); scene.add(plane);
      const geometry = new THREE.BufferGeometry();
      const material = new THREE.ShaderMaterial({ uniforms, vertexShader: particleVertex, fragmentShader: particleFragment, transparent: true, depthTest: false, depthWrite: false });
      const particles = new THREE.Points(geometry, material); particles.frustumCulled = false; particles.renderOrder = 1; scene.add(particles);
      let lost = false;
      const draw = () => {
        if (cancelled || lost || document.hidden) return;
        uniforms.uProgress.value = state.current.progress;
        renderer.render(scene, camera);
      };
      const resize = (width: number, height: number) => {
        const scale = Math.min(1, 1200 / width); width = Math.round(width * scale); height = Math.round(height * scale);
        renderer.setSize(width, height, false); uniforms.uResolution.value.set(width, height);
        const cell = 3, columns = Math.ceil(width / cell), rows = Math.ceil(height / cell), count = columns * rows;
        uniforms.uCell.value = cell;
        const positions = new Float32Array(count * 3), home = new Float32Array(count * 2), seed = new Float32Array(count);
        for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < columns; x++, i++) {
          home[i * 2] = (x + .5) / columns; home[i * 2 + 1] = (y + .5) / rows;
          const random = Math.sin((i + 1) * 127.1) * 43758.5453; seed[i] = random - Math.floor(random);
        }
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setAttribute('home', new THREE.BufferAttribute(home, 2)); geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
      };
      const contextLost = (event: Event) => { event.preventDefault(); lost = true; restore(); setActive(false); setReady(false); };
      canvas.current.addEventListener('webglcontextlost', contextLost);
      renderer.debug.onShaderError = () => { lost = true; restore(); setActive(false); setReady(false); };
      // DOM captures are display-referred pixels; these unlit shaders preserve them.
      instance = { uniforms, available: () => !lost, draw, resize, texture: image => new THREE.CanvasTexture(image), dispose: () => {
        canvas.current?.removeEventListener('webglcontextlost', contextLost); geometry.dispose(); material.dispose(); planeGeometry.dispose(); planeMaterial.dispose(); renderer.dispose(); renderer.forceContextLoss();
      } };
      setReady(true); return instance;
    }).catch(() => null);
    return () => { cancelled = true; restore(); textures.current.forEach(texture => texture.dispose()); instance?.dispose(); engine.current = null; };
  }, []);

  useEffect(() => {
    const interrupt = () => { if (latest.current.phase !== 'idle') latest.current.onInterrupted(); };
    const visibility = () => { if (document.hidden) interrupt(); };
    window.addEventListener('resize', interrupt); window.addEventListener('scroll', interrupt, { passive: true }); document.addEventListener('visibilitychange', visibility);
    return () => { window.removeEventListener('resize', interrupt); window.removeEventListener('scroll', interrupt); document.removeEventListener('visibilitychange', visibility); };
  }, []);

  useEffect(() => {
    let cancelled = false, tween: gsap.core.Tween | undefined, ticker: (() => void) | undefined;
    const request = props.sequence;
    if (props.phase === 'idle') { restore(); setActive(false); setBlending(false); state.current.progress = 0; textures.current.forEach(texture => texture.dispose()); textures.current = []; gsap.set(document.querySelector('main'), { clearProps: 'opacity,transform' }); return; }
    if (props.phase === 'cover') setBlending(false);
    const valid = () => !cancelled && latest.current.sequence === request;
    const complete = () => { if (!valid()) return; props.phase === 'cover' ? latest.current.onCovered() : latest.current.onRevealed(); };
    const fallback = () => {
      restore(); setActive(false); setBlending(false);
      const main = document.querySelector('main');
      tween = gsap.fromTo(main, { opacity: props.phase === 'cover' ? 1 : .4, y: props.phase === 'cover' ? 0 : 8 }, { opacity: props.phase === 'cover' ? .4 : 1, y: props.phase === 'cover' ? -8 : 0, duration: .22, ...(props.phase === 'reveal' ? { clearProps: 'opacity,transform' } : {}), onComplete: complete });
    };
    void (async () => {
      if (props.phase === 'cover') {
        const candidate = document.querySelector<HTMLElement>('.living-wardrobe .wardrobe-stage,.four-view-gallery[data-view="3d"] .product-view-stage');
        const rect = candidate?.getBoundingClientRect();
        const header = document.querySelector('.site-chrome')?.getBoundingClientRect().bottom ?? 0;
        activeKind.current = rect && rect.bottom > header + 150 && rect.top < innerHeight * .65 ? 'garments' : 'section';
        setKind(activeKind.current);
      }
      if (activeKind.current === 'garments') {
        restore(); setActive(false); setBlending(false);
        // The garment renderer owns this exchange. Never photograph/freeze it.
        tween = gsap.to({ progress: 0 }, { progress: 1, duration: props.phase === 'cover' ? .32 : .95, onComplete: complete });
        return;
      }
      const fx = await engine.current;
      if (!valid()) return;
      if (props.phase === 'reveal') {
        // Native history updates can settle one React commit after the preference.
        // Capture the destination's content, never reconstruct the outgoing page.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const started = performance.now();
        while (valid() && performance.now() - started < 1000 && document.querySelector('main')?.closest<HTMLElement>('.realm-root')?.dataset.realm !== props.target) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        if (valid() && document.querySelector('main')?.closest<HTMLElement>('.realm-root')?.dataset.realm !== props.target) { fallback(); return; }
      }
      if (!valid()) return;
      const main = document.querySelector<HTMLElement>('main');
      if (!fx || !fx.available() || !main) { fallback(); return; }
      const rect = main.getBoundingClientRect(), header = document.querySelector('.site-chrome')?.getBoundingClientRect();
      if (props.phase === 'cover') bounds.current = { top: Math.max(0, rect.top, header?.bottom ?? 0), left: rect.left, width: rect.width, height: Math.max(1, Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top, header?.bottom ?? 0)) };
      const area = bounds.current;
      if (area.height < 40) { fallback(); return; }
      const { domToCanvas } = await import('modern-screenshot');
      const capture = domToCanvas(main, {
        width: Math.round(area.width), height: Math.round(area.height), scale: Math.min(1, 1200 / area.width), timeout: 1600,
        backgroundColor: getComputedStyle(main).getPropertyValue('--paper').trim() || '#f3eee4',
        style: { opacity: '1', transform: 'none', height: `${main.scrollHeight}px` },
        filter: node => {
          if (node instanceof HTMLCanvasElement) return false;
          // Do not embed the rest of a large catalogue into a viewport transition.
          if (node instanceof HTMLElement && node.matches('section,article.product-card') && node.getBoundingClientRect().top > innerHeight + 100) return false;
          return true;
        },
        onCloneEachNode: node => { if (!(node instanceof HTMLElement)) return; if (node.matches('.fallback-garment,.gallery-poster')) { node.style.opacity = '1'; node.style.visibility = 'visible'; } },
        onCreateForeignObjectSvg: svg => { svg.setAttribute('viewBox', `0 ${Math.max(0, area.top - rect.top)} ${area.width} ${area.height}`); svg.querySelector('foreignObject')?.setAttribute('height', String(main.scrollHeight)); },
      });
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const shot = await Promise.race([capture, new Promise<never>((_, reject) => { deadline = setTimeout(() => reject(new Error('Section capture timed out')), 1400); })]).finally(() => clearTimeout(deadline));
      if (!valid()) return;
      if (!fx.available()) { fallback(); return; }
      if (layer.current) Object.assign(layer.current.style, { top: `${area.top}px`, left: `${area.left}px`, width: `${area.width}px`, height: `${area.height}px` });
      const texture = fx.texture(shot); textures.current.push(texture);
      fx.uniforms.uDark.value = props.target === 'demons' ? 1 : 0;
      if (props.phase === 'cover') {
        textures.current.filter(item => item !== texture).forEach(item => item.dispose()); textures.current = [texture];
        fx.resize(area.width, area.height); fx.uniforms.uOld.value = texture; fx.uniforms.uNew.value = texture; state.current.progress = 0;
      } else {
        const old = fx.uniforms.uOld.value;
        textures.current.filter(item => item !== old && item !== texture).forEach(item => item.dispose()); textures.current = textures.current.filter(item => item === old || item === texture);
        fx.uniforms.uNew.value = texture;
      }
      fx.draw();
      if (!fx.available()) { fallback(); return; }
      hidden.current.add(main); main.dataset.flowHidden = 'true'; setActive(true);
      if (props.phase === 'cover') { complete(); return; }
      setBlending(true);
      ticker = () => fx.draw(); gsap.ticker.add(ticker);
      const profile = realmMotion[props.target];
      tween = gsap.to(state.current, { progress: 1, duration: profile.cover + profile.reveal, ease: props.target === 'demons' ? 'power1.inOut' : 'sine.inOut', onComplete: () => { restore(); setActive(false); complete(); } });
    })().catch(error => { if (valid()) { if (process.env.NODE_ENV === 'development') console.warn('Section flow fallback:', error instanceof Error ? error.message : 'capture unavailable'); fallback(); } });
    return () => { cancelled = true; tween?.kill(); if (ticker) gsap.ticker.remove(ticker); };
  }, [props.phase, props.target, props.sequence]);

  return <div ref={layer} className="particle-transition" data-kind={kind} data-active={active} data-ready={ready} data-blending={blending} data-target={props.target} data-phase={props.phase} aria-hidden="true"><canvas ref={canvas} /></div>;
}
