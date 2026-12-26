import * as THREE from 'three';
import type { Frame, V3, View } from './plan';

/** The view a screen of this shape needs: a tall phone frames the same subject by widening, then by stepping back. */
export function frame(view: View, aspect: number, out: Frame = { at: [0, 0, 0], look: [0, 0, 0], fov: 38, span: 1, shift: 0, lift: 0 }): Frame {
  const narrow = aspect < .82 ? view.narrow : undefined;
  out.at = [...(narrow?.at ?? view.at)]; out.look = [...(narrow?.look ?? view.look)]; out.fov = narrow?.fov ?? view.fov; out.span = narrow?.span ?? view.span ?? 1;
  out.shift = narrow?.shift ?? (aspect < .82 ? 0 : view.shift ?? 0) * THREE.MathUtils.smoothstep(aspect, .82, 1.45); out.lift = (narrow?.lift ?? view.lift ?? 0) + (narrow?.rise ?? 0) * (1 - THREE.MathUtils.smoothstep(aspect, .5, .74));
  const dx = out.at[0] - out.look[0], dy = out.at[1] - out.look[1], dz = out.at[2] - out.look[2], distance = Math.hypot(dx, dy, dz);
  const half = Math.tan(THREE.MathUtils.degToRad(out.fov) / 2), need = out.span / 2 / distance / aspect;
  if (need > half) {
    const widest = Math.tan(THREE.MathUtils.degToRad(27)), wide = Math.min(need, Math.max(half, widest)); out.fov = THREE.MathUtils.radToDeg(Math.atan(wide)) * 2;
    if (need > wide) { const back = Math.min(need / wide, 1.5); out.at = [out.look[0] + dx * back, out.look[1] + dy * back, out.look[2] + dz * back]; }
  }
  return out;
}

/**
 * On a narrow page the words leave a gap for what stands in the room. This stands the visitor so that the stretch from
 * `top` to `bottom` (metres) fills it, from `from` to `to` (shares of the screen's height), and `f.span` still fits across.
 */
export function fill(f: Frame, top: number, bottom: number, [from, to]: readonly [number, number], aspect: number): Frame {
  const distance = Math.hypot(f.at[0] - f.look[0], f.at[1] - f.look[1], f.at[2] - f.look[2]), half = Math.max((top - bottom) / Math.max(.12, to - from), f.span / aspect) / 2 / distance;
  f.fov = THREE.MathUtils.radToDeg(Math.atan(half)) * 2; f.lift = .5 - (from + to) / 2 - ((top + bottom) / 2 - f.look[1]) / (2 * distance * half);
  return f;
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export function blend(a: Frame, b: Frame, t: number): Frame {
  const v = (p: V3, q: V3): V3 => [mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t)];
  return { at: v(a.at, b.at), look: v(a.look, b.look), fov: mix(a.fov, b.fov, t), span: mix(a.span, b.span, t), shift: mix(a.shift, b.shift, t), lift: mix(a.lift, b.lift, t) };
}

/** Follows a goal like a person walking: no jolt at the start, no overshoot at the end. */
class Follow {
  speed = 0;
  constructor(public value: number) {}
  to(goal: number, time: number, dt: number) {
    const w = 2 / Math.max(time, 1e-3), x = w * dt, k = 1 / (1 + x + .48 * x * x + .235 * x * x * x), d = this.value - goal, temp = (this.speed + w * d) * dt;
    this.speed = (this.speed - w * temp) * k; this.value = goal + (d + temp) * k; return this.value;
  }
  set(value: number) { this.value = value; this.speed = 0; }
}

export class Rig {
  readonly camera = new THREE.PerspectiveCamera(38, 1, .05, 60);
  private readonly parts = Array.from({ length: 9 }, () => new Follow(0));
  private readonly head = { x: new Follow(0), y: new Follow(0) };
  /** Seconds the walk takes to settle. */
  pace = .7;
  private walk = 0;
  goal: Frame = { at: [0, 1.6, 7], look: [0, 1.7, 0], fov: 38, span: 1, shift: 0, lift: 0 };

  /** Carry the visitor to another place without breaking their stride. */
  carry(move: (at: THREE.Vector3) => THREE.Vector3, turned = false) {
    for (const i of [0, 3]) { const p = move(eye.set(this.parts[i].value, this.parts[i + 1].value, this.parts[i + 2].value)); this.parts[i].value = p.x; this.parts[i + 1].value = p.y; this.parts[i + 2].value = p.z; if (turned) { this.parts[i].speed *= -1; this.parts[i + 2].speed *= -1; } }
  }
  /** Walk a drawn path instead of following a goal. */
  lead(f: Frame, dt: number) { this.goal = f; this.numbers(f).forEach((v, i) => { const p = this.parts[i]; p.speed = dt > 0 ? (v - p.value) / dt : p.speed; p.value = v; }); this.led = true; }
  private led = false;

  private numbers(f: Frame) { return [...f.at, ...f.look, f.fov, f.shift, f.lift]; }
  jump(f: Frame) { this.goal = f; this.numbers(f).forEach((v, i) => this.parts[i].set(v)); }
  /** Where the visitor is this instant. */
  get now(): Frame { const v = this.parts.map(p => p.value); return { at: [v[0], v[1], v[2]], look: [v[3], v[4], v[5]], fov: v[6], span: 1, shift: v[7], lift: v[8] }; }
  get still() { return this.parts.every(p => Math.abs(p.speed) < .02); }

  update(dt: number, time: number, pointer: { x: number; y: number }, drift: number, calm: boolean) {
    const { camera, parts } = this, goal = this.numbers(this.goal);
    if (this.led) this.led = false; else if (calm) parts.forEach((p, i) => p.to(goal[i], .28, dt)); else parts.forEach((p, i) => p.to(goal[i], this.pace, dt));
    const [x, y, z, lx, ly, lz, fov, shift, lift] = parts.map(p => p.value);
    const hx = this.head.x.to(calm ? 0 : pointer.x * drift, .55, dt), hy = this.head.y.to(calm ? 0 : pointer.y * drift, .55, dt);
    eye.set(x, y, z); aim.set(lx, ly, lz); ahead.subVectors(aim, eye); const distance = ahead.length(); ahead.normalize(); right.crossVectors(ahead, UP).normalize();
    // Footsteps while walking, breath while standing.
    const pace = Math.hypot(parts[0].speed, parts[2].speed); this.walk += dt * Math.min(pace, 2.2) * 3.1;
    const sway = calm ? 0 : Math.sin(this.walk) * Math.min(pace, 1.5) * .006, bob = calm ? 0 : Math.abs(Math.cos(this.walk)) * Math.min(pace, 1.5) * -.009, breath = calm ? 0 : Math.sin(time * .9) * .0022 * Math.min(distance, 4);
    const reach = Math.min(distance, 6) * .055;
    eye.addScaledVector(right, hx * reach + sway); eye.y += hy * reach * .55 + bob + breath;
    camera.position.copy(eye); camera.up.copy(UP); camera.lookAt(aim);
    if (camera.fov !== fov) camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] -= shift * 2; camera.projectionMatrix.elements[9] -= lift * 2; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
  }
}
const UP = new THREE.Vector3(0, 1, 0), eye = new THREE.Vector3(), aim = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3();
