import * as THREE from 'three';
import type { Place } from './plan';

/**
 * What hangs in the air. Angels: slow dust in the window light and the odd falling feather.
 * Demons: embers that rise and wink out. The hall has a little of each on its own side.
 */
const vertex = /* glsl */`
attribute vec4 seed;
uniform float time;
uniform vec3 low;
uniform vec3 high;
uniform float size;
uniform float rise;
uniform float scale;
varying float vGlow;
varying float vSide;
void main() {
  vec3 span = high - low; float life = fract(seed.y + time * rise * (.35 + .9 * seed.w));
  vec3 p = low + span * vec3(seed.x, rise < 0. ? 1. + fract(seed.y + time * rise * (.35 + .9 * seed.w)) - 1. : life, seed.z);
  p.x += sin(time * (.13 + seed.w * .21) + seed.z * 40.) * (.18 + .3 * seed.y); p.z += cos(time * (.11 + seed.x * .17) + seed.y * 30.) * .22;
  vec4 eye = viewMatrix * vec4(p, 1.);
  float twinkle = .55 + .45 * sin(time * (1.2 + seed.w * 3.4) + seed.x * 60.);
  vGlow = smoothstep(0., .12, life) * smoothstep(1., .62, life) * twinkle; vSide = p.x;
  gl_Position = projectionMatrix * eye;
  gl_PointSize = clamp(size * (.4 + seed.w * seed.w * 1.6) * scale / max(-eye.z, .3), 0., 42.);
}`;
const fragment = /* glsl */`
uniform vec3 colour;
uniform vec3 other;
uniform float amount;
uniform float split;
varying float vGlow;
varying float vSide;
void main() {
  float d = length(gl_PointCoord - .5) * 2.; float soft = exp(-d * d * 5.5) - .004; if (soft < .01) discard;
  gl_FragColor = vec4(mix(colour, mix(colour, other, step(0., vSide)), split) * soft * vGlow * amount, 1.);
}`;

export class Air {
  readonly root = new THREE.Group();
  private readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly feathers: THREE.InstancedMesh | null = null;
  private readonly falling: { at: THREE.Vector3; turn: THREE.Euler; speed: number; phase: number; size: number }[] = [];
  constructor(place: Place, count: number, bounds: { low: THREE.Vector3; high: THREE.Vector3 }) {
    const seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const ember = place === 'demons';
    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        time: { value: 0 }, low: { value: bounds.low }, high: { value: bounds.high }, size: { value: ember ? .016 : .012 }, rise: { value: ember ? .055 : .010 }, scale: { value: 900 },
        colour: { value: ember ? new THREE.Color(3.4, .72, .16) : new THREE.Color(1.0, .86, .62) }, other: { value: new THREE.Color(3.0, .5, .14) }, amount: { value: ember ? 1 : .55 }, split: { value: place === 'hall' ? 1 : 0 },
      },
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.root.add(this.points);
    if (place === 'angels') {
      const n = 7; this.feathers = new THREE.InstancedMesh(down(), new THREE.MeshStandardMaterial({ map: downPicture(), transparent: true, alphaTest: .12, side: THREE.DoubleSide, roughness: .9, color: 0xfffaf0 }), n);
      this.feathers.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.feathers.frustumCulled = false; this.root.add(this.feathers);
      for (let i = 0; i < n; i++) this.falling.push({ at: new THREE.Vector3(THREE.MathUtils.lerp(bounds.low.x + .6, bounds.high.x - .6, Math.random()), Math.random() * 4, THREE.MathUtils.lerp(-6, 5, Math.random())), turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), speed: .10 + Math.random() * .09, phase: Math.random() * 6, size: .75 + Math.random() * .6 });
    }
  }
  set light(env: { map: THREE.Texture; level: number }) { if (this.feathers) { const m = this.feathers.material as THREE.MeshStandardMaterial; m.envMap = env.map; m.envMapIntensity = env.level; m.needsUpdate = true; } }
  update(dt: number, time: number, scale: number) {
    this.material.uniforms.time.value = time; this.material.uniforms.scale.value = scale;
    if (!this.feathers) return;
    this.falling.forEach((f, i) => {
      const rock = Math.sin(time * 1.1 + f.phase);
      f.at.y -= f.speed * dt * (1.15 - .5 * Math.abs(rock)); f.at.x += Math.cos(time * 1.1 + f.phase) * .11 * dt; f.at.z += Math.sin(time * .5 + f.phase) * .05 * dt;
      if (f.at.y < .015) { f.at.y = 4.2; f.at.x = (Math.random() - .5) * 6; f.at.z = THREE.MathUtils.lerp(-6, 4.5, Math.random()); }
      f.turn.x = Math.PI / 2 + rock * .55; f.turn.z = f.phase + time * .16; f.turn.y = Math.cos(time * 1.1 + f.phase) * .5;
      q.setFromEuler(f.turn); m4.compose(f.at, q, v3.setScalar(f.size)); this.feathers!.setMatrixAt(i, m4);
    });
    this.feathers.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.points.geometry.dispose(); this.material.dispose(); if (this.feathers) { this.feathers.geometry.dispose(); (this.feathers.material as THREE.Material).dispose(); this.feathers.dispose(); } }
}
const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v3 = new THREE.Vector3();

function down() {
  const g = new THREE.PlaneGeometry(.045, .13, 3, 8), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -(y * y) * 1.7 - x * x * 6); p.setX(i, x + y * y * .7); }
  g.computeVertexNormals(); return g;
}
/** A small downy feather, drawn barb by barb. */
function downPicture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 368; const k = c.getContext('2d')!; k.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const t = i / 520, y = 344 - t * 318, w = 56 * Math.sin(Math.min(1, t * 1.5 + .12) * Math.PI * .62) * (1 - t ** 5) * (.85 + Math.random() * .22), s = i % 2 ? 1 : -1, fluff = t < .28 ? 1 : .2;
    k.strokeStyle = `rgba(255,${250 - Math.random() * 14},${240 - Math.random() * 18},${.35 + Math.random() * .3})`; k.lineWidth = .8 + Math.random() * .7; k.beginPath(); k.moveTo(64, y);
    k.quadraticCurveTo(64 + s * w * .55, y - 6 + (Math.random() - .5) * 18 * fluff, 64 + s * w, y - 26 * (1 - t * .4) + (Math.random() - .5) * 30 * fluff); k.stroke();
  }
  k.strokeStyle = 'rgba(236,222,198,.95)'; k.lineWidth = 2.4; k.beginPath(); k.moveTo(64, 366); k.lineTo(64, 40); k.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
