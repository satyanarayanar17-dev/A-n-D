import * as THREE from 'three';
import { keyOnly } from './room';

/**
 * Washed heavy cotton jersey with a screen print, shaded in one pass:
 * dye, enzyme-wash fading at every seam, knit loops, rib, twin-needle hems, ink that fills the
 * knit, soft fibre sheen and baked occlusion in the folds. Sizes are in metres of flat pattern.
 */
export type FabricTextures = { height: THREE.Texture; mask: THREE.Texture; knit: THREE.Texture; stitch: THREE.Texture; wash: THREE.Texture };
export type Rect = [number, number, number, number];
export type Print = { map: THREE.Texture | null; rect: Rect };

const ATLAS_W = 1.02, LAYER_H = .77, Y_LOW = -.745;

const followCage = /* glsl */`
attribute vec3 bindIndex;
attribute vec3 bindWeight;
uniform highp sampler2D cage;
vec4 cageTurn[3];
vec3 cageShift[3];
vec3 cageBlend;
vec4 cageCrease;
vec3 turnBy(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void readCage() {
  ivec3 id = ivec3(bindIndex + .5);
  cageShift[0] = texelFetch(cage, ivec2(id.x, 0), 0).xyz; cageShift[1] = texelFetch(cage, ivec2(id.y, 0), 0).xyz; cageShift[2] = texelFetch(cage, ivec2(id.z, 0), 0).xyz;
  cageTurn[0] = texelFetch(cage, ivec2(id.x, 1), 0); cageTurn[1] = texelFetch(cage, ivec2(id.y, 1), 0); cageTurn[2] = texelFetch(cage, ivec2(id.z, 1), 0);
  vec3 w = clamp(bindWeight, 0., 1.); w = w * w * (3. - 2. * w); cageBlend = w / max(w.x + w.y + w.z, 1e-4);
  cageCrease = cageBlend.x * texelFetch(cage, ivec2(id.x, 2), 0) + cageBlend.y * texelFetch(cage, ivec2(id.y, 2), 0) + cageBlend.z * texelFetch(cage, ivec2(id.z, 2), 0);
}
vec3 cagePoint(vec3 p) { return cageBlend.x * (turnBy(cageTurn[0], p) + cageShift[0]) + cageBlend.y * (turnBy(cageTurn[1], p) + cageShift[1]) + cageBlend.z * (turnBy(cageTurn[2], p) + cageShift[2]); }
vec3 cageNormal(vec3 n) { return cageBlend.x * turnBy(cageTurn[0], n) + cageBlend.y * turnBy(cageTurn[1], n) + cageBlend.z * turnBy(cageTurn[2], n); }
`;

function deform(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: Record<string, THREE.IUniform>, shadow = false) {
  shader.uniforms.cage = uniforms.cage;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${followCage}`)
    .replace('#include <beginnormal_vertex>', shadow ? '#include <beginnormal_vertex>' : 'readCage();\nvec3 objectNormal = normalize(cageNormal(normal));')
    .replace('#include <begin_vertex>', `${shadow ? 'readCage();' : ''}\nvec3 transformed = cagePoint(position);`);
}

const pattern = /* glsl */`
varying vec2 vAtlas;
// At a pixel the cloth only half covers, plain varyings point outside the pattern piece; these stay on it.
centroid varying vec2 vAtlasIn;
centroid varying vec3 vSurface;
uniform sampler2D fabricHeight;
uniform sampler2D fabricMask;
uniform sampler2D knitMap;
uniform sampler2D washMap;
uniform float washDepth;
uniform sampler2D printFront;
uniform sampler2D printBack;
uniform vec4 frontRect;
uniform vec4 backRect;
uniform vec3 dye;
uniform float printAmount;
uniform float knitAmount;
uniform float glow;
uniform float creaseDepth;
float inkCover = 0.;
float washFade = 0.;
float cavity = 0.;
float insideCloth = 0.;
vec2 cloth = vec2(0.);
vec2 knitUv = vec2(0.);
float knitShare = 1.;
vec3 fadedDye(vec3 c, float wash) {
  // Enzyme wash: the body is only slightly cloudy, while every raised edge loses most of its dye.
  float edge = smoothstep(.17, .62, wash);
  c *= 1. + (min(wash, .30) - .15) * 1.7;
  float l = dot(c, vec3(.2126, .7152, .0722));
  vec3 bare = pow(max(c, vec3(1e-4)), vec3(.62)) * mix(.92, 1.10, smoothstep(.05, .5, l));
  return mix(c, bare, edge * .72);
}
vec4 readPrint(sampler2D map, vec4 rect, vec2 p) {
  vec2 q = (p - rect.xy) / (rect.zw - rect.xy);
  vec4 ink = texture2D(map, q);
  vec2 edge = step(vec2(0.), q) * step(q, vec2(1.));
  ink.a *= edge.x * edge.y;
  return ink;
}
`;

const albedo = /* glsl */`
{
  bool back = vAtlasIn.y < .5;
  cloth = vec2((vAtlasIn.x - .5) * ${ATLAS_W.toFixed(3)}, (vAtlasIn.y * 2. - (back ? 0. : 1.)) * ${LAYER_H.toFixed(3)} + ${Y_LOW.toFixed(3)});
  insideCloth = max(gl_FrontFacing ? 0. : 1., step(.5, vSurface.z));
  // The inside of the body is only ever seen through the neck, the sleeves and the hem; anywhere else a swinging layer has brushed through the one before it.
  if (insideCloth > .5 && vSurface.z < .5 && cloth.y < -.16 && cloth.y > -.655 && abs(cloth.x) < .262) discard;
  vec3 mask = texture2D(fabricMask, vAtlasIn).rgb;
  washFade = mask.r; cavity = mask.g; knitShare = 1. - .72 * mask.b * step(-.14, cloth.y) * step(abs(cloth.x), .13);
  // The grain of a sleeve runs down the sleeve, not down the body.
  float t = clamp((cloth.y + .318) / .264, 0., 1.);
  float sleeve = step(mix(.300, .292, t) - .06 * t * (1. - t), abs(cloth.x)) * step(cloth.y, -.02);
  float a = sleeve * sign(cloth.x) * .977; float ca = cos(a), sa = sin(a);
  knitUv = (mat2(ca, -sa, sa, ca) * cloth) / .024;
  vec4 knit = texture2D(knitMap, knitUv);
  // The mottled dye of the approved shirts themselves (tools/house/garment/wash.py), in steps of its own spread; read a second time, larger, so the tile is never seen.
  vec2 at = knitUv * (.024 / .215);
  float mottle = (texture2D(washMap, at, -.9).r - .5) * 7.4 + (texture2D(washMap, at.yx * .27 + .31).r - .5) * 2.;
  vec3 c = fadedDye(dye, washFade * (1. + 1.45 * washDepth * mottle)) * exp(mottle * washDepth * (1. - .5 * insideCloth));
  c *= mix(1., .70 + .60 * knit.g, .85 * knitShare * knitAmount) * (1. - .42 * cavity);
  vec4 ink = back ? readPrint(printBack, backRect, cloth) : readPrint(printFront, frontRect, cloth);
  inkCover = ink.a * printAmount * (1. - insideCloth);
  // Ink sits on the yarn: the tops of the loops hold most of it.
  inkCover *= 1. - .16 * (1. - knit.r) * (1. - ink.a * .4);
  vec3 printed = ink.rgb * (.90 + .16 * knit.g);
  diffuseColor.rgb = mix(c, printed, inkCover);
}
`;

const relief = /* glsl */`
{
  vec2 e = vec2(1. / 2048., 1. / 3072.);
  float hx = texture2D(fabricHeight, vAtlasIn + vec2(e.x, 0.)).r - texture2D(fabricHeight, vAtlasIn - vec2(e.x, 0.)).r;
  float hy = texture2D(fabricHeight, vAtlasIn + vec2(0., e.y)).r - texture2D(fabricHeight, vAtlasIn - vec2(0., e.y)).r;
  vec2 slope = vec2(hx, hy) * .0038 / vec2(2. * e.x * ${ATLAS_W.toFixed(3)}, 2. * e.y * ${(LAYER_H * 2).toFixed(3)});
  if (knitAmount > 0.) {
    vec2 px = max(abs(dFdx(knitUv)), abs(dFdy(knitUv)));
    float near = 1. - smoothstep(.02, .10, max(px.x, px.y));
    if (near > 0.) {
      float k = 1. / 700.;
      float k0 = texture2D(knitMap, knitUv).r, kx = texture2D(knitMap, knitUv + vec2(k, 0.)).r, ky = texture2D(knitMap, knitUv + vec2(0., k)).r;
      vec2 s = vec2(kx - k0, ky - k0) * .00017 / (k * .024);
      float t = clamp((cloth.y + .318) / .264, 0., 1.);
      float sleeve = step(mix(.300, .292, t) - .06 * t * (1. - t), abs(cloth.x)) * step(cloth.y, -.02), a = sleeve * sign(cloth.x) * .977;
      slope += (mat2(cos(a), sin(a), -sin(a), cos(a)) * s) * near * knitAmount * knitShare * mix(1., .42, inkCover);
    }
  }
  if (dot(vCrease, vec4(1.)) > .003) {
    float t = clamp((cloth.y + .318) / .264, 0., 1.), sleeve = step(mix(.300, .292, t) - .06 * t * (1. - t), abs(cloth.x)) * step(cloth.y, -.02), a = sleeve * sign(cloth.x) * .977;
    slope += (mat2(cos(a), sin(a), -sin(a), cos(a)) * creases(knitUv * .024)) * creaseDepth * knitShare;
  }
  slope *= insideCloth > .5 && vSurface.z < .5 ? -.7 : 1.;
  vec2 m = vec2(vAtlas.x * ${ATLAS_W.toFixed(3)}, vAtlas.y * ${(LAYER_H * 2).toFixed(3)});
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 mx = dFdx(m), my = dFdy(m);
  vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
  vec3 grad = sign(det) * (dot(slope, mx) * r1 + dot(slope, my) * r2);
  normal = normalize(abs(det) * normal - grad);
}
`;

const occlusion = /* glsl */`
{
  float open = insideCloth > .5 && vSurface.z < .5 ? vSurface.y : vSurface.x;
  float fold = pow(clamp(open, 0., 1.), 1.25) * (1. - .5 * cavity) * (1. - min(.4, creaseShade * creaseDepth * .55));
  reflectedLight.indirectDiffuse *= fold; reflectedLight.indirectSpecular *= fold;
  float held = mix(1., smoothstep(0., .75, open), .55) * (1. - .35 * cavity);
  reflectedLight.directDiffuse *= held; reflectedLight.directSpecular *= held * mix(.5, .7, inkCover);
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= fold; sheenSpecularDirect *= held * mix(1., .30, inkCover);
  #endif
  // A little light always travels through a single layer of jersey.
  reflectedLight.indirectDiffuse += diffuseColor.rgb * glow * open;
}
`;

const inward = (chunk: string) => chunk.replace('varying vec3 vNormal;', 'centroid varying vec3 vNormal;');

/** Stitches and labels are drawn from one side only, whichever way their strip happens to run. */
const oneSided = THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0');

export type Fabric = {
  cloth: THREE.MeshPhysicalMaterial; stitch: THREE.MeshStandardMaterial; label: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial;
  uniforms: Record<string, THREE.IUniform>;
  setPrint: (dye: THREE.Color, front: Print, back: Print) => void;
  dispose: () => void;
};

let blank: THREE.DataTexture | null = null;
function emptyPrint() {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 0]), 1, 1); blank.needsUpdate = true; }
  return blank;
}

/** Folds finer than the cage. Each family runs across one of the four directions in which the cloth can be pushed together. */
const creasing = /* glsl */`
varying vec4 vCrease;
float creaseShade = 0.;
vec2 creases(vec2 p) {
  const float d = .70710678; vec2 a = vec2(dot(p, vec2(d, d)), dot(p, vec2(-d, d)));
  vec4 run = vec4(p.y, a.y, p.x, a.x), at = vec4(p.x, a.x, p.y, a.y) * vec4(118., 131., 109., 126.) + vec4(1.25, 1.1, 1.35, 1.2) * sin(run * vec4(9., 8., 10., 8.5) + vec4(0., 1., .6, 2.4)) + .5 * sin(run * 27. + 1.7);
  // Flat faces that meet in a ridge and a valley, as folded cloth does; every other fold is a shallow one.
  vec4 face = cos(at), rise = face / sqrt(.22 + face * face) * (.78 + .34 * sin(at * .5 + run * 6.)) * vCrease; creaseShade = dot(vCrease, smoothstep(.1, 1., -sin(at)));
  return vec2(rise.x + d * (rise.y - rise.w), rise.z + d * (rise.y + rise.w));
}
`;

export function createFabric(textures: FabricTextures, cage: THREE.Texture, labelMap: THREE.Texture | null): Fabric {
  const uniforms: Record<string, THREE.IUniform> = {
    cage: { value: cage }, fabricHeight: { value: textures.height }, fabricMask: { value: textures.mask }, knitMap: { value: textures.knit }, washMap: { value: textures.wash }, washDepth: { value: .12 },
    printFront: { value: emptyPrint() }, printBack: { value: emptyPrint() }, frontRect: { value: new THREE.Vector4(0, 0, 1, 1) }, backRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    dye: { value: new THREE.Color(.5, .5, .5) }, printAmount: { value: 1 }, knitAmount: { value: 1 }, glow: { value: 0 }, creaseDepth: { value: 3.2 },
  };
  const cloth = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: .93, metalness: 0, specularIntensity: .2, sheen: 1, sheenRoughness: .52 });
  cloth.diffuseRoughness = .9;
  cloth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    deform(shader, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 atlas;\nattribute vec3 surface;\nvarying vec4 vCrease;\nvarying vec2 vAtlas;\ncentroid varying vec2 vAtlasIn;\ncentroid varying vec3 vSurface;')
      .replace('#include <normal_pars_vertex>', inward(THREE.ShaderChunk.normal_pars_vertex))
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlas = vAtlasIn = atlas; vSurface = surface;')
      .replace('vec3 transformed = cagePoint(position);', 'vec3 transformed = cagePoint(position);\nvCrease = cageCrease;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${pattern}\n${creasing}`)
      .replace('#include <normal_pars_fragment>', inward(THREE.ShaderChunk.normal_pars_fragment))
      .replace('#include <map_fragment>', albedo)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .60, inkCover);')
      .replace('#include <normal_fragment_maps>', relief)
      .replace('#include <aomap_fragment>', occlusion)
      // Cotton never glares: a hair-thin edge caught by the rim lamp must not turn into a white dot.
      .replace('#include <opaque_fragment>', 'outgoingLight /= max(1., max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / 1.5);\n#include <opaque_fragment>');
  };
  cloth.customProgramCacheKey = () => 'ad-fabric';

  const stitch = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .7, metalness: 0, normalMap: textures.stitch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  stitch.normalScale.set(.7, .7);
  stitch.onBeforeCompile = shader => {
    deform(shader, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade;\nvarying float vShade;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvShade = shade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShade;')
      .replace('#include <normal_fragment_begin>', oneSided).replace('#include <lights_fragment_begin>', keyOnly)
      .replace('#include <map_fragment>', 'diffuseColor.a = texture2D(normalMap, vNormalMapUv).a; if (diffuseColor.a < .02) discard;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vShade; reflectedLight.directDiffuse *= mix(1., vShade, .5);');
  };
  stitch.customProgramCacheKey = () => 'ad-stitch';

  const label = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .78, metalness: 0, map: labelMap });
  label.onBeforeCompile = shader => {
    deform(shader, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade;\nvarying float vShade;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvShade = shade;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;').replace('#include <normal_fragment_begin>', oneSided)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= .35 * vShade; reflectedLight.indirectDiffuse *= .35 + vShade; reflectedLight.directDiffuse *= .4 + vShade;');
  };
  label.customProgramCacheKey = () => 'ad-label';

  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = shader => deform(shader, uniforms, true);
  depth.customProgramCacheKey = () => 'ad-fabric-depth';

  return {
    cloth, stitch, label, depth, uniforms,
    setPrint(dye, front, back) {
      (uniforms.dye.value as THREE.Color).copy(dye);
      uniforms.printFront.value = front.map ?? emptyPrint(); uniforms.printBack.value = back.map ?? emptyPrint();
      (uniforms.frontRect.value as THREE.Vector4).set(...front.rect); (uniforms.backRect.value as THREE.Vector4).set(...back.rect);
      const l = dye.r * .2126 + dye.g * .7152 + dye.b * .0722;
      cloth.sheenColor.copy(dye).lerp(new THREE.Color(1, .97, .93), .42).multiplyScalar(THREE.MathUtils.lerp(.2, .1, THREE.MathUtils.smoothstep(l, .02, .5)));
      // Measured on the approved pictures: the darker the dye, the more the wash shows.
      uniforms.washDepth.value = THREE.MathUtils.lerp(.15, .016, THREE.MathUtils.smoothstep(Math.pow(l, 1 / 2.2), .1, .85));
      // The thread took the same dye as the cloth and gave a little more of it back.
      stitch.color.copy(dye).lerp(new THREE.Color(l > .3 ? .93 : .5, l > .3 ? .89 : .5, l > .3 ? .82 : .5), l > .3 ? .22 : .13);
    },
    dispose() { cloth.dispose(); stitch.dispose(); label.dispose(); depth.dispose(); },
  };
}
