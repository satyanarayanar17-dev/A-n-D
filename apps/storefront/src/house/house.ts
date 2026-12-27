import * as THREE from 'three';
import { house, type Wish } from './bridge';
import { Floor, type Hung, type Station } from './floor';
import { Mirror } from './mirror';
import { Porter } from './pictures';
import { smoothShadows } from './room';
import { bayX, EMBLEM, HALL_PORTAL, longRailX, LONG_RAIL, PLINTH, RAIL, ROOM_PORTAL, viewsOf, type Frame, type Place, type V3 } from './plan';
import { Finish, GRADES, type Grade } from './post';
import { THRESHOLD, type Doorway } from './passage';
import { blend, ease, fill, frame, mix, Rig } from './rig';

/** A stretch of the page during which one view holds; between two stretches the visitor walks. */
export type Stop = { view: string; from: number; to: number; dim?: number; soft?: number; /** What the words of a narrow page leave free, in shares of the screen's height. */ gap?: [number, number] };
export type Tier = 'high' | 'middle' | 'low';
/** `pixels`: how many the room may be drawn with, whatever the size and sharpness of the screen. */
const TIERS: Record<Tier, { pixels: number; samples: number; lightmap: 2048 | 4096; shadow: number; mirror: number; particles: number }> = {
  high: { pixels: 4.1e6, samples: 4, lightmap: 4096, shadow: 2048, mirror: .5, particles: 420 },
  middle: { pixels: 2.4e6, samples: 4, lightmap: 2048, shadow: 1536, mirror: .38, particles: 260 },
  low: { pixels: 1.32e6, samples: 2, lightmap: 2048, shadow: 1024, mirror: 0, particles: 120 },
};
const VEIL: Record<Place, THREE.Color> = { hall: new THREE.Color(.035, .028, .024), angels: new THREE.Color(1.05, .97, .84), demons: new THREE.Color(.10, .005, .009) };
const RIM: Record<Place, THREE.Color> = { hall: new THREE.Color(2, 1.4, .8), angels: new THREE.Color(3.2, 2.2, 1.1), demons: new THREE.Color(4.2, .5, .22) };

/** Seconds for one boutique to turn into the other. */
const WIPE = 1.95, sweep = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);
type Passage = { kind: 'walk' | 'through' | 'veil' | 'wipe'; to: Place; time: number; switched: boolean; from?: Frame; door?: Doorway; waited?: number };
/** How far the background falls out of focus where one thing deserves all the attention. */
const FOCUS: Record<Station, number> = { fitting: .22, rail: .5, wardrobe: 0, sculpture: 0 };
/** Where one shirt matters most the house lights go down: the baked light first, the lamp on the walls further still. */
type Mood = { light: number; lamp: number; tint: THREE.Color };
const mood = (light = 1, lamp = 1, r = 1, g = 1, b = 1): Mood => ({ light, lamp, tint: new THREE.Color(r, g, b) }), PLAIN = mood();
const DIMMED: Record<Place, Partial<Record<Station, Mood>>> = { hall: { rail: mood(.30) }, angels: { fitting: mood(.72, .5) }, demons: { fitting: mood(.40, .22, 1.2, .62, .54), wardrobe: mood(.92, .5, 1.08, .76, .68) } };
const moodOf = (place: Place, station: Station) => DIMMED[place][station] ?? PLAIN;

/** Runs the house: where the visitor stands, what is lit, what moves, and how one place becomes another. */
export class House {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly floors = new Map<Place, Floor>();
  private readonly rig = new Rig();
  private readonly finish: Finish;
  private readonly mirror: Mirror | null;
  private readonly porter: Porter;
  private readonly tier: (typeof TIERS)[Tier];
  private place: Place | null = null; private passage: Passage | null = null;
  private stops: Stop[] = []; private scroll = 0;
  private readonly pointer = { x: 0, y: 0, inside: false, down: false, moved: 0, dx: 0, dy: 0 };
  private readonly ray = new THREE.Raycaster();
  private width = 1; private height = 1; private scale = 1; private time = 0; private last = 0; private raf = 0; private running = false;
  private veil = 1; private readonly veilColour = VEIL.hall.clone(); private readonly veilAt = new THREE.Vector2(.5, .55);
  private dim = 1; private soft = 0; private slow = 0; private frames = 0; private easy = 0; private limit = 1; private raised = false; private fixed = false; private given: { ms: number; scale: number } | null = null; private mirrorOn = 1; private lightLevel = 1; private lampLevel = 1;
  private readonly anchors = new Map<string, HTMLElement>(); private touched: Hung['tee'] | null = null; private hover: string | null = null;
  private spin = 0; private spinHeld = false; private spinBase = 0; private lastProduct = ''; private entered = false;
  /** Frames still to be drawn behind the page before the house is shown for the first time, and how long it has waited for what this page is about. */
  private unseen = 0; private waited = 0;
  /** The page shows a photograph of this very moment until the house is ready, so for an instant nothing moves while one becomes the other. */
  private held = 0;
  private atPortal = false; private blur = 0; private station: Station = 'sculpture'; private inHand: number | null = null; private arrivedAt = -9; private frame = 0; private readonly ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  private readonly wake: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, tier: Tier, private calm: boolean) {
    this.tier = TIERS[tier]; smoothShadows(tier === 'low' ? 8 : 20);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.autoClear = true; this.renderer.setClearColor(0x000000, 1); this.renderer.shadowMap.enabled = this.tier.shadow > 0; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.info.autoReset = false;
    // Asking for the compiler's messages makes the page wait for the compiler.
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'; this.porter = new Porter(this.renderer);
    this.finish = new Finish(this.tier.samples); this.mirror = this.tier.mirror ? new Mirror() : null;
    this.wake.push(house.on('turn', value => { this.spinBase += value; }), house.on('drag', value => { this.spinHeld = true; this.spin += value; }), house.on('drop', () => { this.spinHeld = false; }), house.on('face', () => { const whole = Math.PI * 2; this.spinBase = Math.round((this.spin + this.spinBase) / whole) * whole; this.spin = 0; }), house.on('stir', value => { this.floor?.sculpture?.stir(value || .8); }));
  }

  get floor() { return this.place ? this.floors.get(this.place) ?? null : null; }
  private get(place: Place) { let f = this.floors.get(place); if (!f) { f = new Floor(place, this.renderer, this.tier, this.porter); this.floors.set(place, f); } return f; }

  resize(width: number, height: number, dpr: number) {
    width = this.width = Math.max(64, width); height = this.height = Math.max(64, height); const ratio = Math.min(dpr, 2, Math.sqrt(this.tier.pixels / (width * height))) * this.scale;
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(width, height, false); const w = Math.round(width * ratio), h = Math.round(height * ratio);
    this.finish.resize(w, h, ratio < 1.4); this.mirror?.resize(w, h, this.tier.mirror); this.rig.camera.aspect = width / height;
  }
  setStops(stops: Stop[]) { this.stops = stops; }
  setScroll(y: number) { this.scroll = y; }
  setCalm(calm: boolean) { this.calm = calm; }
  setAnchors(list: Map<string, HTMLElement>) { this.anchors.clear(); list.forEach((el, key) => this.anchors.set(key, el)); }
  point(x: number, y: number, inside: boolean) { const nx = x / this.width * 2 - 1, ny = 1 - y / this.height * 2; this.pointer.dx += nx - this.pointer.x; this.pointer.dy += ny - this.pointer.y; this.pointer.x = nx; this.pointer.y = ny; this.pointer.inside = inside; this.pointer.moved = this.time; }

  start() { if (this.running) return; this.running = true; this.last = performance.now(); const loop = (now: number) => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.step(now); }; this.raf = requestAnimationFrame(loop); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  /** Where the page's scroll position puts the visitor. */
  private wanted(aspect: number): { goal: Frame; view: string; weight: number; next: string; dim: number; soft: number } {
    const place = this.passage && !this.passage.switched && this.passage.kind !== 'wipe' ? this.place! : house.wish.place, views = viewsOf(place), stops = this.stops.length ? this.stops : [{ view: house.wish.quiet ? 'quiet' : place === 'hall' ? 'hall' : 'arrival', from: 0, to: 0 }];
    let i = stops.findIndex(s => this.scroll <= s.to); if (i < 0) i = stops.length - 1;
    const here = stops[i], before = stops[i - 1], begins = house.wish.quiet ? views.quiet : place === 'hall' ? views.hall : views.arrival, pick = (name: string) => this.adapt(name, frame(views[name] ?? begins, aspect), aspect), look = (s: Stop) => ({ dim: s.dim ?? views[s.view]?.dim ?? 1, soft: s.soft ?? views[s.view]?.soft ?? 0 });
    if (before && this.scroll < here.from) {
      const t = ease(THREE.MathUtils.clamp((this.scroll - before.to) / Math.max(1, here.from - before.to), 0, 1)), a = look(before), b = look(here);
      return { goal: blend(pick(before.view), pick(here.view), t), view: t < .5 ? before.view : here.view, next: t < .5 ? here.view : before.view, weight: Math.abs(t - .5) * 2, dim: mix(a.dim, b.dim, t), soft: mix(a.soft, b.soft, t) };
    }
    return { goal: pick(here.view), view: here.view, next: here.view, weight: 1, ...look(here) };
  }

  /** Views that slide along a rail, or step in when a shirt is in hand. */
  private adapt(name: string, f: Frame, aspect: number): Frame {
    const { wardrobe, rail, product } = house.wish, gap = aspect < .82 ? this.stops.find(s => s.view === name)?.gap : undefined;
    if (name === 'wardrobe' && wardrobe) {
      // Under a wide window's heading and over its bar, the arches stand whole at any height. A phone held sideways has no room for that: it stays close to the shirts.
      if (aspect >= .82 && this.height > 520 && !wardrobe.open) { f.look[2] = -9; fill(f, 2.71, .70, [THREE.MathUtils.clamp(152 / this.height, .15, .26), THREE.MathUtils.clamp(1 - 150 / this.height, .74, .80)], aspect); }
      const x = bayX(wardrobe.open ? wardrobe.active : wardrobe.at), wide = Math.tan(THREE.MathUtils.degToRad(f.fov / 2)) * (f.at[2] - f.look[2]) * aspect, room = Math.max(0, 4.5 - wide), cx = THREE.MathUtils.clamp(x, -room, room);
      if (wardrobe.open) { const n = aspect < .82; f.at = [x + (n ? 0 : .12), 1.52, -6.22]; f.look = [x, 1.60, -9.0]; f.fov = n ? 40 : 35; f.shift = n ? 0 : -.15; f.lift = n ? .15 : 0; frameSpan(f, n ? .80 : 1.1, 1.75, aspect); return gap ? fill({ ...f, look: [x, 1.6, -7.98] }, 1.99, 1.18, gap, aspect) : f; }
      f.at = [mix(cx, x, .25), f.at[1], f.at[2]]; f.look = [cx, f.look[1], f.look[2]];
    }
    if (name === 'rail' && rail) { const n = rail.ids.length, x = this.railX(n); f.at = [x, f.at[1], f.at[2]]; f.look = [x, f.look[1], f.look[2]]; if (gap) fill(f, LONG_RAIL.y + .05, LONG_RAIL.y - .98, gap, aspect); }
    if (product?.view && name === 'product') { const v = viewsOf('angels')[product.view]; if (v) { frame(v, aspect, f); if (gap && product.view === 'product-print') fill(f, 1.72, 1.14, gap, aspect); return f; } }
    if (gap && name === 'product') fill(f, 1.815, 1.07, gap, aspect);
    return f;
  }
  /** Position along the long rail: the stop itself scrolls, from the first piece to the last. */
  private railX(count: number) {
    const stop = this.stops.find(s => s.view === 'rail'), active = house.wish.rail?.active; if (active !== null && active !== undefined) return longRailX(active, count);
    if (!stop || stop.to <= stop.from) return longRailX(0, count);
    const t = THREE.MathUtils.clamp((this.scroll - stop.from) / (stop.to - stop.from), 0, 1), lead = this.width / this.height < .82 ? 0 : Math.min(.9, (count - 1) / 2 * LONG_RAIL.pitch); return mix(longRailX(0, count) + lead * .4, longRailX(count - 1, count) - lead * .4, t);
  }

  private begin(to: Place) {
    const from = this.place, target = this.get(to);
    if (from === null) { this.place = to; this.veil = 1; this.veilColour.copy(VEIL[to]); void target.load().catch(this.failed); return; }
    // From the hall every way in is a doorway; between the boutiques the passage is used when the visitor stands before it, on the way from one shirt to its other side.
    const door = to === 'hall' ? undefined : from === 'hall' || this.atPortal && house.wish.product && target.dressed ? this.get(from).doors[to] : undefined;
    if (door && target.ready && !this.calm && !house.wish.quiet) { this.passage = { kind: 'through', to, time: 0, switched: false, from: this.rig.now, door }; house.tell({ moving: true }); return; }
    const kind: Passage['kind'] = this.calm || house.wish.quiet && from === 'hall' ? 'veil' : from === 'hall' ? 'walk' : to === 'hall' ? 'veil' : target.ready ? 'wipe' : 'veil';
    this.passage = { kind, to, time: 0, switched: false }; void target.load().catch(this.failed); house.tell({ moving: true });
  }
  private failed = (error: unknown) => { console.warn('The room could not be opened.', error); house.tell({ mode: 'still' }); };

  private arrive(to: Place) {
    this.place = to; const aspect = this.width / this.height, views = viewsOf(to), first = this.stops[0]?.view;
    // Walking in starts at the door; anything else starts a step back from where it ends.
    // On a product page the page's own picture of the shirt is waiting exactly where the shirt will be, so there the visitor already stands still.
    if (this.passage?.kind === 'walk' || !this.entered) { const goal = this.wanted(aspect).goal, away = to === 'hall' ? views.far : views.door; if (!first || first === 'arrival' || first === 'hall') this.rig.jump(frame(away, aspect)); else if (first === 'product' && !this.entered) this.rig.jump(goal); else this.rig.jump({ ...goal, at: [goal.at[0] - (goal.look[0] - goal.at[0]) * .16, goal.at[1] + .05, goal.at[2] - (goal.look[2] - goal.at[2]) * .16] }); }
    else if (this.passage?.kind === 'veil') { const goal = this.wanted(aspect).goal; this.rig.jump({ ...goal, at: [goal.at[0] - (goal.look[0] - goal.at[0]) * .12, goal.at[1], goal.at[2] - (goal.look[2] - goal.at[2]) * .12] }); }
    this.entered = true; const s = this.floor?.sculpture; if (s && this.passage?.kind !== 'wipe') s.open(0, true);
  }

  /** A room that comes into view is already lit for what will be looked at in it. `settled` hands that light over to the running stage. */
  private prelit(floor: Floor, station: Station, settled = false) {
    const lit = moodOf(floor.place, station), u = floor.room?.uniforms; if (u) { u.lightLevel.value = lit.light; u.lampLevel.value = lit.lamp; u.lightTint.value.copy(lit.tint); }
    if (settled) { this.lightLevel = lit.light; this.lampLevel = lit.lamp; }
  }

  /** Behind a page that is being read the room barely moves, so it is drawn less often. */
  private resting() { return house.wish.quiet && !this.passage && this.veil === 0 && this.rig.still && this.time - this.pointer.moved > .4 ? this.soft > .5 ? 62 : 20 : 0; }

  private step(now: number) {
    if (now - this.last < this.resting()) return;
    const real = Math.min(.25, (now - this.last) / 1000), dt = this.unseen || this.held > 0 || frozen() ? 1e-4 : Math.min(real, 1 / 20), near = (rate: number) => this.unseen ? 1 : 1 - Math.exp(-dt * rate); if (!this.unseen && this.held > 0) this.held -= real; this.last = now; this.time += dt; const { wish } = house, { time } = this, aspect = this.width / this.height;
    if (this.place === null) this.begin(wish.place); else if (wish.place !== this.place && (!this.passage || this.passage.to !== wish.place)) this.begin(wish.place);
    const floor = this.floor; if (!floor) return;
    const p = this.passage;
    if (p) {
      p.time += dt; const target = this.get(p.to);
      if (p.kind === 'through') {
        // One unbroken walk: across the hall, past the wing, through the doorway and into the room.
        const door = p.door!, o = door.opening, k = Math.min(1, p.time / (door.turns ? 1.75 : 2.05)), s = mix(k * k * (3 - 2 * k), k, .42), side = 1 - (1 - k) ** 2.4, turn = ease(Math.min(1, k * 1.25)), f = p.from!;
        const end: V3 = door.turns ? [o.x + .14, 1.5, o.z] : [o.x, 1.6, o.z + .22], far: V3 = door.turns ? [o.x - 3.2, 1.42, o.z] : [o.x, 1.78, o.z - 8.62], [sx, sz] = door.turns ? [s, side] : [side, s];
        this.rig.lead({ at: [mix(f.at[0], end[0], sx), mix(f.at[1], end[1], k), mix(f.at[2], end[2], sz)], look: [mix(f.look[0], far[0], turn), mix(f.look[1], far[1], turn), mix(f.look[2], far[2], turn)], fov: mix(f.fov, door.turns ? 32 : 38, turn), span: 1, shift: mix(f.shift, 0, turn), lift: mix(f.lift, 0, turn) }, dt);
        door.hot = 0; if (k >= 1) { this.rig.carry(at => door.carry(at), door.turns); this.place = p.to; this.passage = null; this.arrivedAt = time; this.entered = true; this.prelit(target, door.turns ? 'fitting' : 'sculpture', true); house.tell({ moving: false, place: p.to }); }
      } else if (p.kind === 'wipe') {
        if (!p.switched) { p.switched = true; target.sculpture?.open(.25, true); }
        if (wish.product && !target.dressed && (p.waited = (p.waited ?? 0) + real) < 1.6) p.time = 0;
        const over = p.time > WIPE + .05; this.prelit(target, this.station, over);
        if (over) { this.place = p.to; this.passage = null; target.sculpture?.open(1); house.tell({ moving: false, place: p.to }); }
      } else {
        const rise = p.kind === 'walk' ? 1.05 : .42, goal = !p.switched; this.veilColour.lerp(VEIL[p.to], 1 - Math.exp(-dt * 7));
        if (goal) {
          this.veil = Math.min(1, Math.max(this.veil, ease(THREE.MathUtils.clamp((p.time - (p.kind === 'walk' ? .30 : 0)) / (rise - (p.kind === 'walk' ? .30 : 0)), 0, 1))));
          if (p.time >= rise && target.ready) { p.switched = true; this.arrive(p.to); p.time = 0; }
        } else { this.veil = 1 - ease(THREE.MathUtils.clamp((p.time - .08) / 1.0, 0, 1)); if (p.time > 1.1) { this.veil = 0; this.passage = null; house.tell({ moving: false }); } }
      }
    } else if (floor.ready) {
      if (!this.entered) { this.arrive(this.place!); this.unseen = 3; this.held = .36; this.veil = 0; }
      this.veil = Math.max(0, this.veil - dt / 1.15);
    }
    const seen = this.floor!; if (!seen.ready) { this.present(time, 1, null); return; }
    if (!this.unseen) house.tell({ place: this.place, ready: true, mode: 'live' });

    // Stock what this page shows.
    const both = this.passage?.kind === 'wipe' ? [seen, this.get(this.passage.to)] : [seen];
    const subject = both[both.length - 1]; if (subject.place === wish.place) { if (wish.wardrobe) subject.stock(wish.wardrobe.ids); if (wish.product && this.lastProduct !== `${subject.place}/${wish.product.id}`) { this.lastProduct = `${subject.place}/${wish.product.id}`; this.spinBase = 0; this.spin = 0; void subject.wear(wish.product.id); } if (subject.place === 'hall') subject.hang(wish.rail?.ids ?? []); }
    if (!wish.product) this.lastProduct = '';

    // The visitor.
    const want = this.wanted(aspect), station: Station = want.view.startsWith('product') ? 'fitting' : want.view === 'wardrobe' ? 'wardrobe' : want.view === 'rail' ? 'rail' : 'sculpture';
    let goal = want.goal; const through = p?.kind === 'through' && this.passage;
    if (p?.kind === 'walk' && !p.switched) goal = this.adapt('', frame(viewsOf('hall')[p.to === 'angels' ? 'to-angels' : 'to-demons'], aspect), aspect);
    if (!through) this.rig.goal = goal; this.rig.pace = p?.kind === 'walk' && !p.switched ? .62 : p?.switched || this.veil > .02 || time - this.arrivedAt < 2.2 ? 1.05 : wish.wardrobe?.open && station === 'wardrobe' ? .55 : .62;
    const drift = viewsOf(this.place!)[want.view]?.drift ?? 1; this.rig.camera.near = this.place !== 'hall' && this.rig.camera.position.z > THRESHOLD - .3 ? Math.max(.05, this.rig.camera.position.z - THRESHOLD + .35) : .05; this.rig.update(dt, time, this.pointer, drift, this.calm);
    this.dim += (want.dim * (wish.quiet ? .92 : 1) - this.dim) * near(4); this.soft += (want.soft - this.soft) * near(4);

    this.station = station; this.atPortal = !!through && !!through.door?.turns || want.view === 'portal' || want.next === 'portal';
    // Shirts in hand.
    const open = wish.wardrobe?.open && station === 'wardrobe' && want.weight > .3;
    if (wish.wardrobe) seen.bays.forEach((h, i) => { if (!h) return; const mine = open && i === wish.wardrobe!.active; if (mine) h.goal.set(h.home.x, h.home.y - .045, -7.98); else { h.goal.copy(h.home); if (!open && this.hover === `bay:${i}`) h.goal.z += .13; } h.tee.turnTarget = mine ? (wish.wardrobe!.back ? Math.PI : 0) + this.pointer.x * .22 : (i % 2 ? 1 : -1) * .05; if (mine && !h.tee.close) void h.tee.setClose(); });
    this.inHand = open ? wish.wardrobe!.active : null; const wantBlur = through ? 0 : (open ? .55 : FOCUS[station]) * (want.weight > .4 ? 1 : 0); this.blur += (wantBlur - this.blur) * near(3.4); if (this.blur < .004) this.blur = 0;
    const lit = moodOf(this.place!, station), level = open ? .55 : lit.light, lamp = open ? .8 * lit.lamp : lit.lamp, share = station === 'sculpture' ? 1 : want.weight, toward = near(3.2); this.lightLevel += (mix(1, level, share) - this.lightLevel) * toward; this.lampLevel += (mix(1, lamp, share) - this.lampLevel) * toward; if (seen.room) { seen.room.uniforms.lightLevel.value = this.lightLevel; seen.room.uniforms.lampLevel.value = this.lampLevel; seen.room.uniforms.lightTint.value.lerp(tone.copy(PLAIN.tint).lerp(lit.tint, share), toward); }
    if (seen.fitting && wish.product) { const back = wish.product.back || want.view === 'product-back'; seen.fitting.turnTarget = (back ? Math.PI : 0) + this.spinBase + this.spin + (this.spinHeld || this.calm ? 0 : this.pointer.x * .16); if (!this.spinHeld && Math.abs(this.spin) > .001 && !this.pointer.down) this.spin *= 1; }
    this.touch(seen, station, want.weight);

    // Light and life.
    const x = station === 'wardrobe' ? bayX((open ? wish.wardrobe?.active : wish.wardrobe?.at) ?? 3) * (open ? 1 : .7) : station === 'rail' ? this.railX(wish.rail?.ids.length ?? 1) : 0, sculptureOpen = this.passage && !this.passage.switched && this.passage.kind !== 'wipe' ? .4 : wish.quiet ? mix(1, .8, this.soft) : 1;
    if (this.veil < .8) seen.sculpture?.open(sculptureOpen);
    for (const f of both) { f.focus(station, x); f.update(dt, time, { near: station, calm: this.calm, scale: this.height * this.renderer.getPixelRatio() / Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov / 2)) * .5, onlyLook: false, lit: this.unseen > 0 && station === 'fitting' }); }
    for (const side of ['angels', 'demons'] as const) {
      const door = seen.doors[side]; if (!door) continue; const other = this.floors.get(side), u = door.material.uniforms; door.shown = Math.min(1, Math.max(0, door.shown + (other?.ready ? dt / 1.6 : -1))); door.hot += ((this.hover === `door:${side}` || this.hover === 'portal' ? 1 : 0) - door.hot) * (1 - Math.exp(-dt * 6)); u.shown.value = ease(door.shown); u.hot.value = door.hot; u.time.value = this.calm ? 0 : time;
      const across: Station = seen.place === 'hall' ? 'sculpture' : 'fitting'; if (across === 'fitting') { if (!this.atPortal || this.passage && !through) continue; if (other?.ready && !through) void other.wear(wish.product?.other ?? (side === 'angels' ? 'angels-divine' : 'demons-tempt')); }
      if (other?.ready) { other.focus(across, 0); other.sculpture?.open(.82 + door.hot * .18); other.update(dt, time, { near: across, calm: this.calm, scale: this.height * this.renderer.getPixelRatio() * 1.2, onlyLook: false }); }
    }
    this.present(time, aspect, this.passage?.kind === 'wipe' ? this.passage : null);
    this.placeAnchors(want.view, want.weight);
    // The house is opened once it has been drawn a few times with the garments this page is about in their places.
    if (this.unseen) { this.waited += real; const set = wish.product ? seen.dressed : wish.rail?.ids.length ? seen.rail.length > 0 && seen.rail.slice(0, 5).every(h => h.tee.mesh.visible) : true; if (set || this.waited > 2.5) this.unseen--; if (!this.unseen) this.porter.open = true; return; }
    this.watch(real);
  }

  private touch(floor: Floor, station: Station, weight: number) {
    const { pointer } = this; let hit: Hung['tee'] | null = null;
    if (pointer.inside && weight > .6 && this.veil < .2) {
      this.ray.setFromCamera(aim2.set(pointer.x, pointer.y), this.rig.camera);
      const open = house.wish.wardrobe?.open ? floor.bays[house.wish.wardrobe.active]?.tee : null;
      const list = station === 'fitting' ? [floor.fitting] : station === 'wardrobe' ? (open ? [open] : floor.bays.map(b => b?.tee ?? null)) : station === 'rail' ? floor.rail.map(h => h.tee) : [];
      for (const tee of list) { if (!tee || hit) continue; tee.root.getWorldPosition(v); const x = Math.hypot(v.x - this.ray.ray.origin.x, 0); void x; if (tee.touch(this.ray.ray, station === 'fitting' ? 1 : 1.25) !== null) hit = tee; }
      if (station === 'sculpture' && floor.sculpture) {
        const at = floor.place === 'hall' ? EMBLEM : PLINTH, plane = plane0.setComponents(0, 0, 1, -at[2]), speed = Math.hypot(pointer.dx, pointer.dy);
        if (speed > .004 && this.ray.ray.intersectPlane(plane, v) && Math.abs(v.x) < 2.3 && v.y > .5 && v.y < 4.4) floor.sculpture.stir(THREE.MathUtils.clamp(pointer.dx * 1.6 + Math.sign(pointer.dx || 1) * Math.abs(pointer.dy) * .5, -.35, .35), v);
      }
    }
    if (this.touched && this.touched !== hit) this.touched.release(); this.touched = hit; pointer.dx = pointer.dy = 0;
  }

  private present(time: number, aspect: number, wipe: Passage | null) {
    this.frame++; const { renderer, finish, rig } = this, floor = this.floor!, target = wipe ? this.get(wipe.to) : null; renderer.info.reset();
    const grade: Grade = GRADES[(target && wipe!.time > .8 ? target : floor).place]; (Object.keys(grade) as (keyof Grade)[]).forEach(k => { finish.grade[k] += (grade[k] - finish.grade[k]) * (this.unseen || this.veil > .95 ? 1 : .09); });
    const draw = (f: Floor, to: THREE.WebGLRenderTarget) => {
      if (!f.ready || !f.room) { renderer.setRenderTarget(to); renderer.clear(); return; }
      const doors = Object.values(f.doors), px = Math.round(this.width * renderer.getPixelRatio()), py = Math.round(this.height * renderer.getPixelRatio());
      if (doors.length && this.soft < .6 && (f.place === 'hall' || this.atPortal)) { const auto = renderer.shadowMap.autoUpdate; (Object.entries(f.doors) as ['angels' | 'demons', (typeof doors)[number]][]).forEach(([side, door], i) => { const other = this.floors.get(side); door.material.uniforms.size.value.set(px, py); if (other?.ready && other.room) { renderer.shadowMap.autoUpdate = (this.frame + i) % 4 === 0; other.room.uniforms.mirrorOn.value = 0; other.room.uniforms.mirrorMap.value ??= this.mirror?.target.texture ?? null; this.prelit(other, f.place === 'hall' ? 'sculpture' : 'fitting'); door.draw(renderer, other.scene, rig.camera, px, py, this.passage ? 1 : this.blur > .3 ? .34 : this.tier.mirror ? .8 : .6, this.blur > .3 ? 3 : 1); } }); renderer.shadowMap.autoUpdate = auto; }
      const u = f.room.uniforms, see = this.mirror && this.mirrorOn && this.soft < .75 && f.room.floors.length > 0;
      if (see) { const hide = [...f.room.floors, ...(f.air ? [f.air.root] : [])]; u.mirrorOn.value = 0; doors.forEach(d => { d.material.uniforms.flat_.value = 1; }); this.mirror!.render(renderer, f.scene, rig.camera, hide); doors.forEach(d => { d.material.uniforms.flat_.value = 0; }); u.mirrorMap.value = this.mirror!.target.texture; u.mirrorMatrix.value.copy(this.mirror!.matrix); u.mirrorOn.value = 1; } else { u.mirrorOn.value = 0; u.mirrorMap.value ??= this.mirror?.target.texture ?? null; }
      const sharp = this.blur > .01 && !wipe && f === floor ? f.subjects(this.station, this.inHand) : [];
      if (!sharp.length) { renderer.setRenderTarget(to); renderer.clear(); renderer.render(f.scene, rig.camera); return; }
      // First the room, with the subject only throwing its shadow; then the subject alone over the softened room.
      const own: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []; sharp.forEach(o => o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) { own.push([m, m.material]); m.material = this.ghost; } }));
      renderer.setRenderTarget(to); renderer.clear(); renderer.render(f.scene, rig.camera); own.forEach(([m, material]) => { m.material = material; });
      const layer = finish.defocus(renderer, this.blur), others = f.scene.children.filter(o => o.visible && !sharp.includes(o) && !(o as THREE.Light).isLight && o.children.length + Number((o as THREE.Mesh).isMesh ?? 0) > 0), auto = renderer.shadowMap.autoUpdate;
      others.forEach(o => { o.visible = false; }); renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; const wall = f.scene.background; f.scene.background = null; renderer.setRenderTarget(layer); renderer.render(f.scene, rig.camera);
      f.scene.background = wall; renderer.autoClear = true; renderer.shadowMap.autoUpdate = auto; others.forEach(o => { o.visible = true; });
    };
    if (this.veil < .999 || wipe || this.unseen) draw(floor, finish.first); if (target) draw(target, finish.other);
    let door: THREE.Vector2 | undefined; if (wipe) { v.set(...ROOM_PORTAL).project(rig.camera); door = aim2.set(THREE.MathUtils.clamp(v.x * .5 + .5, -.15, 1.15), THREE.MathUtils.clamp(v.y * .5 + .5, .1, .9)).clone(); if (v.z > 1) door.set(-.1, .5); }
    if (this.passage?.kind === 'walk' && !this.passage.switched) { v.set(...HALL_PORTAL[this.passage.to === 'demons' ? 'demons' : 'angels']).project(rig.camera); this.veilAt.set(v.x * .5 + .5, v.y * .5 + .5); } else this.veilAt.lerp(aim2.set(.5, .56), .06);
    finish.present(renderer, time, { wipe: wipe ? mix(sweep(wipe.time / WIPE), THREE.MathUtils.clamp(wipe.time / WIPE, 0, 1), .45) : null, door, rim: wipe ? RIM[wipe.to] : undefined, soften: this.soft, dim: this.dim, veil: this.veil, veilColour: this.veilColour, veilAt: this.veilAt });
    void aspect;
  }

  /** Real links and buttons sit exactly over the things they stand for. */
  private placeAnchors(view: string, weight: number) {
    const { camera } = this.rig, narrow = this.width / this.height < .82;
    this.anchors.forEach((el, key) => {
      const [kind, value] = key.split(':'), i = Number(value); let at: V3 | null = null, w = .8, h = .9, on = false;
      if (kind === 'door') { at = HALL_PORTAL[value as 'angels' | 'demons']; w = 2.3; h = 4.0; on = view === 'hall' || view === 'far'; }
      if (kind === 'bay') { const hung = this.floor?.bays[i], p = hung?.tee.root.position; at = p ? [p.x, p.y - .36, p.z] : [bayX(i), 1.62, RAIL.z]; w = 1.02; h = 1.5; on = view === 'wardrobe'; }
      if (kind === 'rail') { at = [longRailX(i, house.wish.rail?.ids.length ?? 1), LONG_RAIL.y - .46, LONG_RAIL.z]; w = .86; h = 1.06; on = view === 'rail' && !!this.floor?.railDown; }
      if (kind === 'portal') { at = ROOM_PORTAL; w = 0; h = 3.0; on = view === 'portal'; }
      if (!at) return;
      const c = v.set(...at).project(camera), ahead = c.z < 1, x = (c.x * .5 + .5) * this.width, y = (.5 - c.y * .5) * this.height;
      let hw: number, hh: number;
      if (kind === 'portal') { const a = v2.set(at[0], at[1], at[2] - .85).project(camera).x, b = v2.set(at[0], at[1], at[2] + .85).project(camera).x; hw = Math.abs(a - b) * .25 * this.width; } else hw = Math.abs(v2.set(at[0] + w / 2, at[1], at[2]).project(camera).x * .5 + .5 - x / this.width) * this.width;
      hh = Math.abs(.5 - v2.set(at[0], at[1] + h / 2, at[2]).project(camera).y * .5 - y / this.height) * this.height;
      const shown = on && ahead && weight > .55 && this.veil < .35 && !this.passage; hw = Math.min(hw, this.width); hh = Math.min(hh, this.height * 1.2);
      el.style.setProperty('--x', `${(x - hw).toFixed(1)}px`); el.style.setProperty('--y', `${(y - hh).toFixed(1)}px`); el.style.setProperty('--w', `${(hw * 2).toFixed(1)}px`); el.style.setProperty('--h', `${(hh * 2).toFixed(1)}px`);
      const flag = shown ? 'yes' : 'no'; if (el.dataset.near !== flag) el.dataset.near = flag; void narrow;
    });
  }
  setHover(key: string | null) { this.hover = key; }

  /**
   * Keep the picture smooth: fewer pixels first, then no reflection in the floor. Pixels come back when there is time for
   * them again, and at once when giving them up made no difference (a browser saving power draws 30 frames whatever we do).
   */
  private watch(real: number) {
    if (this.veil > .1 || this.passage || document.hidden || this.resting()) { this.slow = this.frames = 0; return; }
    // One long frame is something arriving, not a slow machine.
    this.slow += Math.min(real, .05); if (++this.frames < 90) return;
    const ms = this.slow / this.frames * 1000, draw = (scale: number) => { this.scale = scale; this.resize(this.width, this.height, window.devicePixelRatio); }; this.slow = this.frames = 0;
    if (ms <= 24) { this.given = null; if (ms < 18 && this.scale < this.limit && ++this.easy >= 3) { this.easy = 0; this.raised = true; draw(Math.min(this.limit, this.scale / .87)); } return; }
    this.easy = 0;
    if (this.given && ms > this.given.ms * .93) { draw(this.given.scale); this.given = null; this.fixed = true; this.mirrorOn = 0; }
    else if (!this.fixed && this.scale > .6) { this.given = { ms, scale: this.scale }; const next = Math.max(.6, this.scale * (ms > 34 ? .75 : .87)); if (this.raised) this.limit = next; draw(next); }
    else this.mirrorOn = 0;
  }

  /** Fetch the rooms the visitor is likely to enter next, once this one is up. */
  async prepare(places: Place[]) { await Promise.allSettled(places.map(place => this.get(place).load())); }
  get stats() { return { place: this.place, scale: this.scale, ratio: this.renderer.getPixelRatio(), mirror: this.mirrorOn, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, veil: this.veil, view: this.wanted(this.width / this.height).view }; }
  dispose() { this.stop(); this.wake.forEach(f => f()); this.floors.forEach(f => f.dispose()); this.finish.dispose(); this.mirror?.dispose(); this.porter.dispose(); this.renderer.dispose(); }
}
/** tools/house/pictures.mjs photographs the first moment of every view. */
const frozen = () => process.env.NODE_ENV !== 'production' && !!(window as unknown as { houseHeld?: boolean }).houseHeld;
const tone = new THREE.Color(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), aim2 = new THREE.Vector2(), plane0 = new THREE.Plane();

function frameSpan(f: Frame, span: number, distance: number, aspect: number): Frame {
  const half = Math.tan(THREE.MathUtils.degToRad(f.fov) / 2), need = span / 2 / distance / aspect; if (need > half) f.fov = Math.min(62, THREE.MathUtils.radToDeg(Math.atan(need)) * 2); f.span = span; return f;
}
/** How much of the first room has arrived, 0 to 1. */
export function watchLoading(report: (part: number) => void) { const m = THREE.DefaultLoadingManager, before = m.onProgress; m.onProgress = (_url, loaded, total) => report(loaded / Math.max(total, 24)); return () => { m.onProgress = before; }; }
export type { Wish };
