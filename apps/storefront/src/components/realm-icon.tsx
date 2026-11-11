'use client';

import { useEffect, useRef, useState } from 'react';
import { useRealm, type Realm } from './realm-provider';
import { realmMotion } from '@/lib/realm-motion';

export function RealmEmblem({ className = '' }: { className?: string }) {
  const { realm } = useRealm();
  return <img className={className} src={`/media/realm/${realm}.png`} width="72" height="76" alt="" />;
}

type IconState = { realm: Realm; phase: 'idle' | 'cover' | 'reveal'; paused: boolean };

/** Small, event-rendered sculpture. The transparent Blender poster is always available. */
export function RealmIcon(props: IconState) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  const controller = useRef<((state: IconState) => void) | null>(null);
  const [readyRealm, setReadyRealm] = useState<Realm | null>(null);
  current.current = props;

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    const node = canvas.current;
    if (!node) return;
    const initialize = async () => {
      try {
        const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
          import('three'), import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/environments/RoomEnvironment.js'),
        ]);
        if (cancelled) return;
        const renderer = new THREE.WebGLRenderer({ canvas: node, alpha: true, antialias: true, powerPreference: 'low-power' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setSize(72, 72, false);
        renderer.setClearColor(0, 0); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.5;
        const scene = new THREE.Scene();
        const room = new RoomEnvironment(); const pmrem = new THREE.PMREMGenerator(renderer);
        const environment = pmrem.fromScene(room, .04); scene.environment = environment.texture;
        room.dispose(); pmrem.dispose();
        const camera = new THREE.PerspectiveCamera(32, 1, .1, 20); camera.position.set(0, .65, 4.4); camera.lookAt(0, 0, 0);
        scene.add(new THREE.HemisphereLight(0xffeddb, 0x5d3022, 2));
        const light = new THREE.DirectionalLight(0xffe2ba, 3); light.position.set(-2, 3, 4); scene.add(light);
        const rim = new THREE.DirectionalLight(0xfff7e5, 4); rim.position.set(3, 1, -2); scene.add(rim);
        const models = new Map<Realm, import('three').Object3D>();
        let frame = 0, active: import('three').Object3D | null = null, contextLost = false;
        const show = (state: IconState) => {
          cancelAnimationFrame(frame);
          const model = models.get(state.realm);
          if (!model || document.hidden || contextLost) { setReadyRealm(null); return; }
          if (active !== model) { if (active) scene.remove(active); active = model; scene.add(model); model.rotation.y = state.phase === 'reveal' ? -Math.PI / 2 : 0; }
          setReadyRealm(state.realm);
          const from = model.rotation.y, to = state.phase === 'cover' ? Math.PI / 2 : 0;
          const reduced = state.paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const start = performance.now(), duration = reduced ? 0 : (state.phase === 'cover' ? realmMotion[state.realm].cover : realmMotion[state.realm].reveal) * 1000;
          const draw = () => {
            if (cancelled || document.hidden) return;
            const t = duration ? Math.min(1, (performance.now() - start) / duration) : 1;
            model.rotation.y = from + (to - from) * (1 - (1 - t) ** 3);
            renderer.render(scene, camera);
            if (t < 1) frame = requestAnimationFrame(draw);
          };
          draw();
        };
        controller.current = show;
        const lost = (event: Event) => { event.preventDefault(); contextLost = true; setReadyRealm(null); cancelAnimationFrame(frame); };
        const visible = () => { if (!document.hidden) show(current.current); else cancelAnimationFrame(frame); };
        node.addEventListener('webglcontextlost', lost); document.addEventListener('visibilitychange', visible);
        cleanup = () => {
          controller.current = null; cancelAnimationFrame(frame); node.removeEventListener('webglcontextlost', lost); document.removeEventListener('visibilitychange', visible);
          for (const model of models.values()) model.traverse(obj => {
            if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) material.dispose(); }
          });
          environment.dispose(); renderer.dispose();
        };
        const loader = new GLTFLoader();
        const first = current.current.realm;
        for (const realm of [first, first === 'angels' ? 'demons' : 'angels'] as Realm[]) {
          try {
            const gltf = await loader.loadAsync(`/media/realm/${realm}.glb`);
            if (cancelled) { gltf.scene.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) m.dispose(); } }); break; }
            const box = new THREE.Box3().setFromObject(gltf.scene), center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
            gltf.scene.position.sub(center);
            const holder = new THREE.Group(); holder.add(gltf.scene); holder.scale.setScalar(1.9 / Math.max(size.x, size.y, size.z));
            models.set(realm, holder); show(current.current);
          } catch { /* Keep the current realm's immediate poster when its model fails. */ }
        }
      } catch { setReadyRealm(null); }
    };
    // Give campaign and garment assets first opportunity to render.
    const timer = setTimeout(() => { void initialize(); }, 700);
    return () => { cancelled = true; clearTimeout(timer); cleanup(); };
  }, []);
  useEffect(() => { controller.current?.(props); }, [props.realm, props.phase, props.paused]);

  return <span className="realm-icon" data-ready={readyRealm === props.realm} aria-hidden="true">
    <img src={`/media/realm/${props.realm}.png`} width="72" height="72" alt="" draggable={false} />
    <canvas ref={canvas} width="108" height="108" />
  </span>;
}
