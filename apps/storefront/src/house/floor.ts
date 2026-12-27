import * as THREE from 'three';
import { Air } from './air';
import { Sculpture } from './emblem';
import { BAYS, bayX, EMBLEM, FITTING, LONG_RAIL, longRailX, PIECES, PLINTH, RAIL, ROOM_PORTAL, type Place, type V3 } from './plan';
import { Doorway } from './passage';
import { picturesOf, type Porter } from './pictures';
import { photograph, Room } from './room';
import { buildHanger, RAIL_ABOVE_SHOULDER, Tee, TeeKit, type HangerLook } from './tee';

export type Station = 'sculpture' | 'wardrobe' | 'fitting' | 'rail';
type Lamp = { from: V3; to: V3; color: number; power: number; angle: number; soft: number };
/** Two lamps follow the visitor round the store, as good shop lighting does: a key that throws shadows and a rim that draws the edge. */
const LAMPS: Record<Place, Partial<Record<Station, { key: Lamp; rim: Lamp }>>> = {
  hall: {
    sculpture: { key: { from: [-3.6, 5.4, 5.2], to: [-.2, 2.6, 0], color: 0xffe2b4, power: 46, angle: .44, soft: .8 }, rim: { from: [4.4, 4.6, 3.4], to: [.7, 2.6, 0], color: 0xffd9cf, power: 40, angle: .42, soft: .9 } },
    rail: { key: { from: [-1.5, 4.7, 7.4], to: [0, 1.45, 3.1], color: 0xfff0dc, power: 62, angle: .46, soft: .8 }, rim: { from: [1.5, 4.3, .5], to: [0, 1.5, 3.1], color: 0xffffff, power: 34, angle: .5, soft: .8 } },
  },
  angels: {
    sculpture: { key: { from: [-3.3, 3.7, 2.7], to: [0, 1.9, -1.2], color: 0xfff3de, power: 26, angle: .42, soft: .8 }, rim: { from: [2.6, 3.9, -4.1], to: [.1, 2.1, -1.2], color: 0xf2f5ff, power: 30, angle: .48, soft: .8 } },
    wardrobe: { key: { from: [-1.5, 3.7, -5.3], to: [0, 1.45, -9.28], color: 0xfff6ea, power: 20, angle: .78, soft: 1 }, rim: { from: [1.5, 2.9, -7.4], to: [0, 1.6, -9.28], color: 0xfff0dc, power: 3, angle: .7, soft: 1 } },
    fitting: { key: { from: [2.35, 3.15, -2.55], to: [4.35, 1.46, -4.2], color: 0xfff7ec, power: 12.5, angle: .40, soft: .9 }, rim: { from: [5.55, 3.05, -5.35], to: [4.35, 1.55, -4.2], color: 0xfff8ee, power: 9, angle: .5, soft: .8 } },
  },
  demons: {
    sculpture: { key: { from: [-2.9, 3.9, 2.5], to: [-.1, 1.95, -1.2], color: 0xfff0e2, power: 40, angle: .40, soft: .8 }, rim: { from: [1.7, 3.1, -4.6], to: [.05, 2.0, -1.2], color: 0xff3a3e, power: 74, angle: .5, soft: .8 } },
    wardrobe: { key: { from: [-1.6, 3.7, -5.4], to: [0, 1.45, -9.28], color: 0xffe9da, power: 20, angle: .78, soft: 1 }, rim: { from: [1.7, 3.0, -8.2], to: [0, 1.6, -9.28], color: 0xff3040, power: 5, angle: .7, soft: 1 } },
    fitting: { key: { from: [2.3, 3.2, -2.5], to: [4.35, 1.46, -4.2], color: 0xffeee2, power: 19, angle: .40, soft: .9 }, rim: { from: [5.6, 2.9, -5.35], to: [4.35, 1.6, -4.2], color: 0xff2a3c, power: 32, angle: .5, soft: .8 } },
  },
};
const HANGERS: Record<'angels' | 'demons', () => HangerLook> = {
  angels: () => ({ wood: new THREE.MeshStandardMaterial({ color: 0xb98f5c, roughness: .46 }), metal: new THREE.MeshStandardMaterial({ color: 0xd8b06a, metalness: 1, roughness: .26 }) }),
  demons: () => ({ wood: new THREE.MeshStandardMaterial({ color: 0x130e0d, roughness: .34 }), metal: new THREE.MeshStandardMaterial({ color: 0x8b8688, metalness: 1, roughness: .3 }) }),
};
const POSES = ['hang-a', 'hang-b'] as const;

/** A shirt with a home on a rail; it can be lifted off and held in front of the visitor. */
export class Hung {
  readonly tee: Tee; readonly home = new THREE.Vector3(); readonly goal = new THREE.Vector3();
  private readonly speed = new THREE.Vector3(); out = 0; wanted: string;
  constructor(kit: TeeKit, id: string, readonly index: number, hanger: HangerLook, at: V3) {
    this.wanted = id; this.tee = new Tee(kit, { pose: POSES[index % 2], hanger }); this.home.set(at[0], at[1] - RAIL_ABOVE_SHOULDER, at[2]); this.goal.copy(this.home); this.tee.root.position.copy(this.home);
    this.tee.turn = this.tee.turnTarget = (index % 2 ? 1 : -1) * .05;
  }
  move(dt: number, calm: boolean) {
    const p = this.tee.root.position, h = Math.min(dt, 1 / 30), k = calm ? 60 : 21, c = calm ? 15 : 7.6;
    // First up and off the rail, then towards the visitor.
    way.subVectors(this.goal, p); const far = way.length(); step.copy(way).multiplyScalar(k).addScaledVector(this.speed, -c); this.speed.addScaledVector(step, h); p.addScaledVector(this.speed, h);
    if (far < 1e-4 && this.speed.lengthSq() < 1e-6) { p.copy(this.goal); this.speed.set(0, 0, 0); return false; }
    return true;
  }
}
const way = new THREE.Vector3(), step = new THREE.Vector3();

/**
 * A rounded metal lip around each alcove of the wardrobe, over the line where the front meets its lining.
 * The outline is the one the alcoves were cut with (`opening` in tools/blender/house/build-boutiques.py).
 */
function lips(place: 'angels' | 'demons', metal: THREE.Material) {
  const low = .70, spring = 2.15, top = 2.65, face = -9, position: number[] = [], normal: number[] = [], index: number[] = [];
  const outline = (grow: number): [number, number][] => {
    const h = .5 + grow, up = top + grow - spring, p: [number, number][] = [[h, low]];
    if (place === 'angels') for (let i = 0; i <= 56; i++) { const a = Math.PI * i / 56; p.push([h * Math.cos(a), spring + up * Math.sin(a)]); }
    else p.push([h, spring], [h - up * .56, spring + up], [-h + up * .56, spring + up], [-h, spring]);
    p.push([-h, low]); return p;
  };
  // Across the profile: from inside the alcove, over the rounded front, back to the wood.
  const steps = [{ grow: -.004, z: -.03, out: -1, front: 0 }, { grow: -.004, z: .004, out: -.8, front: .6 }, { grow: .004, z: .009, out: -.25, front: 1 }, { grow: .024, z: .009, out: .25, front: 1 }, { grow: .032, z: .004, out: .8, front: .6 }, { grow: .032, z: -.002, out: 1, front: 0 }], lines = steps.map(s => outline(s.grow)), count = lines[0].length;
  for (let bay = 0; bay < BAYS; bay++) for (let k = 0; k < count - 1; k++) {
    // On a straight-sided opening every side keeps its own direction; on a round one the light runs along the curve.
    const at = position.length / 3, round = place === 'angels';
    for (const e of [k, k + 1]) steps.forEach((s, i) => {
      const line = lines[i], a = round ? line[Math.max(0, e - 1)] : line[k], b = round ? line[Math.min(count - 1, e + 1)] : line[k + 1], length = Math.hypot(b[0] - a[0], b[1] - a[1]), ox = (b[1] - a[1]) / length, oy = -(b[0] - a[0]) / length, n = Math.hypot(s.out, s.front);
      position.push(bayX(bay) + line[e][0], line[e][1], face + s.z); normal.push(ox * s.out / n, oy * s.out / n, s.front / n);
    });
    for (let i = 0; i < steps.length - 1; i++) { const a = at + i, b = a + steps.length; index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setIndex(index);
  const mesh = new THREE.Mesh(g, metal); mesh.name = 'alcove-lips'; return mesh;
}

let kit: Promise<TeeKit> | null = null;
export function teeKit(anisotropy: number, porter: Porter) { kit ??= TeeKit.load(anisotropy, porter); kit.catch(() => { kit = null; }); return kit; }

export class Floor {
  readonly scene = new THREE.Scene();
  room: Room | null = null; sculpture: Sculpture | null = null; air: Air | null = null; kit: TeeKit | null = null;
  bays: (Hung | null)[] = []; rail: Hung[] = []; fitting: Tee | null = null; private bayIds = ''; private railIds = ''; private fittingId = '';
  /** True once the shirt on the invisible body is the one that was asked for. */
  dressed = false;
  private readonly key = new THREE.SpotLight(0xffffff, 0, 0, .5, .8, 2); private readonly rim = new THREE.SpotLight(0xffffff, 0, 0, .5, .8, 2);
  private station: Station | null = null; private lamp = 0; private wantStation: Station = 'sculpture'; private lampX = 0; private wantX = 0;
  private envs: Partial<Record<Station | 'room', THREE.Texture>> = {};
  private readonly hangers = new Map<'angels' | 'demons', HangerLook>();
  private empty: THREE.Group | null = null;
  readonly doors: Partial<Record<'angels' | 'demons', Doorway>> = {};
  ready = false; loading: Promise<void> | null = null;
  constructor(readonly place: Place, private readonly renderer: THREE.WebGLRenderer, private readonly detail: { lightmap: 2048 | 4096; shadow: number; particles: number }, private readonly porter: Porter) {
    this.key.castShadow = detail.shadow > 0; this.key.shadow.mapSize.set(detail.shadow || 512, detail.shadow || 512); this.key.shadow.bias = -.0005; this.key.shadow.normalBias = .006; this.key.shadow.radius = 4.5; this.key.shadow.camera.near = .6; this.key.shadow.camera.far = 13;
    // The rim lamp stands behind: without a shadow of its own its light would come through a shirt's back and glow in the folds of its front.
    this.rim.castShadow = detail.shadow > 1024; this.rim.shadow.mapSize.setScalar(Math.round(detail.shadow / 2) || 512); this.rim.shadow.bias = -.0006; this.rim.shadow.normalBias = .008; this.rim.shadow.radius = 3; this.rim.shadow.camera.near = .4; this.rim.shadow.camera.far = 9;
    this.scene.add(this.key, this.key.target, this.rim, this.rim.target); this.scene.background = new THREE.Color(place === 'demons' ? 0x050304 : place === 'hall' ? 0x0a0807 : 0xd8cfc0);
  }

  load(): Promise<void> {
    this.loading ??= this.build().catch(error => { this.loading = null; throw error; });
    return this.loading;
  }
  private async build() {
    const { place, renderer, porter } = this, anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const box = place === 'hall' ? { min: new THREE.Vector3(-8, 0, -5), max: new THREE.Vector3(8, 8, 11) } : { min: new THREE.Vector3(-4.2, 0, -9.0), max: new THREE.Vector3(4.2, 4.6, 7.5) };
    const eye = place === 'hall' ? new THREE.Vector3(0, 2.2, 3.4) : new THREE.Vector3(0, 1.7, -2.6);
    const [room, sculpture, shirts] = await Promise.all([Room.load(place, box, eye, this.detail.lightmap, anisotropy), Sculpture.make(place === 'hall' ? 'emblem' : place), teeKit(anisotropy, porter)]);
    await porter.bring(picturesOf(room.group)); await porter.bring(picturesOf(sculpture.root));
    this.room = room; this.kit = shirts; this.scene.add(room.group);
    if (place === 'hall') { room.uniforms.paleTint.value.setRGB(.93, 1.05, 1.24); room.uniforms.darkTint.value.setRGB(.98, .84, .86); room.uniforms.knee.value = .85; }   // limestone in daylight, basalt at night
    // A black picture stands in for the reflections until they have been taken, so every material is prepared only once.
    const metals: THREE.MeshStandardMaterial[] = []; room.group.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && 'envMap' in m && 'metalness' in m) metals.push(m); });
    const dark = photograph(renderer, new THREE.Scene(), eye), reflect = (map: THREE.Texture) => { this.scene.environment = map; metals.forEach(m => { m.envMap = map; }); };
    reflect(dark); await porter.rehearse(this.scene);
    // Photograph the bare room: these pictures light everything that moves.
    const shots: [Station | 'room', V3][] = place === 'hall' ? [['room', [0, 2.2, 3.4]], ['sculpture', [0, 2.6, .6]], ['rail', [0, 1.6, 3.6]]] : [['room', [0, 1.7, -2.6]], ['sculpture', [0, 1.9, -.2]], ['wardrobe', [0, 1.6, -8.75]], ['fitting', [3.9, 1.5, -4.2]]];
    for (const [name, at] of shots) { const cards = name === 'sculpture' ? this.cards() : null; if (cards) this.scene.add(cards); this.envs[name] = photograph(renderer, this.scene, new THREE.Vector3(...at), 256); cards?.removeFromParent(); await porter.pause(); }
    this.hangDoors(room);
    reflect(this.envs.room!); dark.dispose();
    this.sculpture = sculpture; sculpture.light = { map: this.envs.sculpture!, level: place === 'demons' ? .8 : 1 };
    if (place === 'hall') { sculpture.root.position.set(...EMBLEM); sculpture.root.scale.setScalar(1.36); } else { sculpture.root.position.set(PLINTH[0], 1.98, PLINTH[2]); sculpture.root.scale.setScalar(1.36); this.mount(); }
    sculpture.open(0, true); this.scene.add(sculpture.root);
    this.air = new Air(place, this.detail.particles, place === 'hall' ? { low: new THREE.Vector3(-6, .1, -4), high: new THREE.Vector3(6, 6, 8) } : { low: new THREE.Vector3(-4, .05, -8), high: new THREE.Vector3(4, 4.3, 6.5) }); this.air.light = { map: this.envs.room!, level: 1 }; this.scene.add(this.air.root);
    // The room is stocked from the start: it can already be seen through its doorway.
    if (place !== 'hall') { this.stock(PIECES[place]); this.scene.add(lips(place, this.hanger(place).metal)); }
    await porter.rehearse(this.scene);
    this.ready = true;
  }
  /**
   * Polished metal only looks like metal when it has something to reflect. For its picture of the room the sculpture gets
   * what a photographer would bring: dark boards in front and narrow strips of light at the sides.
   */
  private cards() {
    const g = new THREE.Group(), z = this.place === 'hall' ? 0 : PLINTH[2], card = (w: number, h: number, at: V3, look: V3, color: THREE.Color) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })); m.position.set(at[0], at[1], at[2] + z); m.lookAt(look[0], look[1], look[2] + z); g.add(m); };
    const dark = new THREE.Color(.012, .010, .009), warm = this.place === 'demons' ? new THREE.Color(9, 6.4, 5) : new THREE.Color(9, 7.6, 5.6), side = this.place === 'angels' ? new THREE.Color(5, 5.4, 6) : new THREE.Color(8, 1.1, .8), mid: V3 = [0, 2, 1];
    card(7, 5.5, [0, 2, 5.4], mid, dark); card(3.2, 4.5, [-4.2, 1.6, 1.4], mid, dark); card(3.2, 4.5, [4.2, 1.6, 1.4], mid, dark); card(7, 2.2, [0, .05, 3.2], [0, 6, 2.8], dark);
    card(.42, 3.6, [-2.6, 2.6, 3.7], mid, warm); card(.34, 3.4, [2.9, 2.4, 3.3], mid, side); card(2.6, .4, [0, 4.5, 2.6], mid, warm); card(.2, 2.6, [-3.6, 2, .7], mid, warm); card(.2, 2.6, [3.6, 2, .7], mid, side);
    return g;
  }
  /** The glowing panels at the end of the two passages become windows onto the boutiques themselves. */
  private hangDoors(room: Room) {
    const glow = { angels: new THREE.Color(1.5, 1.28, .98), demons: new THREE.Color(1.25, .05, .055) };
    if (this.place !== 'hall') {
      // In a boutique a vaulted passage leads to the other one, and comes out in front of its fitting alcove.
      const side = this.place === 'angels' ? 'demons' as const : 'angels' as const, [px, , pz] = ROOM_PORTAL, end = px - 1.18, door = new Doorway({ x: end, z: pz, width: 1.9, height: 3.2, exit: 1.15 }, glow[side]);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.3), door.material); pane.position.set(end, 1.65, pz); pane.rotation.y = Math.PI / 2; this.scene.add(pane); this.doors[side] = door; return;
    }
    for (const side of ['angels', 'demons'] as const) {
      const mesh = room.named.get(`portal_${side}_glow`); if (!mesh) continue; mesh.updateWorldMatrix(true, false); mesh.geometry.computeBoundingBox(); const b = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
      const door = new Doorway({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, width: b.max.x - b.min.x, height: b.max.y }, glow[side]);
      door.material.uniforms.level.value = side === 'angels' ? 1 : 1.3; mesh.material = door.material; this.doors[side] = door;
    }
  }
  /** What stays sharp while the rest of the room falls out of focus. */
  subjects(station: Station, open: number | null): THREE.Object3D[] {
    if (station === 'fitting') return this.fitting ? [this.fitting.root] : [];
    if (station === 'rail') return [...this.rail.map(h => h.tee.root), ...this.scene.children.filter(o => o.name === 'long-rail')];
    const hung = station === 'wardrobe' && open !== null ? this.bays[open] : null; return hung ? [hung.tee.root] : [];
  }
  /** Slim rods carry the wings, as a museum would mount them. */
  private mount() {
    const metal = this.hanger(this.place === 'demons' ? 'demons' : 'angels').metal;
    for (const x of [-.115, .115]) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(.0075, .0075, 1.05, 16), metal); rod.position.set(x, .38 + .525, PLINTH[2] - .05); rod.castShadow = true; const foot = new THREE.Mesh(new THREE.CylinderGeometry(.034, .036, .012, 32), metal); foot.position.set(x, .386, PLINTH[2] - .05); this.scene.add(rod, foot); }
    (metal as THREE.MeshStandardMaterial).envMap = this.envs.room!;
  }
  private hanger(kind: 'angels' | 'demons') { let look = this.hangers.get(kind); if (!look) { look = HANGERS[kind](); this.hangers.set(kind, look); } return look; }
  private light(tee: Tee, station: Station) { const env = this.envs[station] ?? this.envs.room!; for (const m of [tee.fabric.cloth, tee.fabric.stitch, tee.fabric.label]) { m.envMap = env; m.envMapIntensity = this.place === 'demons' ? 1.25 : this.place === 'angels' ? .72 : 1; } }

  /** A shirt appears when its artwork has arrived; without it the hanger stays empty. */
  private dress(tee: Tee, id: string) { tee.mesh.visible = false; tee.dress(id, false).then(() => { tee.mesh.visible = true; }, () => undefined); }

  /** Fill the seven bays. */
  stock(ids: (string | null)[]) {
    const key = ids.join(); if (!this.kit || key === this.bayIds) return; this.bayIds = key;
    this.bays.forEach(b => b?.tee.dispose()); this.empty?.removeFromParent(); this.empty = null;
    const kind = this.place === 'demons' ? 'demons' : 'angels', look = this.hanger(kind);
    this.bays = Array.from({ length: BAYS }, (_, i) => {
      const id = ids[i]; const at: V3 = [bayX(i), RAIL.y, RAIL.z];
      if (!id) { if (i < ids.length || kind === 'demons') { const h = buildHanger(look); h.position.set(at[0], at[1] - RAIL_ABOVE_SHOULDER, at[2]); this.scene.add(h); this.empty = h; } return null; }
      const hung = new Hung(this.kit!, id, i, look, at); this.light(hung.tee, 'wardrobe'); this.dress(hung.tee, id); this.scene.add(hung.tee.root); return hung;
    });
    this.tint(look);
  }
  private tint(look: HangerLook) { for (const m of [look.wood, look.metal] as THREE.MeshStandardMaterial[]) { m.envMap = this.envs.room!; m.envMapIntensity = 1; } }

  /** Hang the whole collection on the long rail in the hall. */
  hang(ids: string[]) {
    const key = ids.join(); if (!this.kit || key === this.railIds) return; this.railIds = key;
    this.rail.forEach(h => h.tee.dispose()); this.scene.getObjectByName('long-rail')?.removeFromParent();
    this.railUp = 0; if (!ids.length) { this.rail = []; this.raised = 1; return; }
    this.rail = ids.map((id, i) => {
      const kind = id.startsWith('demons') ? 'demons' as const : 'angels' as const, look = this.hanger(kind), hung = new Hung(this.kit!, id, i, look, [longRailX(i, ids.length), LONG_RAIL.y, LONG_RAIL.z]); this.tint(look);
      this.light(hung.tee, 'rail'); this.dress(hung.tee, id); this.scene.add(hung.tee.root); return hung;
    });
    const group = new THREE.Group(), half = (ids.length * LONG_RAIL.pitch) / 2 + .35, split = longRailX(ids.filter(id => !id.startsWith('demons')).length, ids.length) - LONG_RAIL.pitch / 2; group.name = 'long-rail';
    const tube = (x0: number, x1: number, m: THREE.Material) => { if (x1 - x0 < .01) return; const t = new THREE.Mesh(new THREE.CylinderGeometry(.0115, .0115, x1 - x0, 20), m); t.rotation.z = Math.PI / 2; t.position.set((x0 + x1) / 2, LONG_RAIL.y, LONG_RAIL.z); t.castShadow = true; group.add(t); };
    const both = ids.some(id => id.startsWith('demons')) && ids.some(id => id.startsWith('angels')), gold = this.hanger('angels').metal, steel = this.hanger('demons').metal, one = ids[0].startsWith('demons') ? steel : gold;
    if (both) { tube(-half, split, gold); tube(split, half, steel); } else tube(-half, half, one);
    for (let x = -half + .12; x <= half; x += (half * 2 - .24) / Math.max(2, Math.round(half))) { const m = both ? (x < split ? gold : steel) : one, rod = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, 6, 10), m); rod.position.set(x, LONG_RAIL.y + 3, LONG_RAIL.z); group.add(rod); }
    this.scene.add(group);
  }

  /** Put a piece on the invisible body in the fitting alcove. Resolves when it is on. */
  async wear(id: string): Promise<boolean> {
    if (!this.kit) return false;
    if (this.fittingId === id) return true; this.fittingId = id; this.dressed = false;
    const first = !this.fitting;
    if (!this.fitting) { this.fitting = new Tee(this.kit, { pose: 'worn' }); this.fitting.root.position.set(FITTING[0], FITTING[1] + .36, FITTING[2]); this.fitting.root.rotation.y = -Math.PI / 2; this.fitting.mesh.visible = false; this.light(this.fitting, 'fitting'); this.scene.add(this.fitting.root); }
    const tee = this.fitting; await tee.dress(id, false); if (this.fittingId !== id) return false;
    tee.mesh.visible = true; this.dressed = true; if (!first) tee.settle(.8);
    // Closer up it gets its stitches and finer artwork; it can do without them.
    void tee.setClose().then(() => { if (this.fittingId === id) { this.light(tee, 'fitting'); return tee.dress(id, true); } }).catch(() => undefined);
    return true;
  }

  /** The long rail waits out of sight under the ceiling and is let down when the visitor comes to it. */
  private raised = 1; private railUp = 0;
  /** Low enough to read what hangs on it. */
  get railDown() { return this.raised < .3; }
  private letDown(dt: number, calm: boolean) {
    if (!this.rail.length) return; const want = this.wantStation === 'rail' ? 0 : 1;
    // On its way down it starts just above what the visitor can see.
    if (!want && this.raised > .46) this.raised = .46;
    if (this.raised !== want) this.raised = calm ? want : THREE.MathUtils.clamp(this.raised + Math.sign(want - this.raised) * dt / (want ? .8 : 1.6), 0, 1);
    const k = this.raised, up = (k * k * (3 - 2 * k)) * 3.9, group = this.scene.getObjectByName('long-rail'), shown = k < .995; if (group) { group.visible = shown; group.position.y = up; }
    for (const h of this.rail) { h.tee.root.visible = shown && Math.abs(h.home.x - this.wantX) < 4.4; if (up !== this.railUp) { h.home.y += up - this.railUp; h.goal.copy(h.home); h.tee.root.position.copy(h.home); } }
    this.railUp = up;
  }

  focus(station: Station, x: number) { this.wantStation = station; this.wantX = x; }

  update(dt: number, time: number, opts: { near: Station; calm: boolean; scale: number; lit?: boolean }) {
    const { calm } = opts; if (opts.lit) { this.station = this.wantStation; this.lamp = 1; this.lampX = this.wantX; }
    if (this.station !== this.wantStation) { this.lamp = Math.max(0, this.lamp - dt / .3); if (this.lamp === 0 || this.station === null) { this.station = this.wantStation; this.lampX = this.wantX; } } else this.lamp = Math.min(1, this.lamp + dt / .8);
    this.lampX += (this.wantX - this.lampX) * (1 - Math.exp(-dt * 4));
    const lamps = this.station ? LAMPS[this.place][this.station] ?? LAMPS[this.place].sculpture! : null;
    if (lamps) {
      const level = this.lamp * this.lamp * (3 - 2 * this.lamp), slides = this.station === 'wardrobe' || this.station === 'rail';
      for (const [light, lamp] of [[this.key, lamps.key], [this.rim, lamps.rim]] as const) {
        light.color.setHex(lamp.color); light.intensity = lamp.power * level * Math.PI; light.angle = lamp.angle; light.penumbra = lamp.soft; const dx = slides ? this.lampX : 0;
        light.position.set(lamp.from[0] + dx, lamp.from[1], lamp.from[2]); light.target.position.set(lamp.to[0] + dx, lamp.to[1], lamp.to[2]); light.target.updateMatrixWorld();
      }
      if (this.station === 'rail') this.rim.color.lerpColors(gold, crimson, THREE.MathUtils.smoothstep(this.lampX, -.6, .6));
    }
    this.letDown(dt, calm); this.sculpture?.update(dt, time, calm); this.air?.update(dt, time, opts.scale);
    const air = calm ? 0 : 1;
    if (opts.near === 'wardrobe') this.bays.forEach(h => { if (h) { h.move(dt, calm); h.tee.update(dt, air); } });
    if (opts.near === 'rail') this.rail.forEach(h => { if (Math.abs(h.home.x - this.wantX) < 3.2) { h.move(dt, calm); h.tee.update(dt, air); } });
    if (opts.near === 'fitting' && this.fitting) this.fitting.update(dt, air * .8);
    if (this.empty && !calm) this.empty.rotation.x = Math.sin(time * 1.3) * .035;
  }

  dispose() { this.bays.forEach(b => b?.tee.dispose()); this.rail.forEach(b => b.tee.dispose()); this.fitting?.dispose(); this.sculpture?.dispose(); this.air?.dispose(); this.room?.dispose(); Object.values(this.doors).forEach(d => d.dispose()); Object.values(this.envs).forEach(e => e?.dispose()); this.key.dispose(); this.rim.dispose(); }
}
const gold = new THREE.Color(0xfff2d8), crimson = new THREE.Color(0xff3a48);
