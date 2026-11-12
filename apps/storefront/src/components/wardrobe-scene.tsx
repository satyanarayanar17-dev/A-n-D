'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GARMENT_HOOK, GARMENT_RAIL_Y, WARDROBE_SPAN, wardrobePresentation } from '@/lib/wardrobe-presentation';
import type { Realm } from '@/lib/side';
import type { GarmentView } from '@/lib/wardrobe-state';
import '@/styles/scene.css';

export type ScenePiece = { id: string; model: string | null; offset: number };
type Props = {
  pieces: ScenePiece[]; activeId: string; realm: Realm; focused: boolean;
  preloadPieces?: ScenePiece[];
  view: GarmentView; rotation: number;
  paused?: boolean; standalone?: boolean; hoveredId?: string | null; dragOffset?: number;
  onStatus: (id: string, ready: boolean) => void;
};
type Pose = Pick<ReturnType<typeof wardrobePresentation>, 'x' | 'y' | 'z' | 'scale' | 'turn' | 'tilt' | 'opacity'>;
type Model = {
  root: THREE.Group; content: THREE.Group; mixer: THREE.AnimationMixer;
  materials: THREE.Material[]; width: number; pose: Pose; from: Pose;
  focused: boolean; transitionAt: number; entryAt: number; active: boolean;
  offset: number; realmEntry: boolean; entryOrigin: Pose | null; exitAt: number; exitPose: Pose | null;
};
const poseKeys = ['x', 'y', 'z', 'scale', 'turn', 'tilt', 'opacity'] as const;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

// The same strong ease-out curve used for the DOM product reveal.
function easeOut(progress: number) {
  const x = clamp(progress);
  if (x === 0 || x === 1) return x;
  let low = 0, high = 1, t = x;
  for (let i = 0; i < 10; i++) {
    t = (low + high) / 2;
    const curveX = 3 * (1 - t) ** 2 * t * .23 + 3 * (1 - t) * t * t * .32 + t ** 3;
    if (curveX < x) low = t; else high = t;
  }
  return 1 - (1 - t) ** 3;
}

/** A persistent scene: garments turn on their hangers, then lift out of the same rack. */
export function WardrobeScene(props: Props) {
  // Each world is its own page, so there is no in-place realm handover: the scene always starts settled.
  const motionPaused = false, phase = 'idle' as string, requestedRealm = props.realm;
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ ...props, motionPaused, phase, requestedRealm });
  const invalidate = useRef<() => void>(() => {});
  latest.current = { ...props, motionPaused, phase, requestedRealm };
  useEffect(() => { invalidate.current(); });

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' }); }
    catch { latest.current.pieces.forEach(piece => latest.current.onStatus(piece.id, false)); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-6, 6, WARDROBE_SPAN / 2, -WARDROBE_SPAN / 2, .1, 40);
    camera.position.set(0, 0, 12);
    const ambient = new THREE.HemisphereLight(0xfff8ed, 0x82766c, 1.1);
    const key = new THREE.DirectionalLight(0xffead2, 3.6); key.position.set(-3, 5, 5);
    const fill = new THREE.DirectionalLight(0xf7e8de, .85); fill.position.set(4, 1, 4);
    const rim = new THREE.DirectionalLight(0xffffff, 3.5); rim.position.set(0, 3, -4);
    scene.add(ambient, key, fill, rim);
    const models = new Map<string, Model>();
    const loading = new Set<string>();
    const failed = new Set<string>();
    const loader = new GLTFLoader();
    let dead = false, visible = true, contextLost = false, frame = 0, lastTime = 0, width = 1, height = 1;
    let signature = '', reportedActiveId = '', realm = latest.current.realm, realmAt = performance.now(), rodOpacity = latest.current.focused ? 0 : 1;
    let realmChanged = phase !== 'idle', realmDirection = props.realm === 'demons' ? 1 : -1, coverAt = 0, previousPhase = phase;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const rodMaterial = new THREE.MeshStandardMaterial({ color: 0x9d8d76, metalness: .72, roughness: .32, transparent: true });
    let rod: THREE.Mesh | undefined;
    // A few distant flecks live behind the garment, in this same render loop.
    // They never cross the print or create another canvas/animation scheduler.
    const fleckGeometry = new THREE.BufferGeometry();
    const fleckPositions = new Float32Array(34 * 3);
    fleckGeometry.setAttribute('position', new THREE.BufferAttribute(fleckPositions, 3));
    const sprite = document.createElement('canvas'); sprite.width = sprite.height = 32;
    const brush = sprite.getContext('2d');
    if (brush) {
      const light = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
      light.addColorStop(0, 'rgba(255,255,255,1)'); light.addColorStop(.28, 'rgba(255,255,255,.65)'); light.addColorStop(1, 'rgba(255,255,255,0)');
      brush.fillStyle = light; brush.fillRect(0, 0, 32, 32);
    }
    const fleckTexture = new THREE.CanvasTexture(sprite);
    const fleckMaterial = new THREE.PointsMaterial({ map: fleckTexture, size: 4.5, sizeAttenuation: false, color: 0x9f8969, transparent: true, opacity: .58, depthWrite: false });
    const flecks = new THREE.Points(fleckGeometry, fleckMaterial); flecks.frustumCulled = false; scene.add(flecks);

    function resize() {
      width = Math.max(container!.clientWidth, 1); height = Math.max(container!.clientHeight, 1);
      const span = latest.current.standalone ? 4.6 : WARDROBE_SPAN;
      camera.left = -span * width / height / 2; camera.right = -camera.left;
      camera.top = span / 2; camera.bottom = -span / 2; camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      if (rod) { scene.remove(rod); rod.geometry.dispose(); }
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => {
        const x = camera.left * 1.1 + (camera.right - camera.left) * 1.1 * i / 24;
        return new THREE.Vector3(x, GARMENT_RAIL_Y + .010 * x * x, -.03);
      }));
      rod = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .012, 8, false), rodMaterial);
      scene.add(rod); wake();
    }

    function dispose(root: THREE.Object3D) {
      const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(), geometries = new Set<THREE.BufferGeometry>();
      root.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        }
      });
      textures.forEach(texture => { const data = texture.source?.data; texture.dispose(); if (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap) data.close(); });
      materials.forEach(material => material.dispose()); geometries.forEach(geometry => geometry.dispose());
    }

    function addHanger(content: THREE.Group) {
      const material = new THREE.MeshStandardMaterial({ color: 0x6e4931, roughness: .62 });
      const points = [new THREE.Vector3(-.52,.74,-.03),new THREE.Vector3(0,.99,-.03),new THREE.Vector3(.52,.74,-.03),new THREE.Vector3(-.52,.74,-.03)];
      const shape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 24, .025, 6, false), material);
      const hookPoints = [[0,.99],[0,1.12],[-.04,1.17],[-.065,1.23],[-.04,1.3],[.02,1.34],[.08,1.32],[.11,1.26],[.085,1.21],[.045,1.19]].map(([x,y])=>new THREE.Vector3(x,y,-.03));
      const hook = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hookPoints), 24, .012, 6, false), new THREE.MeshStandardMaterial({ color: 0x998b79, metalness: .8, roughness: .3 }));
      shape.name = 'wardrobe-hanger'; hook.name = 'wardrobe-hook'; content.add(shape, hook);
    }

    function targetPose(piece: ScenePiece, garmentWidth = 2.55) {
      const p = latest.current;
      const previewId = p.hoveredId ?? p.activeId;
      return wardrobePresentation({ width, height, offset: piece.offset,
        previewOffset: p.pieces.find(item => item.id === previewId)?.offset ?? 0,
        preview: piece.id === previewId, focused: p.focused, selected: piece.id === p.activeId,
        standalone: p.standalone, view: p.view, rotation: p.rotation, dragOffset: p.dragOffset, garmentWidth,
      });
    }

    function setOpacity(model: Model, opacity: number) {
      for (const material of model.materials) {
        const transparent = opacity < .999;
        if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
        material.opacity = opacity;
        material.depthWrite = !transparent;
      }
    }

    async function loadPending() {
      const ordered = [...latest.current.pieces].sort((a,b) => Number(b.id === latest.current.activeId) - Number(a.id === latest.current.activeId) || Math.abs(a.offset)-Math.abs(b.offset));
      ordered.push(...(latest.current.preloadPieces ?? []).filter(piece => !ordered.some(item => item.id === piece.id)));
      for (const piece of ordered) {
        if (dead || !piece.model || models.has(piece.id) || loading.has(piece.id) || failed.has(piece.id)) continue;
        loading.add(piece.id);
        try {
          const gltf = await loader.loadAsync(piece.model);
          if (dead || ![...latest.current.pieces, ...latest.current.preloadPieces ?? []].some(item => item.id === piece.id)) { dispose(gltf.scene); continue; }
          const root = new THREE.Group(), content = new THREE.Group();
          root.add(content); content.add(gltf.scene); content.position.y = -GARMENT_HOOK;
          const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
          const normalise = 2 / Math.max(size.y, .001);
          gltf.scene.scale.setScalar(normalise); gltf.scene.position.copy(center).multiplyScalar(-normalise);
          gltf.scene.traverse(object => {
            if (!(object instanceof THREE.Mesh)) return;
            object.frustumCulled = false;
            for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
              if (material instanceof THREE.MeshStandardMaterial) { material.envMapIntensity = .5; material.roughness = Math.max(.7, material.roughness); }
            }
          });
          addHanger(content);
          const materials = new Set<THREE.Material>();
          root.traverse(object => { if (object instanceof THREE.Mesh) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => materials.add(material)); });
          const currentPiece = [...latest.current.pieces, ...latest.current.preloadPieces ?? []].find(item => item.id === piece.id)!;
          const garmentWidth = size.x * normalise;
          const pose = targetPose(currentPiece, garmentWidth);
          const mixer = new THREE.AnimationMixer(gltf.scene);
          for (const clip of gltf.animations) mixer.clipAction(clip).play();
          const rank = [...latest.current.pieces].sort((a,b) => a.offset-b.offset).findIndex(item => item.id === piece.id);
          const model: Model = { root, content, mixer, materials: [...materials], width: garmentWidth,
            pose: { ...pose }, from: { ...pose }, focused: latest.current.focused,
            transitionAt: -1000, entryAt: realmChanged ? realmAt + 120 + Math.abs(piece.offset) * 45 : Math.max(realmAt + rank * 45, performance.now()), active: latest.current.pieces.some(item => item.id === piece.id),
            offset: piece.offset, realmEntry: realmChanged, entryOrigin: null, exitAt: 0, exitPose: null };
          if (!model.active) root.visible = false;
          models.set(piece.id, model); scene.add(root);
          latest.current.onStatus(piece.id, !contextLost); wake();
        } catch { failed.add(piece.id); if (!dead) latest.current.onStatus(piece.id, false); }
        finally { loading.delete(piece.id); }
      }
    }

    function reconcile(time: number) {
      const p = latest.current;
      if (p.phase === 'cover' && previousPhase !== 'cover') coverAt = time;
      previousPhase = p.phase;
      if (p.realm !== realm) {
        realmDirection = p.realm === 'demons' ? 1 : -1;
        for (const model of models.values()) if (model.active) {
          model.exitAt = time; model.exitPose = { ...model.pose, x: model.root.position.x, y: model.root.position.y - GARMENT_HOOK * model.pose.scale, turn: model.root.rotation.y };
        }
        realm = p.realm; realmAt = time; realmChanged = true;
      }
      container!.dataset.realmHandover = String(realmChanged && time - realmAt < 1100);
      if (p.activeId !== reportedActiveId) {
        reportedActiveId = p.activeId;
        if (models.has(p.activeId)) p.onStatus(p.activeId, !contextLost);
      }
      const next = p.pieces.map(piece => piece.id).join('|') + '~' + (p.preloadPieces ?? []).map(piece => piece.id).join('|');
      if (next !== signature) { signature = next; void loadPending(); }
      if (models.size > 9) {
        for (const [id, model] of models) {
          if (p.pieces.some(piece => piece.id === id)) continue;
          if ((model.exitAt && time - model.exitAt < 850) || p.preloadPieces?.some(piece => piece.id === id)) continue;
          scene.remove(model.root); model.mixer.stopAllAction(); dispose(model.root); models.delete(id); p.onStatus(id, false);
          if (models.size <= 9) break;
        }
      }
    }

    function draw(time: number) {
      frame = 0;
      if (dead) return;
      reconcile(time);
      const p = latest.current, dt = Math.min((time - lastTime) / 1000 || .016, .05); lastTime = time;
      const dark = p.realm === 'demons';
      const reduced = motion.matches || p.motionPaused;
      const colorAlpha = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
      key.position.lerp(new THREE.Vector3(dark ? -4 : -3, dark ? 2 : 5, 5), colorAlpha);
      ambient.color.lerp(new THREE.Color(dark ? 0xf1d4da : 0xfff8ed), colorAlpha);
      ambient.groundColor.lerp(new THREE.Color(dark ? 0x45343c : 0x82766c), colorAlpha);
      key.color.lerp(new THREE.Color(dark ? 0xffd3c5 : 0xffead2), colorAlpha);
      fill.color.lerp(new THREE.Color(dark ? 0xeeb6c2 : 0xf7e8de), colorAlpha);
      rim.color.lerp(new THREE.Color(dark ? 0xe0c6ce : 0xffffff), colorAlpha);
      flecks.visible = p.focused && p.view === '3d' && !reduced;
      if (flecks.visible) {
        const span = p.standalone ? 4.6 : WARDROBE_SPAN;
        const count = width < 600 ? 18 : 34;
        fleckGeometry.setDrawRange(0, count);
        fleckMaterial.color.lerp(new THREE.Color(dark ? 0xe3a17f : 0x9f8969), colorAlpha);
        for (let i = 0; i < count; i++) {
          const x = ((i * .61803398875) % 1);
          const travel = ((i * .38196601125 + time * .000018 * (dark ? 1 : -1)) % 1 + 1) % 1;
          fleckPositions[i * 3] = camera.left + x * (camera.right - camera.left) + Math.sin(time * .00022 + i) * .11;
          fleckPositions[i * 3 + 1] = (travel - .5) * span;
          fleckPositions[i * 3 + 2] = -1.5;
        }
        fleckGeometry.attributes.position.needsUpdate = true;
      }
      const follow = reduced ? 1 : 1 - Math.exp(-dt * 16);
      rodOpacity += ((p.focused || p.standalone ? 0 : 1) - rodOpacity) * follow;
      rodMaterial.opacity = rodOpacity;
      if (rod) rod.visible = rodOpacity > .001;
      for (const [id, model] of models) {
        const piece = p.pieces.find(item => item.id === id);
        if (!piece) {
          if (model.exitAt && model.exitPose && !motion.matches && time - model.exitAt < 800) {
            const progress = clamp((time - model.exitAt) / 720), travel = progress * progress;
            const source = model.exitPose, x = source.x - realmDirection * (camera.right - camera.left) * .9 * travel;
            model.root.visible = true; model.root.position.set(x, source.y + GARMENT_HOOK * source.scale + (p.focused || p.standalone ? 0 : .010 * (x * x - source.x * source.x)), source.z - travel * .6);
            model.root.rotation.y = source.turn + realmDirection * travel * .9; model.root.rotation.z = source.tilt - realmDirection * Math.sin(progress * Math.PI) * .05;
            setOpacity(model, source.opacity * (1 - Math.max(0, (progress - .55) / .45)));
          } else model.root.visible = false;
          model.active = false; continue;
        }
        const target = targetPose(piece, model.width);
        if (!model.active) {
          model.entryOrigin = model.exitAt && model.root.visible ? { ...model.pose, x: model.root.position.x, y: model.root.position.y - GARMENT_HOOK * model.pose.scale, turn: model.root.rotation.y } : null;
          model.active = true; model.realmEntry = realmChanged && time - realmAt < 1800;
          model.entryAt = model.realmEntry ? realmAt + 120 + Math.abs(piece.offset) * 45 : time + Math.max(0, piece.offset + 3) * 45;
          model.pose = { ...target };
        }
        model.exitAt = 0; model.offset = piece.offset;
        if (model.focused !== p.focused) {
          model.from = { ...model.pose }; model.focused = p.focused; model.transitionAt = time;
        }
        const duration = p.focused ? 500 : 450;
        const transitioning = time - model.transitionAt < duration;
        if (reduced) Object.assign(model.pose, target);
        else if (transitioning) {
          const progress = easeOut((time - model.transitionAt) / duration);
          for (const name of poseKeys) model.pose[name] = model.from[name] + (target[name] - model.from[name]) * progress;
        } else {
          for (const name of poseKeys) model.pose[name] += (target[name] - model.pose[name]) * follow;
        }
        const entry = motion.matches ? 1 : model.realmEntry ? easeOut((time - model.entryAt) / 800) : reduced || p.focused || p.standalone ? 1 : easeOut((time - model.entryAt) / 450);
        const opacity = model.pose.opacity * entry;
        model.root.visible = opacity > .002;
        if (!model.root.visible) continue;
        setOpacity(model, opacity);
        const pose = model.pose;
        const distance = model.realmEntry ? realmDirection * (camera.right - camera.left) * .65 : -.25;
        const entryX = model.entryOrigin ? model.entryOrigin.x * (1 - entry) + pose.x * entry : pose.x + (1 - entry) * distance;
        const entryY = model.entryOrigin ? model.entryOrigin.y * (1 - entry) + pose.y * entry : pose.y + (model.realmEntry && !p.focused && !p.standalone ? .010 * (entryX * entryX - pose.x * pose.x) : 0);
        model.root.position.set(entryX, entryY + GARMENT_HOOK * pose.scale, pose.z - (1 - entry) * .4);
        model.root.scale.setScalar(pose.scale);
        const arrival = p.standalone && !reduced && p.rotation === 0 ? 1 - easeOut((time - model.entryAt) / 650) : 0;
        model.root.rotation.y = model.entryOrigin ? model.entryOrigin.turn * (1 - entry) + pose.turn * entry : pose.turn + (1 - entry) * (model.realmEntry ? -realmDirection * .85 : .16) + arrival * .18;
        model.root.rotation.z = reduced ? 0 : pose.tilt + Math.sin(time * .00065 + piece.offset) * .004;
        if (p.phase === 'cover' && p.requestedRealm !== p.realm && !motion.matches) {
          const anticipation = easeOut((time - coverAt) / 320), direction = p.requestedRealm === 'demons' ? 1 : -1;
          model.root.position.x -= direction * anticipation * .55; model.root.rotation.y += direction * anticipation * .32;
        }
        for (const child of model.content.children) if (child.name === 'wardrobe-hanger' || child.name === 'wardrobe-hook') child.visible = !p.standalone;
        if (!reduced && !p.paused) model.mixer.update(dt * .35);
      }
      if (visible && !document.hidden && !p.paused && !contextLost) renderer.render(scene, camera);
      if (visible && !document.hidden && !p.paused && !contextLost && !reduced) frame = requestAnimationFrame(draw);
    }

    function wake() { if (!dead && !frame && visible && !document.hidden && !latest.current.paused && !contextLost) { lastTime = performance.now(); frame = requestAnimationFrame(draw); } }
    invalidate.current = wake;
    const observer = new ResizeObserver(resize); observer.observe(container); resize();
    const intersection = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? true; wake(); }); intersection.observe(container);
    function lost(event: Event) { event.preventDefault(); contextLost = true; models.forEach((_model,id) => latest.current.onStatus(id,false)); latest.current.pieces.forEach(piece => latest.current.onStatus(piece.id,false)); }
    function restored() { contextLost = false; models.forEach((_model,id) => latest.current.onStatus(id,true)); wake(); }
    renderer.domElement.addEventListener('webglcontextlost', lost); renderer.domElement.addEventListener('webglcontextrestored', restored);
    document.addEventListener('visibilitychange', wake); motion.addEventListener('change', wake);
    // Loading is independent of the animation loop: a direct Front/Back link
    // can pause the canvas immediately and still prepare the active 3D view.
    void loadPending(); wake();
    return () => {
      dead = true; invalidate.current = () => {}; cancelAnimationFrame(frame); observer.disconnect(); intersection.disconnect();
      document.removeEventListener('visibilitychange', wake); motion.removeEventListener('change', wake);
      renderer.domElement.removeEventListener('webglcontextlost', lost); renderer.domElement.removeEventListener('webglcontextrestored', restored);
      models.forEach(model => { model.mixer.stopAllAction(); dispose(model.root); });
      fleckGeometry.dispose(); fleckMaterial.dispose(); fleckTexture.dispose();
      if (rod) rod.geometry.dispose(); rodMaterial.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, []);
  return <div className="wardrobe-canvas" ref={host} aria-hidden="true" />;
}
