import * as THREE from 'three';

/**
 * From rendered light to the picture on screen: a natural glow around bright things, a filmic curve,
 * a little grain, and the moment where one room gives way to the other.
 */
const vertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const down = /* glsl */`
varying vec2 vUv; uniform sampler2D map; uniform vec2 px; uniform float first;
vec3 tame(vec3 c) { return min(c, vec3(24.)); }
float heavy(vec3 c) { return first > .5 ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
void main() {
  vec3 a = tame(texture2D(map, vUv + px * vec2(-1., -1.)).rgb), b = tame(texture2D(map, vUv + px * vec2(1., -1.)).rgb), c = tame(texture2D(map, vUv + px * vec2(-1., 1.)).rgb), d = tame(texture2D(map, vUv + px * vec2(1., 1.)).rgb), e = tame(texture2D(map, vUv).rgb);
  vec3 l = tame(texture2D(map, vUv + px * vec2(-2., 0.)).rgb), r = tame(texture2D(map, vUv + px * vec2(2., 0.)).rgb), t = tame(texture2D(map, vUv + px * vec2(0., 2.)).rgb), u = tame(texture2D(map, vUv + px * vec2(0., -2.)).rgb);
  float wa = heavy(a), wb = heavy(b), wc = heavy(c), wd = heavy(d), we = heavy(e), wl = heavy(l) * .5, wr = heavy(r) * .5, wt = heavy(t) * .5, wu = heavy(u) * .5;
  gl_FragColor = vec4((a * wa + b * wb + c * wc + d * wd + e * we + l * wl + r * wr + t * wt + u * wu) / (wa + wb + wc + wd + we + wl + wr + wt + wu), 1.);
}`;
const up = /* glsl */`
varying vec2 vUv; uniform sampler2D map; uniform sampler2D base; uniform vec2 px; uniform float keep;
void main() {
  vec3 s = texture2D(map, vUv).rgb * 4.;
  s += (texture2D(map, vUv + px * vec2(-1., 0.)).rgb + texture2D(map, vUv + px * vec2(1., 0.)).rgb + texture2D(map, vUv + px * vec2(0., 1.)).rgb + texture2D(map, vUv + px * vec2(0., -1.)).rgb) * 2.;
  s += texture2D(map, vUv + px * vec2(-1., -1.)).rgb + texture2D(map, vUv + px * vec2(1., -1.)).rgb + texture2D(map, vUv + px * vec2(-1., 1.)).rgb + texture2D(map, vUv + px * vec2(1., 1.)).rgb;
  gl_FragColor = vec4(mix(texture2D(base, vUv).rgb, s / 16., keep), 1.);
}`;

const join = /* glsl */`
varying vec2 vUv; uniform sampler2D from; uniform sampler2D to; uniform float wipe; uniform vec2 door; uniform float aspect; uniform float time; uniform vec3 rim;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
void main() {
  vec2 p = (vUv - door) * vec2(aspect, 1.);
  float n = noise(p * 2.3 + time * .25) * .55 + noise(p * 5.7 - time * .35) * .28 + noise(p * 13. + time * .4) * .12;
  float reach = max(length(vec2(max(door.x, 1. - door.x) * aspect, .5)), .5) + .55, edge = wipe * (reach + .62) - .55, d = length(p * vec2(1., .8)) + n * .42 - .2;
  float open = 1. - smoothstep(edge - .015, edge + .03, d), burn = exp(-abs(d - edge) * 26.) * smoothstep(0., .06, wipe) * smoothstep(1., .9, wipe);
  vec2 pull = normalize(p + 1e-4) * exp(-abs(d - edge) * 9.) * .018 * vec2(1. / aspect, 1.);
  vec3 a = texture2D(from, vUv - pull).rgb, b = texture2D(to, vUv + pull).rgb;
  gl_FragColor = vec4(mix(a, b, open) + rim * burn * 2.4 + rim * exp(-abs(d - edge) * 7.) * .16 * step(.001, wipe) * step(wipe, .999), 1.);
}`;

const last = /* glsl */`
varying vec2 vUv; uniform sampler2D map; uniform sampler2D glowMap; uniform sampler2D softMap; uniform vec2 softPx;
uniform float glow; uniform float soften; uniform float dim; uniform float exposure; uniform float veil; uniform vec3 veilColour; uniform float vignette; uniform float time; uniform float aspect; uniform float warmth; uniform float contrast; uniform float saturation; uniform vec2 veilAt; uniform float curve; uniform float grain; uniform vec2 px; uniform float crisp;
vec3 neutral(vec3 c) {
  float start = .8 - .04, x = min(c.r, min(c.g, c.b)), offset = x < .08 ? x - 6.25 * x * x : .04; c -= offset;
  float peak = max(c.r, max(c.g, c.b)); if (peak < start) return c;
  float d = 1. - start, to = 1. - d * d / (peak + d - start); c *= to / peak; float g = 1. - 1. / (.15 * (peak - to) + 1.);
  return mix(c, vec3(to), g);
}
vec3 agx(vec3 c) {
  const mat3 a = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956), b = mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187);
  const mat3 inset = mat3(.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859);
  const mat3 outset = mat3(1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405);
  c = inset * (a * c); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.);
  vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
  c = pow(max(vec3(0.), outset * c), vec3(2.2)); return clamp(b * c, 0., 1.);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = texture2D(map, vUv).rgb;
  if (crisp > 0.) {
    // Smoothed edges also soften threads and lettering: a lens-like touch of acutance gives them back, held in so that no edge gets a halo.
    const vec3 eye = vec3(.2126, .7152, .0722); float l = dot(c, eye), around = dot(texture2D(map, vUv + px * vec2(1., 0.)).rgb + texture2D(map, vUv - px * vec2(1., 0.)).rgb + texture2D(map, vUv + px * vec2(0., 1.)).rgb + texture2D(map, vUv - px * vec2(0., 1.)).rgb, eye) * .25;
    c *= 1. + clamp((l - around) / max(l, 1e-4) * crisp, -.16, .16);
  }
  if (soften > .001) {
    vec3 s = texture2D(softMap, vUv).rgb * .28; s += (texture2D(softMap, vUv + softPx * vec2(.9, .4)).rgb + texture2D(softMap, vUv + softPx * vec2(-.9, -.4)).rgb + texture2D(softMap, vUv + softPx * vec2(-.4, .9)).rgb + texture2D(softMap, vUv + softPx * vec2(.4, -.9)).rgb) * .18;
    c = mix(c, s, soften);
  }
  c = mix(c, texture2D(glowMap, vUv).rgb, glow);
  vec2 q = (vUv - .5) * vec2(mix(1., aspect, .45), 1.); c *= 1. - vignette * smoothstep(.18, 1.05, dot(q, q) * 2.);
  c *= dim * exposure * vec3(1. + warmth * .05, 1., 1. - warmth * .06);
  float lamp = exp(-dot((vUv - veilAt) * vec2(aspect, 1.), (vUv - veilAt) * vec2(aspect, 1.)) * 1.6);
  c = mix(c, veilColour * (.72 + .5 * lamp), veil);
  vec3 o = mix(neutral(c), agx(c * 1.18), curve);
  float l = dot(o, vec3(.2126, .7152, .0722)); o = mix(vec3(l), o, saturation);
  o = clamp(o, 0., 1.); o = mix(o * 12.92, 1.055 * pow(o, vec3(1. / 2.4)) - .055, step(.0031308, o));
  o = mix(o, o * o * (3. - 2. * o), contrast);
  o += grain * (hash(gl_FragCoord.xy + fract(time) * 61.7) + hash(gl_FragCoord.xy + fract(time * 1.3) * 91.3 + 17.) - 1.) * (.9 + 2.2 * (1. - l)) / 255.;
  gl_FragColor = vec4(o, 1.);
}`;

const settle = /* glsl */`
varying vec2 vUv; uniform sampler2D sharp; uniform sampler2D hint; uniform sampler2D near_; uniform sampler2D wide; uniform vec2 px; uniform float amount;
void main() {
  vec3 a = texture2D(sharp, vUv).rgb, b = vec3(0.), h = vec3(0.); vec2 r = px * mix(1.2, 2.2, amount), q = px * mix(.5, 1.1, smoothstep(0., .5, amount));
  // A little out of focus: still a room you can read. Far out of focus: only its light.
  h += texture2D(hint, vUv + q * vec2(1., 0.)).rgb + texture2D(hint, vUv + q * vec2(-1., 0.)).rgb + texture2D(hint, vUv + q * vec2(.5, .87)).rgb + texture2D(hint, vUv + q * vec2(-.5, .87)).rgb + texture2D(hint, vUv + q * vec2(.5, -.87)).rgb + texture2D(hint, vUv + q * vec2(-.5, -.87)).rgb + texture2D(hint, vUv).rgb; h /= 7.;
  // A disc of samples, so small lights open into soft circles as they do behind a real lens.
  b += texture2D(near_, vUv + r * vec2(1., 0.)).rgb + texture2D(near_, vUv + r * vec2(-1., 0.)).rgb + texture2D(near_, vUv + r * vec2(.5, .87)).rgb + texture2D(near_, vUv + r * vec2(-.5, .87)).rgb + texture2D(near_, vUv + r * vec2(.5, -.87)).rgb + texture2D(near_, vUv + r * vec2(-.5, -.87)).rgb + texture2D(near_, vUv).rgb * 1.5;
  b /= 7.5; b = mix(b, texture2D(wide, vUv).rgb, smoothstep(.55, 1., amount) * .55);
  gl_FragColor = vec4(mix(mix(a, h, smoothstep(0., .18, amount)), b, smoothstep(.22, .6, amount)), 1.);
}`;

/** On screens with large pixels a last pass smooths what is still stair-stepped (after Lottes' FXAA), then lays the grain over it. */
const clean = /* glsl */`
varying vec2 vUv; uniform sampler2D map; uniform vec2 px; uniform float time;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
void main() {
  vec3 c = texture2D(map, vUv).rgb; float m = luma(c);
  float nw = luma(texture2D(map, vUv + vec2(-1., -1.) * px).rgb), ne = luma(texture2D(map, vUv + vec2(1., -1.) * px).rgb), sw = luma(texture2D(map, vUv + vec2(-1., 1.) * px).rgb), se = luma(texture2D(map, vUv + px).rgb);
  float low = min(m, min(min(nw, ne), min(sw, se))), high = max(m, max(max(nw, ne), max(sw, se)));
  if (high - low > max(.045, high * .13)) {
    vec2 way = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); way = clamp(way / (min(abs(way.x), abs(way.y)) + max((nw + ne + sw + se) * .03125, .0078)), -6., 6.) * px;
    vec3 a = .5 * (texture2D(map, vUv - way / 6.).rgb + texture2D(map, vUv + way / 6.).rgb), b = a * .5 + .25 * (texture2D(map, vUv - way * .5).rgb + texture2D(map, vUv + way * .5).rgb);
    float l = luma(b); c = l < low || l > high ? a : b;
  }
  c += (hash(gl_FragCoord.xy + fract(time) * 61.7) + hash(gl_FragCoord.xy + fract(time * 1.3) * 91.3 + 17.) - 1.) * (.9 + 2.2 * (1. - m)) / 255.;
  gl_FragColor = vec4(c, 1.);
}`;

export type Grade = { exposure: number; warmth: number; contrast: number; saturation: number; glow: number; vignette: number; curve: number };
export const GRADES: Record<'hall' | 'angels' | 'demons', Grade> = {
  hall: { exposure: 1.12, warmth: 0, contrast: .16, saturation: 1.04, glow: .075, vignette: .42, curve: .35 },
  angels: { exposure: 1.12, warmth: -1.1, contrast: .12, saturation: 1.02, glow: .075, vignette: .20, curve: .45 },
  demons: { exposure: 1.45, warmth: .05, contrast: .14, saturation: 1.08, glow: .10, vignette: .45, curve: .30 },
};

export class Finish {
  readonly first: THREE.WebGLRenderTarget;
  private second: THREE.WebGLRenderTarget | null = null;
  private joined: THREE.WebGLRenderTarget | null = null; private layered: THREE.WebGLRenderTarget | null = null; private useLayer = false;
  private readonly downs: THREE.WebGLRenderTarget[] = [];
  private readonly ups: THREE.WebGLRenderTarget[] = [];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh;
  private readonly down = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: down, depthTest: false, depthWrite: false, uniforms: { map: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } } });
  private readonly up = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: up, depthTest: false, depthWrite: false, uniforms: { map: { value: null }, base: { value: null }, px: { value: new THREE.Vector2() }, keep: { value: .6 } } });
  private readonly join = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: join, depthTest: false, depthWrite: false, uniforms: { from: { value: null }, to: { value: null }, wipe: { value: 0 }, door: { value: new THREE.Vector2(.2, .5) }, aspect: { value: 1 }, time: { value: 0 }, rim: { value: new THREE.Color(3, 1.4, .5) } } });
  private readonly settle = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: settle, depthTest: false, depthWrite: false, uniforms: { sharp: { value: null }, hint: { value: null }, near_: { value: null }, wide: { value: null }, px: { value: new THREE.Vector2() }, amount: { value: 0 } } });
  readonly last = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: last, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      map: { value: null }, glowMap: { value: null }, softMap: { value: null }, softPx: { value: new THREE.Vector2() }, glow: { value: .08 }, soften: { value: 0 }, dim: { value: 1 }, exposure: { value: 1 }, veil: { value: 0 }, veilColour: { value: new THREE.Color(1, 1, 1) },
      vignette: { value: .3 }, time: { value: 0 }, aspect: { value: 1 }, warmth: { value: 0 }, contrast: { value: .1 }, saturation: { value: 1 }, veilAt: { value: new THREE.Vector2(.5, .5) }, curve: { value: .35 }, grain: { value: 1 }, px: { value: new THREE.Vector2() }, crisp: { value: 0 },
    },
  });
  private readonly clean = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: clean, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { map: { value: null }, px: { value: new THREE.Vector2() }, time: { value: 0 } } });
  private plain: THREE.WebGLRenderTarget | null = null;
  readonly grade: Grade = { ...GRADES.hall };
  private width = 16; private height = 16;
  constructor(private readonly samples: number) {
    this.first = this.surface(16, 16, samples, true);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.last); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  private surface(w: number, h: number, samples: number, depth: boolean) { return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: depth, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); }

  /** `coarse`: the screen's pixels are large enough to see single steps along an edge. */
  resize(width: number, height: number, coarse: boolean) {
    this.width = width; this.height = height; if (coarse) { if (this.plain) this.plain.setSize(width, height); else this.plain = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, stencilBuffer: false }); } else { this.plain?.dispose(); this.plain = null; } this.first.setSize(width, height); this.second?.setSize(width, height); this.joined?.setSize(width, height); this.layered?.setSize(width, height);
    [...this.downs, ...this.ups].forEach(t => t.dispose()); this.downs.length = this.ups.length = 0;
    let w = width, h = height;
    for (let i = 0; i < 6 && Math.min(w, h) > 8; i++) { w = Math.max(4, w >> 1); h = Math.max(4, h >> 1); this.downs.push(this.surface(w, h, 0, false)); if (i < 5) this.ups.push(this.surface(w, h, 0, false)); }
  }
  get other() { this.second ??= this.surface(this.width, this.height, this.samples, true); this.joined ??= this.surface(this.width, this.height, 0, false); return this.second; }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) { this.quad.material = material; renderer.setRenderTarget(target); renderer.render(this.scene, this.camera); }

  private narrow(renderer: THREE.WebGLRenderer, source: THREE.Texture, levels: number, keep: number) {
    let map = source, w = this.width, h = this.height; const n = Math.min(levels, this.downs.length);
    for (let i = 0; i < n; i++) { const target = this.downs[i], u = this.down.uniforms; u.map.value = map; u.px.value.set(1 / w, 1 / h); u.first.value = i === 0 ? 1 : 0; this.pass(renderer, this.down, target); map = target.texture; w = target.width; h = target.height; }
    for (let i = Math.min(n - 2, this.ups.length - 1); i >= 0; i--) { const u = this.up.uniforms, wide = i === n - 2 ? this.downs[i + 1] : this.ups[i + 1]; u.map.value = wide.texture; u.base.value = this.downs[i].texture; u.px.value.set(1 / wide.width, 1 / wide.height); u.keep.value = keep; this.pass(renderer, this.up, this.ups[i]); }
  }

  /** Put what was drawn so far out of focus and hand back a fresh layer for what should stay sharp. */
  defocus(renderer: THREE.WebGLRenderer, amount: number): THREE.WebGLRenderTarget {
    this.layered ??= this.surface(this.width, this.height, this.samples, true); this.narrow(renderer, this.first.texture, 4, .8);
    const u = this.settle.uniforms; u.sharp.value = this.first.texture; u.hint.value = this.ups[0]?.texture ?? this.first.texture; u.near_.value = this.ups[1]?.texture ?? this.first.texture; u.wide.value = this.ups[2]?.texture ?? this.first.texture; u.px.value.set(1.6 / this.downs[1].width, 1.6 / this.downs[1].height); u.amount.value = amount;
    this.quad.material = this.settle; renderer.setRenderTarget(this.layered); renderer.clear(); renderer.render(this.scene, this.camera); this.useLayer = true; return this.layered;
  }

  /** `wipe` is null unless two rooms are on screen; then `door` says where the opening starts. */
  present(renderer: THREE.WebGLRenderer, time: number, options: { wipe: number | null; door?: THREE.Vector2; rim?: THREE.Color; soften: number; dim: number; veil: number; veilColour: THREE.Color; veilAt: THREE.Vector2 }) {
    const aspect = this.width / this.height; let source = this.useLayer ? this.layered!.texture : this.first.texture; this.useLayer = false;
    if (options.wipe !== null) {
      const u = this.join.uniforms; u.from.value = source; u.to.value = this.other.texture; u.wipe.value = options.wipe; u.aspect.value = aspect; u.time.value = time;
      if (options.door) u.door.value.copy(options.door); if (options.rim) u.rim.value.copy(options.rim);
      this.pass(renderer, this.join, this.joined); source = this.joined!.texture;
    }
    this.narrow(renderer, source, 6, .62);
    const u = this.last.uniforms, soft = this.downs[Math.min(3, this.downs.length - 1)];
    u.map.value = source; u.glowMap.value = this.ups[0]?.texture ?? source; u.softMap.value = this.ups[Math.min(2, this.ups.length - 1)]?.texture ?? soft.texture; u.softPx.value.set(1.6 / soft.width, 1.6 / soft.height);
    const g = this.grade; u.glow.value = g.glow; u.exposure.value = g.exposure; u.warmth.value = g.warmth; u.contrast.value = g.contrast; u.saturation.value = g.saturation; u.vignette.value = g.vignette; u.curve.value = g.curve;
    u.soften.value = options.soften; u.dim.value = options.dim; u.veil.value = options.veil; u.veilColour.value.copy(options.veilColour); u.veilAt.value.copy(options.veilAt); u.time.value = time; u.aspect.value = aspect;
    u.px.value.set(1 / this.width, 1 / this.height); u.crisp.value = options.soften > .3 || options.veil > .5 ? 0 : this.plain ? .5 : .8;
    u.grain.value = this.plain ? 0 : 1; this.pass(renderer, this.last, this.plain);
    if (this.plain) { const c = this.clean.uniforms; c.map.value = this.plain.texture; c.px.value.set(1 / this.width, 1 / this.height); c.time.value = time; this.pass(renderer, this.clean, null); }
  }
  dispose() { [this.first, this.second, this.joined, this.layered, this.plain, ...this.downs, ...this.ups].forEach(t => t?.dispose()); [this.down, this.up, this.join, this.settle, this.last, this.clean].forEach(m => m.dispose()); this.quad.geometry.dispose(); }
}
