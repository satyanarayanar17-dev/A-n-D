'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PIECES } from '@/house/plan';
import { Tee, TeeKit } from '@/house/tee';
import type { ClothPose } from '@/house/cloth';

/** How the shop's four pictures of a garment are framed. */
const SHOTS = {
  front: { turn: 0, zoom: 1.04, at: [0, -.335] },
  back: { turn: Math.PI, zoom: 1.04, at: [0, -.335] },
  print: { turn: 0, zoom: 2, at: [.01, -.36] },
  cloth: { turn: 0, zoom: 6.2, at: [-.155, -.63] },
} as const;
const WIDTH = 1020, HEIGHT = 1230;

/**
 * `?id=angels-heaven&pose=worn|hang-a|hang-b&dark=1&zoom=2&cx=0&cy=-.36&turn=3.14` shows one garment; move the pointer over
 * it to touch the cloth. `window.takePicture(name)` returns one of the shop's pictures as a WebP data URL.
 */
export function Lab() {
  const host = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = host.current; if (!canvas) return;
    const query = new URLSearchParams(location.search), number = (key: string, fallback: number) => Number(query.get(key) ?? fallback), id = query.get('id') ?? PIECES.angels[0]!, dark = (query.get('dark') ?? (id.startsWith('demons') ? '1' : '0')) === '1';
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(number('dpr', Math.min(devicePixelRatio, 2))); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.LinearToneMapping; renderer.toneMappingExposure = number('exposure', 1.07); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene(), ground = new THREE.Color(dark ? 0x1a1416 : 0xcfc6b8); scene.background = ground;
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = number('room', .27);
    const lamp = (color: number, power: number, angle: number, from: [number, number, number], to: [number, number, number]) => { const light = new THREE.SpotLight(color, power, 0, angle, .75, 2); light.position.set(...from); light.target.position.set(...to); scene.add(light, light.target); return light; };
    // White light, so that the pictures show the true colour of the cloth; only the thin edge light takes the side's colour.
    const key = lamp(0xfffbf5, number('key', 21), .38, [-1.5, 1.35, 2.1], [0, -.36, 0]); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 1; key.shadow.camera.far = 5; key.shadow.bias = -.0006; key.shadow.normalBias = .004; key.shadow.radius = 5;
    lamp(dark ? 0xff8a88 : 0xf2f6ff, number('rim', dark ? 22 : 12), .5, [1.7, .8, -1.5], [0, -.3, 0]); if (dark) lamp(0xfff2ec, number('rim', 22) * .7, .5, [-1.8, .9, -1.4], [0, -.3, 0]);
    const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, .02, 30), frame = (zoom: number, x: number, y: number) => { camera.position.set(x, y + .02 / zoom, 2 / zoom); camera.lookAt(x, y, 0); camera.updateProjectionMatrix(); };
    frame(number('zoom', 1), number('cx', 0), number('cy', -.36));

    let tee: Tee | null = null, live = true, gone = false, last = performance.now(), next = 0; const pointer = new THREE.Vector2(9, 9), ray = new THREE.Raycaster();
    const takePicture = async (name: keyof typeof SHOTS): Promise<string> => {
      const shot = SHOTS[name]; if (!tee) throw new Error('No garment yet.'); live = false; cancelAnimationFrame(next);
      renderer.setPixelRatio(2); renderer.setSize(WIDTH, HEIGHT, false); camera.aspect = WIDTH / HEIGHT; frame(shot.zoom, shot.at[0], shot.at[1]);
      scene.background = null; tee.turn = tee.turnTarget = shot.turn; for (let i = 0; i < 4; i++) tee.update(1 / 60, 0); renderer.render(scene, camera);
      const small = document.createElement('canvas'), context = small.getContext('2d')!; small.width = WIDTH; small.height = HEIGHT; context.imageSmoothingQuality = 'high'; context.filter = `contrast(${number('contrast', 1.09)})`; context.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
      const blob = await new Promise<Blob | null>(done => small.toBlob(done, 'image/webp', name === 'front' || name === 'back' ? .88 : .76)); scene.background = ground; if (!blob) throw new Error('No picture.');
      return new Promise((done, fail) => { const reader = new FileReader(); reader.onload = () => done(String(reader.result)); reader.onerror = () => fail(reader.error); reader.readAsDataURL(blob); });
    };
    void TeeKit.load(8).then(async kit => {
      const pose = (query.get('pose') ?? 'worn') as ClothPose, wood = new THREE.MeshStandardMaterial({ color: dark ? 0x17110f : 0xcdb38a, roughness: .5 }), metal = new THREE.MeshStandardMaterial({ color: dark ? 0x55504e : 0xd9b36a, metalness: 1, roughness: .3 });
      const shirt = new Tee(kit, { pose, hanger: pose === 'worn' ? null : { wood, metal } }); if (query.get('light') !== '1') await shirt.setClose();
      await shirt.dress(id); if (gone) { shirt.dispose(); return; }   // React mounts twice while developing: only the copy that stays may take pictures
      shirt.turn = shirt.turnTarget = number('turn', 0); scene.add(shirt.root); tee = shirt; Object.assign(window, { tee, takePicture, pieces: [...PIECES.angels, ...PIECES.demons].filter(Boolean) }); document.title = 'lab ready';
    });
    const move = (event: PointerEvent) => pointer.set(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2); addEventListener('pointermove', move);
    const loop = (now: number) => {
      if (!live) return; next = requestAnimationFrame(loop); const dt = Math.min(.05, (now - last) / 1000); last = now;
      if (tee) { ray.setFromCamera(pointer, camera); if (Math.abs(pointer.x) <= 1 && tee.touch(ray.ray) === null) tee.release(); tee.update(dt, number('air', 0)); }
      renderer.render(scene, camera);
    };
    next = requestAnimationFrame(loop);
    return () => { gone = true; live = false; cancelAnimationFrame(next); removeEventListener('pointermove', move); tee?.dispose(); renderer.dispose(); };
  }, []);
  return <canvas ref={host} style={{ position: 'fixed', inset: 0, zIndex: 999, width: '100vw', height: '100vh' }} />;
}
