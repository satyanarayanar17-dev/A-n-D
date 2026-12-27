import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * The brand's emblem as sculpture: a feathered wing, a dagger and a bat wing. The hall shows all three;
 * each boutique shows a pair of its own wings at the height of a person, as if someone had just stepped out of them.
 */
type Parts = { angel: THREE.Object3D; dagger: THREE.Mesh; demon: { bones: THREE.BufferGeometry[]; membranes: THREE.BufferGeometry[]; seat: THREE.Vector3 }; angelSeat: THREE.Vector3; maps: { gilt: Maps; feather: Maps; lacquer: Maps; membrane: Maps } };
type Maps = { normal: THREE.Texture | null; detail: THREE.Texture | null };
let parts: Promise<Parts> | null = null;

async function loadParts(): Promise<Parts> {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.loadAsync('/media/house/emblem/emblem.glb'); scene.updateMatrixWorld(true);
  const angel = scene.getObjectByName('angel_wing')!, demon = scene.getObjectByName('demon_wing')!, dagger = scene.getObjectByName('dagger')!;
  const bones: THREE.BufferGeometry[] = [], membranes: THREE.BufferGeometry[] = [], inverse = demon.matrixWorld.clone().invert();
  demon.traverse(o => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const g = plain(mesh.geometry); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
    const count = g.getAttribute('position').count, flex = new Float32Array(count), source = g.getAttribute('_flex') ?? g.getAttribute('color');
    if (source) for (let i = 0; i < count; i++) flex[i] = source.getX(i);
    g.setAttribute('flex', new THREE.BufferAttribute(flex, 1)); g.deleteAttribute('color'); g.deleteAttribute('_flex');
    (mesh.name.startsWith('membrane') || mesh.parent?.name.startsWith('membrane') ? membranes : bones).push(g);
  });
  const mapsOf = (root: THREE.Object3D, test: (name: string) => boolean): Maps => {
    let out: Maps = { normal: null, detail: null };
    root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.normalMap && test(m.name)) out = { normal: m.normalMap, detail: m.roughnessMap }; });
    return out;
  };
  const maps = { gilt: mapsOf(scene, n => n === 'gilt'), feather: mapsOf(scene, n => n.startsWith('ivory') && n !== 'ivory'), lacquer: mapsOf(scene, n => n === 'lacquer'), membrane: mapsOf(scene, n => n === 'membrane') };
  let blade: THREE.Mesh | null = null; dagger.traverse(o => { if ((o as THREE.Mesh).isMesh && !blade) blade = o as THREE.Mesh; });
  const found = blade as THREE.Mesh | null; if (!found) throw new Error('The emblem has no dagger.');
  found.geometry = plain(found.geometry); found.geometry.applyMatrix4(found.matrixWorld);
  return { angel, dagger: found, demon: { bones, membranes, seat: demon.position.clone() }, angelSeat: angel.position.clone(), maps };
}

/** Quantised attributes as ordinary floats, so geometry can be moved freely. */
function plain(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); if (source.index) g.setIndex(source.index);
  for (const [name, a] of Object.entries(source.attributes)) {
    const out = new Float32Array(a.count * a.itemSize), read = ['getX', 'getY', 'getZ', 'getW'] as const;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = (a as THREE.BufferAttribute)[read[k]](i);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  return g;
}

export type Finish = 'gilt' | 'ivory' | 'lacquer' | 'oxblood';
type WingUniforms = { fan: THREE.IUniform<number>; gust: THREE.IUniform<number>; clock: THREE.IUniform<number>; through: THREE.IUniform<number> };

/** Skin stretched between the fingers of the wing: thick along the bones, thin between them, with veins that fork away from the wrist. */
const skinInput = /* glsl */`
uniform float through;
#ifdef WING_SKIN
varying float vThin;
varying vec2 vWing;
float grain2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(grain2(i), grain2(i + vec2(1., 0.)), f.x), mix(grain2(i + vec2(0., 1.)), grain2(i + vec2(1., 1.)), f.x), f.y); }
float ridge(vec2 p, float w) { return 1. - smoothstep(0., w, abs(cloud(p) * 2. - 1.)); }
float skinHeight(vec2 p, float px) {
  vec2 d = p - vec2(.215, .430); float r = length(d), a = atan(d.y, d.x); vec2 q = vec2(a * 13., r * 1.9); q.x += (cloud(p * 11.) - .5) * .9 + (cloud(p * 31.) - .5) * .22;
  // Creases finer than a pixel fade out instead of sparkling.
  float big = ridge(q, .13) * .8, small = ridge(q * vec2(2.7, 2.2) + 3.7, .17) * .42 * smoothstep(.0052, .0016, px), fine = ridge(vec2(q.x * 5.2, r * 9.) + 1.3, .34) * .20 * smoothstep(.0026, .0008, px);
  return max(big, max(small, fine)) * smoothstep(.05, .16, r) * (.35 + .65 * smoothstep(.02, .62, vThin)) + cloud(p * 90.) * .08 * smoothstep(.0040, .0012, px);
}
#endif
`;
const skinRelief = /* glsl */`
#include <normal_fragment_maps>
float lets = through;
#ifdef WING_SKIN
{
  vec2 px = dFdx(vWing), py = dFdy(vWing); float size = max(length(px), length(py)), skin = skinHeight(vWing, size), thin = smoothstep(.02, .62, vThin);
  lets *= mix(.10, 1., thin * thin) * (1. - .72 * skin) * mix(.72, 1.1, cloud(vWing * 8. + 2.)) * 1.7;
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), rx = cross(dy, normal), ry = cross(normal, dx); float det = dot(dx, rx);
  normal = normalize(abs(det) * normal - sign(det) * ((skinHeight(vWing + px, size) - skin) * rx + (skinHeight(vWing + py, size) - skin) * ry) * .0023);
  diffuseColor.rgb *= mix(1.18, .52, skin); roughnessFactor = clamp(roughnessFactor + skin * .10 - .02, .05, 1.);
}
#endif
`;

const translucent = /* glsl */`
#include <lights_fragment_maps>
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  iblIrradiance += getIBLIrradiance(-geometryNormal) * lets;
#endif
#if NUM_SPOT_LIGHTS > 0
{
  SpotLight lamp; IncidentLight behind;
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
    lamp = spotLights[i]; getSpotLightInfo(lamp, geometryPosition, behind);
    reflectedLight.directDiffuse += behind.color * diffuseColor.rgb * lets * .5 * RECIPROCAL_PI * max(dot(-geometryNormal, behind.direction), 0.) ;
  }
  #pragma unroll_loop_end
}
#endif
`;

/** The bat wing folds like a fan about its wrist; membranes and bones share the same rule, so they never part. */
const foldWing = /* glsl */`
attribute float flex;
uniform float fan;
uniform float gust;
uniform float clock;
const vec2 wrist = vec2(.215, .430);
float foldAngle(vec2 p, out float reach) {
  vec2 d = p - wrist; reach = length(d);
  float arm = -1.93, a = atan(d.y, d.x); a = a < arm - .35 ? a + 6.2831853 : a;
  float open = max(a - arm, 0.);
  // The fingers near the arm stop first.
  return (arm + open * mix(fan, 1., smoothstep(.55, .0, open) * .5) - a) * step(arm, a) * smoothstep(.0, .06, reach);
}
`;

function wingMaterial(finish: Finish | 'membrane', maps: Maps, uniforms: WingUniforms, fold: boolean): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, normalMap: maps.normal, roughnessMap: maps.detail, aoMap: maps.detail, aoMapIntensity: .9 });
  if (finish === 'gilt') { m.color.setRGB(1.0, .63, .23); m.metalness = 1; m.roughness = .27; m.normalScale.set(.9, .9); m.aoMapIntensity = 1; }
  if (finish === 'ivory') { m.color.setRGB(.90, .86, .79); m.roughness = .62; m.normalScale.set(.7, .7); m.clearcoat = .35; m.clearcoatRoughness = .3; }
  if (finish === 'lacquer') { m.color.setRGB(.215, .0028, .0065); m.roughness = .26; m.normalScale.set(.25, .25); m.clearcoat = 1; m.clearcoatRoughness = .05; m.specularIntensity = .8; }
  if (finish === 'oxblood') { m.color.setRGB(.030, .0008, .0018); m.roughness = .20; m.normalScale.set(.3, .3); m.clearcoat = 1; m.clearcoatRoughness = .04; }
  if (finish === 'membrane') { m.color.setRGB(.115, .0015, .0040); m.roughness = .50; m.normalScale.set(.9, .9); m.specularIntensity = .7; m.specularColor.setRGB(1, .55, .52); m.clearcoat = .30; m.clearcoatRoughness = .30; m.defines = { ...m.defines, WING_SKIN: 1 }; }
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    if (fold) shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${foldWing}\n#ifdef WING_SKIN\nvarying float vThin;\nvarying vec2 vWing;\n#endif`)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef WING_SKIN\nvThin = flex; vWing = position.xy;\n#endif')
      .replace('#include <beginnormal_vertex>', /* glsl */`float reach; float turned = foldAngle(position.xy, reach); float cs = cos(turned), sn = sin(turned);
        vec3 objectNormal = vec3(mat2(cs, sn, -sn, cs) * normal.xy, normal.z);`)
      .replace('#include <begin_vertex>', /* glsl */`vec2 spread = mat2(cs, sn, -sn, cs) * (position.xy - wrist) + wrist;
        float ripple = sin(clock * 1.7 + position.x * 5. - position.y * 3.) * .010 + sin(clock * 2.9 + position.y * 9.) * .004;
        vec3 transformed = vec3(spread, position.z - reach * (1. - fan) * .10) + objectNormal * flex * (ripple + gust * .055 * (.6 + .4 * sin(clock * 6. + position.x * 8.)));
        transformed.z += reach * reach * gust * .05;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${skinInput}`).replace('#include <normal_fragment_maps>', skinRelief).replace('#include <lights_fragment_maps>', translucent)
      // A polished edge one pixel wide would sparkle along its whole length.
      .replace('#include <opaque_fragment>', `outgoingLight /= max(1., max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / ${finish === 'gilt' ? '2.6' : '1.5'});\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `ad-wing-${fold}-${finish === 'membrane'}-${finish === 'gilt'}`;
  return m;
}

/** The same folding for the shadow. */
function wingShadow(uniforms: WingUniforms) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${foldWing}`)
      .replace('#include <begin_vertex>', /* glsl */`float reach; float turned = foldAngle(position.xy, reach); float cs = cos(turned), sn = sin(turned); vec3 transformed = vec3(mat2(cs, sn, -sn, cs) * (position.xy - wrist) + wrist, position.z - reach * (1. - fan) * .10 + reach * reach * gust * .05);`);
  };
  m.customProgramCacheKey = () => 'ad-wing-shadow';
  return m;
}

type Feather = { node: THREE.Object3D; rest: number; long: number; at: number; swing: number; speed: number; share: number };

/** One wing with its own opening, breathing and response to the hand. */
export class Wing {
  readonly root = new THREE.Group();
  readonly uniforms: WingUniforms = { fan: { value: 1 }, gust: { value: 0 }, clock: { value: 0 }, through: { value: 0 } };
  readonly materials: THREE.MeshPhysicalMaterial[] = [];
  private readonly feathers: Feather[] = [];
  private open = 0; private speed = 0;
  target = 1;
  private gust = 0; private gustSpeed = 0;
  private readonly seat = new THREE.Group();
  constructor(source: Parts, readonly kind: 'angel' | 'demon', finish: Finish, readonly mirrored: boolean, readonly phase: number) {
    this.root.add(this.seat); if (mirrored) this.root.scale.x = -1;
    if (kind === 'angel') {
      const quill = wingMaterial(finish, source.maps.gilt, this.uniforms, false), material = wingMaterial(finish, source.maps.feather, this.uniforms, false); this.materials.push(material, quill); this.uniforms.through.value = finish === 'ivory' ? .45 : 0;
      const copy = source.angel.clone(true); copy.position.set(0, 0, 0); this.seat.add(copy);
      copy.traverse(o => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.material = mesh.name.startsWith('feather') || mesh.parent?.name.startsWith('feather') ? material : quill; mesh.castShadow = mesh.receiveShadow = true; } });
      copy.children.forEach(node => {
        if (!node.name.startsWith('feather')) return;
        let long = .2; node.traverse(o => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.geometry.computeBoundingBox(); long = mesh.geometry.boundingBox!.max.y; } });
        const rest = 2 * Math.atan2(node.quaternion.z, node.quaternion.w), wrapped = rest < 0 ? rest + Math.PI * 2 : rest; node.rotation.set(0, 0, wrapped);
        this.feathers.push({ node, rest: wrapped, long, at: node.position.y, swing: 0, speed: 0, share: THREE.MathUtils.clamp((Math.PI - wrapped) / 2.2, 0, 1) });
      });
    } else {
      const skin = wingMaterial('membrane', source.maps.membrane, this.uniforms, true), bone = wingMaterial(finish, source.maps.lacquer, this.uniforms, true); this.materials.push(skin, bone); this.uniforms.through.value = .16;
      const shadow = wingShadow(this.uniforms), add = (g: THREE.BufferGeometry, m: THREE.Material) => { const mesh = new THREE.Mesh(g, m); mesh.customDepthMaterial = shadow; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.seat.add(mesh); };
      source.demon.membranes.forEach(g => add(g, skin)); source.demon.bones.forEach(g => add(g, bone));
    }
  }

  /** A hand or a breath of air passing: `strength` is signed. */
  stir(strength: number, at?: THREE.Vector3) {
    this.gustSpeed += strength * 3.2;
    if (!at) { this.feathers.forEach(f => { f.speed += strength * (.6 + Math.random() * .5) * f.long; }); return; }
    local.copy(at); this.seat.worldToLocal(local);
    for (const f of this.feathers) {
      tip.set(0, f.long * .7, 0).applyQuaternion(f.node.quaternion).add(f.node.position);
      const near = Math.exp(-((tip.x - local.x) ** 2 + (tip.y - local.y) ** 2) / .07); f.speed += strength * near * 5.5;
    }
  }

  get opened() { return this.open; }
  snap() { this.open = this.target; this.speed = 0; }

  update(dt: number, time: number, calm: boolean) {
    const h = Math.min(dt, 1 / 30);
    this.speed += ((this.target - this.open) * 9.5 - this.speed * 4.1) * h; this.open += this.speed * h;
    this.gustSpeed += (-this.gust * 46 - this.gustSpeed * 4.6) * h; this.gust += this.gustSpeed * h; this.gust = THREE.MathUtils.clamp(this.gust, -1.4, 1.4);
    const breath = calm ? 0 : Math.sin(time * .62 + this.phase), o = this.open;
    this.seat.rotation.y = (1 - o) * -.95 + breath * .045 + this.gust * .05; this.seat.rotation.z = (1 - o) * .22 + breath * .012;
    this.uniforms.clock.value = calm ? 0 : time + this.phase; this.uniforms.fan.value = THREE.MathUtils.lerp(.30, 1, o) + breath * .016; this.uniforms.gust.value = this.gust;
    for (const f of this.feathers) {
      f.speed += (-f.swing * (70 / (.35 + f.long)) - f.speed * 4.2) * h; f.swing += f.speed * h; f.swing = THREE.MathUtils.clamp(f.swing, -.42, .42);
      const folded = Math.PI + .06 - (Math.PI - f.rest) * .26, late = THREE.MathUtils.clamp(o * 1.25 - f.share * .12 * (1 - Math.min(o, 1)), 0, 1.12);
      const ease = late > 1 ? o : late;
      f.node.rotation.z = THREE.MathUtils.lerp(folded, f.rest, ease) - (calm ? 0 : Math.sin(time * .62 + this.phase - f.share * 1.3) * .020 * (.3 + f.share)) + f.swing;
      f.node.rotation.x = f.swing * -.55; f.node.rotation.y = f.swing * .35;
    }
  }
  dispose() { this.materials.forEach(m => m.dispose()); }
}

/** A dagger flanked by one wing of each kind, or a pair of one kind. */
export class Sculpture {
  readonly root = new THREE.Group();
  readonly wings: Wing[] = [];
  readonly dagger: THREE.Mesh | null = null;
  private readonly gilt: THREE.MeshPhysicalMaterial | null = null;
  private constructor() { /* use make() */ }
  static async make(kind: 'emblem' | 'angels' | 'demons'): Promise<Sculpture> {
    parts ??= loadParts(); parts.catch(() => { parts = null; });
    const source = await parts, s = new Sculpture(), own = s as unknown as { dagger: THREE.Mesh | null; gilt: THREE.MeshPhysicalMaterial | null };
    const add = (wing: Wing, x: number, y: number) => { wing.root.position.set(x, y, 0); s.wings.push(wing); s.root.add(wing.root); };
    if (kind === 'emblem') {
      add(new Wing(source, 'angel', 'gilt', false, 0), source.angelSeat.x, source.angelSeat.y); add(new Wing(source, 'demon', 'lacquer', false, .7), source.demon.seat.x, source.demon.seat.y);
      own.gilt = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: .34, normalMap: source.maps.gilt.normal, roughnessMap: source.maps.gilt.detail, aoMap: source.maps.gilt.detail }); own.gilt.normalScale.set(.45, .45); own.gilt.color.setRGB(1, .72, .34);
      own.dagger = new THREE.Mesh(source.dagger.geometry, own.gilt); own.dagger.castShadow = own.dagger.receiveShadow = true; s.root.add(own.dagger);
    } else if (kind === 'angels') { add(new Wing(source, 'angel', 'gilt', false, 0), -.085, 0); add(new Wing(source, 'angel', 'gilt', true, .25), .085, 0); }
    else { add(new Wing(source, 'demon', 'oxblood', true, 0), -.09, 0); add(new Wing(source, 'demon', 'oxblood', false, .25), .09, 0); }
    return s;
  }
  set light(env: { map: THREE.Texture; level: number }) {
    [...this.wings.flatMap(w => w.materials), ...(this.gilt ? [this.gilt] : [])].forEach(m => { m.envMap = env.map; m.envMapIntensity = env.level; m.needsUpdate = true; });
  }
  open(amount: number, snap = false) { this.wings.forEach(w => { w.target = amount; if (snap) w.snap(); }); }
  stir(strength: number, at?: THREE.Vector3) { this.wings.forEach(w => w.stir(strength, at)); }
  update(dt: number, time: number, calm: boolean) { this.wings.forEach(w => w.update(dt, time, calm)); }
  dispose() { this.wings.forEach(w => w.dispose()); this.gilt?.dispose(); this.root.removeFromParent(); }
}
const local = new THREE.Vector3(), tip = new THREE.Vector3();
