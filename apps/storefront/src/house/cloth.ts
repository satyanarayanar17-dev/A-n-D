import * as THREE from 'three';
import type { Pack } from './pack';

/**
 * Live cloth for one garment: a cage of about 540 particles joined by stretch and bend constraints
 * (small-step position-based dynamics). The drape itself was solved offline; here only the motion
 * away from it is simulated, so the shirt always settles back into its natural folds. The detailed
 * mesh follows the cage in the vertex shader through a small texture of positions, rotations and
 * creases: folds finer than the cage appear where the cloth is pushed together, and relax slowly.
 */
export type ClothPose = 'worn' | 'hang-a' | 'hang-b' | 'hang-c';

type Shared = { index: Uint16Array; edges: Uint16Array; bends: Uint16Array; neighbours: number[][]; count: number };
const sharedCache = new WeakMap<Pack, Shared>();

function topology(pack: Pack): Shared {
  const known = sharedCache.get(pack);
  if (known) return known;
  const index = pack.raw('index') as Uint16Array, count = pack.info.vertices;
  const sides = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = index[t + k], b = index[t + (k + 1) % 3], c = index[t + (k + 2) % 3], key = Math.min(a, b) * 65536 + Math.max(a, b);
    const list = sides.get(key);
    if (list) list.push(c); else sides.set(key, [c]);
  }
  const edges: number[] = [], bends: number[] = [], neighbours: number[][] = Array.from({ length: count }, () => []);
  for (const [key, across] of sides) {
    const a = Math.floor(key / 65536), b = key % 65536;
    edges.push(a, b); neighbours[a].push(b); neighbours[b].push(a);
    if (across.length === 2) bends.push(across[0], across[1]);
  }
  const shared = { index, edges: Uint16Array.from(edges), bends: Uint16Array.from(bends), neighbours, count };
  sharedCache.set(pack, shared);
  return shared;
}

const STEP = 1 / 240;
/** How far a moving hand takes the cloth with it: metres for each metre per second. */
const CARRY = .016;

type Cut = { facing?: { pairs: Uint16Array; way: Float32Array; least: Float32Array }; tangentWeights?: Float32Array[]; strain?: { fit: Float32Array; short: Float32Array }[] };
const cuts = new WeakMap<Pack, Partial<Record<ClothPose, Cut>>>();
function cut(pack: Pack, pose: ClothPose): Cut { let all = cuts.get(pack); if (!all) cuts.set(pack, all = {}); return all[pose] ??= {}; }

export class Cloth {
  readonly texture: THREE.DataTexture;
  readonly count: number;
  /** True while anything is still visibly moving. */
  awake = false;
  private readonly s: Shared;
  private readonly rest: Float32Array;
  private readonly normal: Float32Array;
  private readonly x: Float32Array;
  private readonly prev: Float32Array;
  private readonly v: Float32Array;
  private readonly inverse: Float32Array;
  private readonly spring: Float32Array;
  private readonly depth: Float32Array;
  private readonly edgeRest: Float32Array;
  private readonly bendRest: Float32Array;
  /** Front and back, facing each other: pairs of particles, the way between them, and the least they may be apart. */
  private readonly facing: { pairs: Uint16Array; way: Float32Array; least: Float32Array };
  private readonly tangentWeights: Float32Array[];
  private readonly restFrame: Float32Array;
  private readonly data: Float32Array;
  private readonly worn: boolean;
  /** Per particle: how the lengths of its edges add up to the strain of the cloth, along the weave and across it. */
  private readonly strain: { fit: Float32Array; short: Float32Array }[];
  /** Per particle: how deep the creases are that run across each of four directions, 45 degrees apart. */
  private readonly crease: Float32Array;
  private creased = 0;
  private left = 0;
  private quiet = 1;
  private clock = Math.random() * 100;

  constructor(pack: Pack, pose: ClothPose) {
    const s = this.s = topology(pack), n = this.count = s.count;
    this.worn = pose === 'worn';
    this.rest = pack.metres(`${pose}/position`);
    const packed = pack.raw(`${pose}/normal`), contact = pack.raw(`${pose}/contact`);
    this.normal = Float32Array.from(packed, value => value / 32767);
    this.x = this.rest.slice(); this.prev = this.rest.slice(); this.v = new Float32Array(n * 3);
    this.inverse = new Float32Array(n); this.spring = new Float32Array(n); this.depth = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const y = this.rest[i * 3 + 1], ax = Math.abs(this.rest[i * 3]), touch = contact[i] / 255;
      const drop = THREE.MathUtils.clamp(-(y + (this.worn ? .06 : .09)) / .62, 0, 1);
      const sleeve = THREE.MathUtils.smoothstep(ax, .22, .36);
      // The shoulders carry the shirt; everything below hangs from them more and more freely.
      const loose = Math.max(drop, sleeve * .75), pinned = touch > .55 && y > (this.worn ? -.10 : -.12);
      this.inverse[i] = pinned ? 0 : 1;
      const omega = THREE.MathUtils.lerp(26, this.worn ? 6.2 : 4.4, Math.pow(loose, .55));
      this.spring[i] = omega * omega;
      // How far cloth can be pressed towards the body (or towards the other layer).
      this.depth[i] = this.worn ? THREE.MathUtils.lerp(.030 * (1 - touch) + .002, .055, drop * drop) : THREE.MathUtils.lerp(.006, .06, drop);
    }
    const length = (a: number, b: number) => Math.hypot(this.rest[a * 3] - this.rest[b * 3], this.rest[a * 3 + 1] - this.rest[b * 3 + 1], this.rest[a * 3 + 2] - this.rest[b * 3 + 2]);
    this.edgeRest = Float32Array.from({ length: s.edges.length / 2 }, (_, k) => length(s.edges[k * 2], s.edges[k * 2 + 1]));
    this.bendRest = Float32Array.from({ length: s.bends.length / 2 }, (_, k) => length(s.bends[k * 2], s.bends[k * 2 + 1]));
    // What only depends on how the shirt hangs is worked out once for all shirts that hang that way.
    const known = cut(pack, pose);
    this.facing = known.facing ??= this.layers();
    // Tangent weights: how each neighbour edge contributes to a steady reference direction.
    this.tangentWeights = known.tangentWeights ??= s.neighbours.map((list, i) => {
      const nx = this.normal[i * 3], ny = this.normal[i * 3 + 1], nz = this.normal[i * 3 + 2];
      let tx = 0 - nx * ny, ty = 1 - ny * ny, tz = 0 - nz * ny; // "up" projected onto the cloth
      if (Math.hypot(tx, ty, tz) < .3) { tx = 1 - nx * nx; ty = -ny * nx; tz = -nz * nx; }
      const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
      return Float32Array.from(list, j => ((this.rest[j * 3] - this.rest[i * 3]) * tx + (this.rest[j * 3 + 1] - this.rest[i * 3 + 1]) * ty + (this.rest[j * 3 + 2] - this.rest[i * 3 + 2]) * tz));
    });
    this.restFrame = new Float32Array(n * 9);
    this.data = new Float32Array(n * 3 * 4);
    this.texture = new THREE.DataTexture(this.data, n, 3, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.frames(this.restFrame);
    this.crease = this.data.subarray(n * 8);
    this.strain = known.strain ??= s.neighbours.map((list, i) => this.fit(list, i));
    this.write();
  }

  /** Least squares: the strain (across, along, shear) that explains best how much every edge at this particle has changed. */
  private fit(list: number[], i: number) {
    const { rest: r, restFrame: f } = this, o = i * 9, rows: [number, number, number][] = [], short = new Float32Array(list.length), m = [.02, 0, 0, .02, 0, .02];
    list.forEach((j, k) => {
      const dx = r[j * 3] - r[i * 3], dy = r[j * 3 + 1] - r[i * 3 + 1], dz = r[j * 3 + 2] - r[i * 3 + 2];
      // On both layers the pattern's own left-to-right runs against the second axis of the frame.
      const u = -(dx * f[o + 3] + dy * f[o + 4] + dz * f[o + 5]), v = dx * f[o] + dy * f[o + 1] + dz * f[o + 2], l = Math.hypot(u, v) || 1, a = u / l, b = v / l, row: [number, number, number] = [a * a, b * b, 2 * a * b];
      rows.push(row); short[k] = 1 / Math.max(1e-5, Math.hypot(dx, dy, dz));
      m[0] += row[0] * row[0]; m[1] += row[0] * row[1]; m[2] += row[0] * row[2]; m[3] += row[1] * row[1]; m[4] += row[1] * row[2]; m[5] += row[2] * row[2];
    });
    const [A0, B0, C0, D0, E0, F0] = m, c0 = D0 * F0 - E0 * E0, c1 = C0 * E0 - B0 * F0, c2 = B0 * E0 - C0 * D0, det = A0 * c0 + B0 * c1 + C0 * c2, c3 = A0 * F0 - C0 * C0, c4 = B0 * C0 - A0 * E0, c5 = A0 * D0 - B0 * B0;
    return { fit: Float32Array.from(rows.flatMap(([p, q, s]) => [(c0 * p + c1 * q + c2 * s) / det, (c1 * p + c3 * q + c4 * s) / det, (c2 * p + c4 * q + c5 * s) / det])), short };
  }

  /** Cotton cannot be made shorter: where it is pushed together it buckles. A crease comes at once and takes a moment to fall out. */
  private buckle(dt: number) {
    const { x, crease, strain, s: { neighbours, count } } = this, come = 1 - Math.exp(-dt * 20), go = 1 - Math.exp(-dt * 1.2), want = creaseScratch(count); let most = 0;
    for (let i = 0; i < count; i++) {
      const list = neighbours[i], { fit, short } = strain[i], i3 = i * 3; let across = 0, along = 0, shear = 0;
      for (let k = 0; k < list.length; k++) {
        const j = list[k] * 3, dx = x[j] - x[i3], dy = x[j + 1] - x[i3 + 1], dz = x[j + 2] - x[i3 + 2], e = Math.sqrt(dx * dx + dy * dy + dz * dz) * short[k] - 1;
        across += fit[k * 3] * e; along += fit[k * 3 + 1] * e; shear += fit[k * 3 + 2] * e;
      }
      const pushed = Math.hypot((across - along) / 2, shear) - (across + along) / 2 - .006, deep = pushed > 0 ? Math.min(.42, Math.sqrt(pushed)) : 0, way = .5 * Math.atan2(2 * shear, across - along) + Math.PI / 2;
      for (let k = 0; k < 4; k++) { const c = Math.cos(2 * (way - k * Math.PI / 4)); want[i * 4 + k] = c > 0 ? deep * c * c * c : 0; }
    }
    // A fold is longer than one edge of the cage: every particle listens to those around it.
    for (let i = 0; i < count; i++) {
      const list = neighbours[i], share = .62 / list.length;
      for (let k = 0; k < 4; k++) { const at = i * 4 + k; let w = want[at] * .38; for (let n = 0; n < list.length; n++) w += want[list[n] * 4 + k] * share; crease[at] += (w - crease[at]) * (w > crease[at] ? come : go); if (crease[at] > most) most = crease[at]; }
    }
    this.creased = most;
  }

  /** For every particle, the nearest one on the layer behind it. Whatever the shirt does, the two never trade places. */
  private layers() {
    const pairs: number[] = [], way: number[] = [], least: number[] = [], { rest: r, normal: n, count } = this;
    for (let i = 0; i < count; i++) {
      const a = i * 3; let best = -1, near = .0064, gap = 0, wx = 0, wy = 0, wz = 0;
      for (let j = 0; j < count; j++) {
        const b = j * 3; if (n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2] > -.35) continue;
        let x = n[a] - n[b], y = n[a + 1] - n[b + 1], z = n[a + 2] - n[b + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
        const dx = r[a] - r[b], dy = r[a + 1] - r[b + 1], dz = r[a + 2] - r[b + 2], along = dx * x + dy * y + dz * z, aside = dx * dx + dy * dy + dz * dz - along * along;
        if (along > .0005 && along < .22 && aside < near) { near = aside; best = j; gap = along; wx = x; wy = y; wz = z; }
      }
      if (best >= 0 && this.inverse[i] + this.inverse[best] > 0) { pairs.push(i, best); way.push(wx, wy, wz); least.push(Math.min(gap, Math.max(gap * .6, .008))); }
    }
    return { pairs: Uint16Array.from(pairs), way: Float32Array.from(way), least: Float32Array.from(least) };
  }
  private keepApart() {
    const { x, inverse, facing: { pairs, way, least } } = this;
    for (let k = 0; k < least.length; k++) {
      const i = pairs[k * 2], j = pairs[k * 2 + 1], a = i * 3, b = j * 3, q = k * 3, wi = inverse[i], wj = inverse[j];
      const short = least[k] - ((x[a] - x[b]) * way[q] + (x[a + 1] - x[b + 1]) * way[q + 1] + (x[a + 2] - x[b + 2]) * way[q + 2]); if (short <= 0) continue;
      const s = short / (wi + wj); x[a] += way[q] * s * wi; x[a + 1] += way[q + 1] * s * wi; x[a + 2] += way[q + 2] * s * wi; x[b] -= way[q] * s * wj; x[b + 1] -= way[q + 1] * s * wj; x[b + 2] -= way[q + 2] * s * wj;
    }
  }

  get positions() { return this.x; }
  get index() { return this.s.index; }

  /** Local frames (tangent, bitangent, normal) at every particle, from the present shape. */
  private frames(out: Float32Array) {
    const { index, neighbours, count } = this.s, x = this.x, nrm = normals(x, index, count);
    for (let i = 0; i < count; i++) {
      const list = neighbours[i], w = this.tangentWeights[i], i3 = i * 3;
      let tx = 0, ty = 0, tz = 0;
      for (let k = 0; k < list.length; k++) {
        const j = list[k] * 3, a = w[k];
        tx += (x[j] - x[i3]) * a; ty += (x[j + 1] - x[i3 + 1]) * a; tz += (x[j + 2] - x[i3 + 2]) * a;
      }
      const nx = nrm[i3], ny = nrm[i3 + 1], nz = nrm[i3 + 2], d = tx * nx + ty * ny + tz * nz;
      tx -= d * nx; ty -= d * ny; tz -= d * nz;
      const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const o = i * 9;
      out[o] = tx; out[o + 1] = ty; out[o + 2] = tz;
      out[o + 3] = ny * tz - nz * ty; out[o + 4] = nz * tx - nx * tz; out[o + 5] = nx * ty - ny * tx;
      out[o + 6] = nx; out[o + 7] = ny; out[o + 8] = nz;
    }
  }

  /** Send the shape to the vertex shader: row 0 = offset, row 1 = quaternion, row 2 = creases. */
  private write() {
    const { count } = this.s, now = frameScratch(count), rest = this.restFrame, d = this.data, x = this.x, r = this.rest;
    this.frames(now);
    for (let i = 0; i < count; i++) {
      const o = i * 9;
      // R = now * transpose(rest), both orthonormal, stored as columns (t, b, n).
      const m = (row: number, col: number) => now[o + row] * rest[o + col] + now[o + 3 + row] * rest[o + 3 + col] + now[o + 6 + row] * rest[o + 6 + col];
      const m00 = m(0, 0), m01 = m(0, 1), m02 = m(0, 2), m10 = m(1, 0), m11 = m(1, 1), m12 = m(1, 2), m20 = m(2, 0), m21 = m(2, 1), m22 = m(2, 2);
      let qx: number, qy: number, qz: number, qw: number;
      const trace = m00 + m11 + m22;
      if (trace > 0) { const s = .5 / Math.sqrt(trace + 1); qw = .25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s; }
      else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); qw = (m21 - m12) / s; qx = .25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s; }
      else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = .25 * s; qz = (m12 + m21) / s; }
      else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = .25 * s; }
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
      const i3 = i * 3, X = r[i3], Y = r[i3 + 1], Z = r[i3 + 2];
      d[i * 4] = x[i3] - (m00 * X + m01 * Y + m02 * Z);
      d[i * 4 + 1] = x[i3 + 1] - (m10 * X + m11 * Y + m12 * Z);
      d[i * 4 + 2] = x[i3 + 2] - (m20 * X + m21 * Y + m22 * Z);
      d[i * 4 + 3] = 1;
      const j = (count + i) * 4; d[j] = qx; d[j + 1] = qy; d[j + 2] = qz; d[j + 3] = qw;
    }
    this.texture.needsUpdate = true;
  }

  /** Give the cloth a push (metres per second) around a point, falling off over a radius. */
  impulse(point: THREE.Vector3, velocity: THREE.Vector3, radius: number) {
    const x = this.x, v = this.v, k = 1 / (radius * radius);
    for (let i = 0; i < this.count; i++) {
      if (!this.inverse[i]) continue;
      const i3 = i * 3, dx = x[i3] - point.x, dy = x[i3 + 1] - point.y, dz = x[i3 + 2] - point.z, w = Math.exp(-(dx * dx + dy * dy + dz * dz) * k);
      v[i3] += velocity.x * w; v[i3 + 1] += velocity.y * w; v[i3 + 2] += velocity.z * w;
    }
    this.quiet = 0; this.awake = true;
  }

  /**
   * Advance the simulation.
   * hand: a soft hand resting on the cloth, pressing along `press` (metres) around `point`.
   * spin / turn: angular speed and acceleration of the hanger, so the hem lags and swings.
   * shift: acceleration of the hanger. air: strength of the moving air in the room.
   */
  update(dt: number, input: { hand?: { point: THREE.Vector3; press: THREE.Vector3; drag: THREE.Vector3; radius: number } | null; spin?: number; turn?: number; shift?: THREE.Vector3; air?: number } = {}) {
    const { hand, spin = 0, turn = 0, shift, air = 0 } = input;
    if (hand || Math.abs(spin) > .02 || Math.abs(turn) > .05 || (shift && shift.lengthSq() > .01) || air > 0) { this.quiet = 0; this.awake = true; }
    if (!this.awake) return false;
    this.left = Math.min(this.left + dt, .05);
    const { edges, bends, count } = this.s, { x, v, prev, rest, normal, inverse, spring, depth, edgeRest, bendRest } = this;
    const steps = Math.floor(this.left / STEP);
    if (!steps) return false;
    this.left -= steps * STEP;
    const h = STEP, damp = Math.exp(-h * (this.worn ? 2.6 : 1.5)), rk = hand ? 1 / (hand.radius * hand.radius) : 0;
    let motion = 0;
    for (let step = 0; step < steps; step++) {
      this.clock += h;
      const t = this.clock, gust = air * (.55 + .45 * Math.sin(t * .37)) * Math.sin(t * .9 + 1.3 * Math.sin(t * .23));
      for (let i = 0; i < count; i++) {
        const a = i * 3, b = a + 1, c = a + 2, px = x[a], py = x[b], pz = x[c];
        prev[a] = px; prev[b] = py; prev[c] = pz;
        if (!inverse[i]) { x[a] = rest[a]; x[b] = rest[b]; x[c] = rest[c]; v[a] = v[b] = v[c] = 0; continue; }
        const k = spring[i];
        let ax = (rest[a] - px) * k, ay = (rest[b] - py) * k * 1.5, az = (rest[c] - pz) * k;
        // Forces felt inside the turning, moving frame of the hanger.
        ax += spin * spin * px * .6 - turn * pz + 2 * spin * -v[c];
        az += spin * spin * pz * .6 + turn * px + 2 * spin * v[a];
        if (shift) { ax -= shift.x; ay -= shift.y; az -= shift.z; }
        if (air) { const w = Math.sin(py * 7 + t * 1.7 + px * 4); ax += gust * .22 * (1 + w); az += gust * (.6 + .5 * w) + air * .25 * Math.sin(t * 2.3 + px * 9 + py * 5); }
        if (hand) {
          const dx = px - hand.point.x, dy = py - hand.point.y, dz = pz - hand.point.z, w = Math.exp(-(dx * dx + dy * dy + dz * dz) * rk);
          if (w > .004) {
            // Ease towards the pressed place, and let the moving hand carry cloth along with it.
            const pull = 340 * w;
            ax += (rest[a] + (hand.press.x + hand.drag.x * CARRY) * w - px) * pull + (hand.drag.x - v[a]) * w * 12;
            ay += (rest[b] + (hand.press.y + hand.drag.y * CARRY) * w - py) * pull + (hand.drag.y - v[b]) * w * 12;
            az += (rest[c] + (hand.press.z + hand.drag.z * CARRY) * w - pz) * pull + (hand.drag.z - v[c]) * w * 12;
          }
        }
        v[a] = (v[a] + ax * h) * damp; v[b] = (v[b] + ay * h) * damp; v[c] = (v[c] + az * h) * damp;
        x[a] += v[a] * h; x[b] += v[b] * h; x[c] += v[c] * h;
      }
      constrain(x, inverse, edges, edgeRest, .86, .30);
      constrain(x, inverse, bends, bendRest, .16, .20);
      this.keepApart();
      for (let i = 0; i < count; i++) {
        if (!inverse[i]) continue;
        const a = i * 3, b = a + 1, c = a + 2, nx = normal[a], ny = normal[b], nz = normal[c];
        // Never through the body, nor through the other layer.
        const sunk = (x[a] - rest[a]) * nx + (x[b] - rest[b]) * ny + (x[c] - rest[c]) * nz + depth[i];
        if (sunk < 0) { x[a] -= sunk * nx; x[b] -= sunk * ny; x[c] -= sunk * nz; }
        v[a] = (x[a] - prev[a]) / h; v[b] = (x[b] - prev[b]) / h; v[c] = (x[c] - prev[c]) / h;
        const speed = v[a] * v[a] + v[b] * v[b] + v[c] * v[c];
        if (speed > 9) { const s = 3 / Math.sqrt(speed); v[a] *= s; v[b] *= s; v[c] *= s; }
        if (step === steps - 1) motion = Math.max(motion, speed);
      }
    }
    this.buckle(dt); this.write();
    this.quiet += dt;
    if (motion > 4e-5 || this.creased > .012) this.quiet = Math.min(this.quiet, .2);
    if (this.quiet > .8 && !hand && !air) { this.awake = false; }
    return true;
  }

  /** Where a ray (in garment space) meets the cloth. */
  hit(ray: THREE.Ray, target: { point: THREE.Vector3; normal: THREE.Vector3 }): number | null {
    const { index } = this.s, x = this.x;
    let best = Infinity;
    for (let t = 0; t < index.length; t += 3) {
      A.fromArray(x, index[t] * 3); B.fromArray(x, index[t + 1] * 3); C.fromArray(x, index[t + 2] * 3);
      if (!ray.intersectTriangle(A, B, C, false, P)) continue;
      const d = P.distanceToSquared(ray.origin);
      if (d < best) { best = d; target.point.copy(P); target.normal.subVectors(B, A).cross(C.sub(A)).normalize(); }
    }
    return best < Infinity ? Math.sqrt(best) : null;
  }

  dispose() { this.texture.dispose(); }
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3();
let frameBuffer = new Float32Array(0), normalBuffer = new Float32Array(0), creaseBuffer = new Float32Array(0);
function creaseScratch(count: number) { if (creaseBuffer.length < count * 4) creaseBuffer = new Float32Array(count * 4); return creaseBuffer; }
function frameScratch(count: number) { if (frameBuffer.length < count * 9) frameBuffer = new Float32Array(count * 9); return frameBuffer; }

function normals(x: Float32Array, index: Uint16Array, count: number) {
  if (normalBuffer.length < count * 3) normalBuffer = new Float32Array(count * 3);
  const n = normalBuffer; n.fill(0);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = 0; i < count * 3; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/** One pass over distance constraints: cotton resists stretch firmly and buckles easily. */
function constrain(x: Float32Array, inverse: Float32Array, pairs: Uint16Array, rest: Float32Array, stretch: number, squash: number) {
  for (let k = 0; k < rest.length; k++) {
    const i = pairs[k * 2], j = pairs[k * 2 + 1], wi = inverse[i], wj = inverse[j], w = wi + wj;
    if (!w) continue;
    const a = i * 3, b = j * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-6) continue;
    const c = l - rest[k], s = (c > 0 ? stretch : squash) * c / (l * w);
    x[a] -= dx * s * wi; x[a + 1] -= dy * s * wi; x[a + 2] -= dz * s * wi;
    x[b] += dx * s * wj; x[b + 1] += dy * s * wj; x[b + 2] += dz * s * wj;
  }
}
