import * as THREE from 'three';
import { loadPack, type Pack } from './pack';
import { Cloth, type ClothPose } from './cloth';
import { picture, type Porter } from './pictures';
import { createFabric, type Fabric, type FabricTextures, type Print, type Rect } from './fabric';
import type { Realm } from '@/lib/side';

const BASE = '/media/house/garment';
export type PrintBook = Record<string, { dye: [number, number, number]; front: { rect: Rect; size: [number, number] }; back: { rect: Rect; size: [number, number] } }>;

/** Height of the hanger's rail above the garment's origin (the high point of the shoulder). */
export const RAIL_ABOVE_SHOULDER = .0875;

/** Everything all garments share: meshes, construction textures, hangers and the prints already loaded. */
export class TeeKit {
  readonly textures: FabricTextures;
  readonly label: THREE.Texture;
  private readonly prints = new Map<string, Promise<THREE.Texture>>();
  private readonly geometry = new Map<string, THREE.BufferGeometry>();
  private constructor(readonly cage: Pack, readonly light: Pack, readonly book: PrintBook, private readonly anisotropy: number, textures: FabricTextures, label: THREE.Texture, private readonly porter: Porter | null) {
    this.textures = textures; this.label = label;
  }

  static async load(anisotropy: number, porter: Porter | null = null): Promise<TeeKit> {
    const map = async (file: string, repeat: boolean, aniso = anisotropy) => {
      const texture = await picture(`${BASE}/${file}`);
      texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; texture.anisotropy = aniso;
      return texture;
    };
    const [cage, light, book, height, mask, knit, stitch, wash, label] = await Promise.all([
      loadPack(`${BASE}/tee-cage.bin`), loadPack(`${BASE}/tee-light.bin`), fetch(`${BASE}/prints/prints.json`).then(r => r.json() as Promise<PrintBook>),
      map('tee-height.webp', false), map('tee-mask.webp', false), map('knit.webp', true), map('stitch.webp', true), map('wash.webp', true), wovenLabel(),
    ]);
    await porter?.bring([height, mask, knit, stitch, wash, label]);
    return new TeeKit(cage, light, book, anisotropy, { height, mask, knit, stitch, wash }, label, porter);
  }

  /** The full-detail mesh, with topstitching and neck label; fetched only when a garment is seen up close. */
  fine() { return loadPack(`${BASE}/tee-fine.bin`); }

  print(id: string, side: 'front' | 'back', close: boolean): Promise<THREE.Texture> {
    const file = `${id}-${side}${close ? '-close' : ''}.webp`;
    let pending = this.prints.get(file);
    if (!pending) {
      pending = picture(`${BASE}/prints/${file}`).then(async texture => {
        texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = this.anisotropy; texture.premultiplyAlpha = false;
        texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
        await this.porter?.bring([texture]); return texture;
      });
      pending.catch(() => this.prints.delete(file));
      this.prints.set(file, pending);
    }
    return pending;
  }

  shape(pack: Pack, pose: ClothPose, part: '' | 'stitch/' | 'label/' = ''): THREE.BufferGeometry {
    const key = `${pack.info.vertices}/${part}${pose}`, known = this.geometry.get(key);
    if (known) return known;
    const g = new THREE.BufferGeometry(), at = (name: string) => `${part}${pose}/${name}`;
    g.setAttribute('position', new THREE.BufferAttribute(pack.metres(at('position')), 3));
    const n = pack.raw(at('normal')); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n, v => v / 32767), 3));
    const i = pack.raw(`${part}bindIndex`), w = pack.raw(`${part}bindWeight`), ao = pack.raw(at('ao')), count = i.length / 3;
    g.setAttribute('bindIndex', new THREE.BufferAttribute(Float32Array.from(i), 3));
    g.setAttribute('bindWeight', new THREE.BufferAttribute(Float32Array.from(w, v => v / 16384), 3));
    if (part) {
      const uv = pack.raw(`${part}uv`); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv, v => v / (part === 'stitch/' ? 256 : 65535)), 2));
      g.setAttribute('shade', new THREE.BufferAttribute(Float32Array.from(ao, v => v / 255), 1));
    } else {
      g.setAttribute('atlas', new THREE.BufferAttribute(Float32Array.from(pack.raw('uv'), v => v / 65535), 2));
      const flag = pack.raw('flag'), surface = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) { surface[k * 3] = ao[k * 2] / 255; surface[k * 3 + 1] = ao[k * 2 + 1] / 255; surface[k * 3 + 2] = flag[k] / 255; }
      g.setAttribute('surface', new THREE.BufferAttribute(surface, 3));
    }
    g.setIndex(new THREE.BufferAttribute(pack.raw(`${part}index`), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -.36, 0), .62);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-.5, -.85, -.35), new THREE.Vector3(.5, .12, .35));
    this.geometry.set(key, g);
    return g;
  }
}

/** The woven neck label: the brand mark in thread on a satin tape. */
async function wovenLabel(): Promise<THREE.Texture> {
  const w = 552, h = 360, canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#16120f'; c.fillRect(0, 0, w, h);
  try {
    const svg = await (await fetch('/brand/mark-lite.svg')).text();
    const image = new Image(); image.src = URL.createObjectURL(new Blob([svg.replace(/currentColor/g, '#e8dcc4')], { type: 'image/svg+xml' }));
    await image.decode(); const iw = 330, ih = iw * image.height / image.width; c.drawImage(image, (w - iw) / 2, 28, iw, ih); URL.revokeObjectURL(image.src);
  } catch { /* The tape is still a tape without its mark. */ }
  c.fillStyle = '#e8dcc4'; c.textAlign = 'center'; c.font = '500 30px Cormorant, Georgia, serif'; c.fillText('ANGELS  &  DEMONS', w / 2, 322);
  const data = c.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, weave = ((x >> 1) + y) % 4 < 2 ? 1.07 : .90; for (let j = 0; j < 3; j++) data.data[k + j] = Math.min(255, data.data[k + j] * weave + 4); }
  c.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

/** A tube with an elliptical section swept along points; `size` gives half height and half depth. */
function sweep(points: THREE.Vector3[], size: (t: number) => [number, number], around = 18): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points), steps = 64, p: number[] = [], n: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = curve.getPointAt(t), d = curve.getTangentAt(t), up = new THREE.Vector3(-d.y, d.x, 0).normalize(), side = new THREE.Vector3().crossVectors(d, up).normalize();
    const taper = Math.min(1, Math.sqrt(Math.min(t, 1 - t) * 60)), [a, b] = size(t);
    for (let k = 0; k <= around; k++) {
      const f = k / around * Math.PI * 2, ca = Math.cos(f), sa = Math.sin(f), e = .78, cx = Math.sign(ca) * Math.abs(ca) ** e, sx = Math.sign(sa) * Math.abs(sa) ** e;
      p.push(...c.clone().addScaledVector(up, cx * a * taper).addScaledVector(side, sx * b * taper).toArray());
      n.push(...up.clone().multiplyScalar(ca / a).addScaledVector(side, sa / b).normalize().toArray());
      uv.push(t * .44, k / around * .08);
      if (i < steps && k < around) { const q = i * (around + 1) + k; index.push(q, q + around + 1, q + 1, q + 1, q + around + 1, q + around + 2); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return g;
}

let hangerShapes: { wood: THREE.BufferGeometry; hook: THREE.BufferGeometry; collar: THREE.BufferGeometry } | null = null;
export type HangerLook = { wood: THREE.Material; metal: THREE.Material };

/** A contoured wooden hanger; its hook swivels, so it can face any way on the rail. */
export function buildHanger(look: HangerLook): THREE.Group {
  if (!hangerShapes) {
    const arm = [[-.217, -.0855, .012], [-.170, -.063, .0085], [-.120, -.041, .004], [-.060, -.029, .001], [0, -.0195, 0], [.060, -.029, .001], [.120, -.041, .004], [.170, -.063, .0085], [.217, -.0855, .012]].map(v => new THREE.Vector3(...v as [number, number, number]));
    const wood = sweep(arm, t => { const e = Math.abs(t - .5) * 2; return [.0098 + .0042 * e, .0112 + .0082 * e * e]; });
    const path = new THREE.CurvePath<THREE.Vector3>(), v = (y: number, z: number) => new THREE.Vector3(0, y, z);
    path.add(new THREE.LineCurve3(v(-.014, 0), v(.050, 0)));
    const loop: THREE.Vector3[] = [v(.050, 0)]; const cy = .0805, r = .0215;
    for (let k = 0; k <= 22; k++) { const a = -1.15 + k / 22 * 4.75; loop.push(v(cy + Math.sin(a) * r, Math.cos(a) * r)); }
    path.add(new THREE.CatmullRomCurve3(loop));
    const hook = new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 90, .00185, 10);
    const collar = new THREE.CylinderGeometry(.0048, .0062, .010, 20); collar.translate(0, -.006, 0);
    hangerShapes = { wood, hook, collar };
  }
  const group = new THREE.Group(), wood = new THREE.Mesh(hangerShapes.wood, look.wood), hook = new THREE.Mesh(hangerShapes.hook, look.metal), collar = new THREE.Mesh(hangerShapes.collar, look.metal);
  wood.castShadow = hook.castShadow = true; wood.receiveShadow = true;
  hook.name = 'hook'; group.add(wood, hook, collar);
  return group;
}

export type TeeOptions = { pose: ClothPose; hanger?: HangerLook | null; close?: boolean };

/**
 * One T-shirt. `root` is placed in the room; `swing` turns about the hanger's hook.
 * The origin of the cloth is the high point of the shoulder.
 */
export class Tee {
  readonly root = new THREE.Group();
  readonly swing = new THREE.Group();
  readonly cloth: Cloth;
  readonly fabric: Fabric;
  readonly mesh: THREE.Mesh;
  id = '';
  realm: Realm = 'angels';
  /** Wanted and present turn about the vertical, in radians. */
  turn = 0; turnTarget = 0; private spin = 0;
  stiffness = 34; damping = 7.5;
  private readonly extras: THREE.Mesh[] = [];
  private readonly hanger: THREE.Group | null = null;
  private readonly hand = { point: new THREE.Vector3(), press: new THREE.Vector3(), drag: new THREE.Vector3(), radius: .11 };
  private touching = 0;
  private readonly lastHand = new THREE.Vector3();
  private wantPrint = '';
  private lastPosition = new THREE.Vector3(NaN);
  private readonly velocity = new THREE.Vector3();
  private readonly shift = new THREE.Vector3();
  close = false;

  constructor(private readonly kit: TeeKit, readonly options: TeeOptions) {
    this.cloth = new Cloth(kit.cage, options.pose);
    this.fabric = createFabric(kit.textures, this.cloth.texture, kit.label);
    this.mesh = new THREE.Mesh(kit.shape(kit.light, options.pose), this.fabric.cloth);
    this.mesh.customDepthMaterial = this.fabric.depth; this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.swing.add(this.mesh); this.root.add(this.swing);
    if (options.hanger) { this.hanger = buildHanger(options.hanger); this.swing.add(this.hanger); this.hanger.rotation.z = options.pose === 'hang-b' ? -.012 : .012; }
    if (options.close) void this.setClose();
  }

  /** Swap to the full-detail cloth with real topstitching. */
  async setClose() {
    if (this.close) return;
    const fine = await this.kit.fine();
    if (this.close) return;
    this.close = true;
    this.mesh.geometry = this.kit.shape(fine, this.options.pose);
    const stitch = new THREE.Mesh(this.kit.shape(fine, this.options.pose, 'stitch/'), this.fabric.stitch), label = new THREE.Mesh(this.kit.shape(fine, this.options.pose, 'label/'), this.fabric.label);
    stitch.renderOrder = 2; stitch.receiveShadow = label.receiveShadow = true;
    this.extras.push(stitch, label); this.swing.add(stitch, label);
    if (this.id) await this.dress(this.id, true);
  }

  /** Put another piece's dye and print on the cloth. Resolves when its artwork is on the shirt. */
  async dress(id: string, close = this.close): Promise<boolean> {
    const entry = this.kit.book[id];
    if (!entry) return false;
    this.wantPrint = `${id}${close}`;
    const [front, back] = await Promise.all([this.kit.print(id, 'front', close), this.kit.print(id, 'back', close)]);
    if (this.wantPrint !== `${id}${close}`) return false;
    this.id = id; this.realm = id.startsWith('demons') ? 'demons' : 'angels';
    const print = (map: THREE.Texture, rect: Rect): Print => ({ map, rect });
    this.fabric.setPrint(new THREE.Color(...entry.dye), print(front, entry.front.rect), print(back, entry.back.rect));
    return true;
  }

  setShadows(on: boolean) { this.mesh.castShadow = on; }

  /** A pointer over the shirt. `ray` is in world space; returns the distance to the cloth, or null. */
  touch(ray: THREE.Ray, strength = 1): number | null {
    toLocal.copy(this.swing.matrixWorld).invert(); localRay.copy(ray).applyMatrix4(toLocal);
    const distance = this.cloth.hit(localRay, contact);
    if (distance === null) { this.touching = 0; return null; }
    const { hand } = this;
    if (this.touching > 0) hand.drag.subVectors(contact.point, this.lastHand).multiplyScalar(60).clampLength(0, 2.6); else hand.drag.set(0, 0, 0);
    this.lastHand.copy(contact.point); hand.point.copy(contact.point);
    // A light palm: the cloth gives way along the line of sight, a little more where it hangs free.
    hand.press.copy(localRay.direction).multiplyScalar(.038 * strength);
    this.touching = 1;
    return distance;
  }
  release() {
    if (this.touching) this.cloth.impulse(this.hand.point, push.copy(this.hand.drag).multiplyScalar(.35).addScaledVector(this.hand.press, -6), .16);
    this.touching = 0;
  }

  /** Let the shirt fall into place from a little height, as if just hung up or pulled on. */
  settle(strength = 1) {
    for (let k = 0; k < 5; k++) this.cloth.impulse(anywhere.set((Math.random() - .5) * .5, -.15 - Math.random() * .5, .08), push.set((Math.random() - .5) * .8, .5 + Math.random() * .4, (Math.random() - .3) * 1.1).multiplyScalar(strength), .22);
  }

  update(dt: number, air = 0): boolean {
    const step = Math.min(dt, 1 / 30);
    const force = (this.turnTarget - this.turn) * this.stiffness - this.spin * this.damping;
    this.spin += force * step; this.turn += this.spin * step;
    this.swing.rotation.y = this.turn;
    // Acceleration of the hanger itself, seen from the shirt.
    this.root.getWorldPosition(present);
    this.shift.set(0, 0, 0);
    if (!Number.isNaN(this.lastPosition.x) && step > 0) {
      moved.subVectors(present, this.lastPosition).divideScalar(step);
      this.shift.subVectors(moved, this.velocity).divideScalar(step).clampLength(0, 5).applyAxisAngle(UP, -this.turn);
      this.velocity.lerp(moved, .5);
    }
    this.lastPosition.copy(present);
    if (this.hanger) { const hook = this.hanger.getObjectByName('hook'); if (hook) hook.rotation.y = -this.turn; }
    const hand = this.touching > 0 ? this.hand : null;
    const changed = this.cloth.update(dt, { hand, spin: this.spin, turn: force, shift: this.shift, air });
    if (hand) hand.drag.multiplyScalar(.82);
    return changed || Math.abs(this.spin) > .002;
  }

  dispose() { this.cloth.dispose(); this.fabric.dispose(); this.root.removeFromParent(); }
}

const UP = new THREE.Vector3(0, 1, 0), toLocal = new THREE.Matrix4(), localRay = new THREE.Ray(), present = new THREE.Vector3(), moved = new THREE.Vector3(), push = new THREE.Vector3(), anywhere = new THREE.Vector3();
const contact = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
