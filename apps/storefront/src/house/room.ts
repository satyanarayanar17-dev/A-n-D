import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { again, picture as fetchPicture, sameAs } from './pictures';

type Surface = { tint: [number, number, number]; roughness: number; metalness: number; textures?: { color?: string; normal?: string; rough?: string }; metresPerRepeat?: number; opacity?: number; sheen?: number };
type Manifest = {
  glb?: string;
  lightmaps: Record<string, { files: Record<string, string>; range: number }>;
  meshes: Record<string, { material: string; lightmap?: string; range?: number }>;
  materials: Record<string, Surface>;
  emissive?: Record<string, { color: [number, number, number]; intensity: number }>;
};
export type RoomBox = { min: THREE.Vector3; max: THREE.Vector3 };

/** Shared by every surface of a room; changing a value here changes the whole room. */
export type RoomUniforms = {
  boxMin: THREE.IUniform<THREE.Vector3>; boxMax: THREE.IUniform<THREE.Vector3>; boxAt: THREE.IUniform<THREE.Vector3>;
  /** Share of the baked light, and of the moving key lamp, that reaches the architecture. */
  lightLevel: THREE.IUniform<number>; lampLevel: THREE.IUniform<number>; lightTint: THREE.IUniform<THREE.Color>;
  /** The hall is split down the middle: the colour of the light on its pale half (left) and on its dark half (right). */
  paleTint: THREE.IUniform<THREE.Color>; darkTint: THREE.IUniform<THREE.Color>;
  /** Baked light above this (1 = a white wall reads white) is compressed. */
  knee: THREE.IUniform<number>; mirrorMap: THREE.IUniform<THREE.Texture | null>; mirrorMatrix: THREE.IUniform<THREE.Matrix4>; mirrorOn: THREE.IUniform<number>;
};

const shared = new Map<string, Promise<THREE.Texture>>();
function picture(url: string): Promise<THREE.Texture> {
  let known = shared.get(url);
  if (!known) { known = fetchPicture(url); known.catch(() => shared.delete(url)); shared.set(url, known); }
  return known;
}

const reflectionInput = /* glsl */`
varying vec3 vRoom;
uniform vec3 boxMin;
uniform vec3 boxMax;
uniform vec3 boxAt;
uniform float lightLevel;
uniform float lampLevel;
uniform vec3 lightTint;
uniform vec3 paleTint;
uniform float knee;
uniform vec3 darkTint;
#ifdef PLANAR_MIRROR
uniform sampler2D mirrorMap;
uniform mat4 mirrorMatrix;
uniform float mirrorOn;
#endif
vec3 roomRadiance(vec3 viewDir, vec3 n, float rough) {
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    vec3 r = reflect(-viewDir, n);
    r = normalize(mix(r, n, pow4(rough)));
    r = transformDirectionByInverseViewMatrix(r, viewMatrix);
    // The room is a box: find where the reflected ray meets it, then look there from where the picture was taken.
    vec3 a = (boxMax - vRoom) / r, b = (boxMin - vRoom) / r, far = max(a, b);
    vec3 hit = vRoom + r * min(min(far.x, far.y), far.z) - boxAt;
    r = normalize(mix(hit, r * length(hit), rough * rough));
    return textureLod(envMap, envMapRotation * r, roughnessToMip(rough)).rgb * envMapIntensity;
  #else
    return vec3(0.);
  #endif
}
`;

/** Baked light replaces the diffuse part of the environment; reflections stay live. */
const bakedLight = /* glsl */`
vec3 halfTint = mix(paleTint, darkTint, step(0., vRoom.x));
#ifdef USE_LIGHTMAP
  vec3 baked = texture2D(lightMap, vLightMapUv).rgb * lightMapIntensity;
  // Right beside a lamp the light is whiter, and film rolls off before it burns out.
  float bright = dot(baked, vec3(.2126, .7152, .0722)) * RECIPROCAL_PI;
  baked *= mix(halfTint, vec3(1.), smoothstep(.7, 2.2, bright)) * (bright > knee ? (knee + (bright - knee) * .3) / bright : 1.) * lightLevel * lightTint;
  irradiance += baked;
  float lit = clamp(dot(baked, vec3(.2126, .7152, .0722)) * .55, 0., 1.);
  float reach = mix(sqrt(lit), 1., .25);
#else
  float reach = 1.;
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    iblIrradiance += getIBLIrradiance(geometryNormal) * lightLevel;
  #endif
#endif
vec3 seen = roomRadiance(geometryViewDir, geometryNormal, material.roughness) * lightLevel * lightTint;
#ifdef PLANAR_MIRROR
  vec4 mirrorAt = mirrorMatrix * vec4(vRoom, 1.);
  vec3 bend = inverseTransformDirection(geometryNormal, viewMatrix);
  vec2 mirrorUv = mirrorAt.xy / mirrorAt.w + bend.xz * .035;
  float haze = material.roughness;
  vec3 mirrored = textureLod(mirrorMap, mirrorUv, haze * 5.5).rgb * .5;
  float around = .0018 + haze * .011;
  mirrored += textureLod(mirrorMap, mirrorUv + vec2(around, around * .6), haze * 6.5).rgb * .125 + textureLod(mirrorMap, mirrorUv + vec2(-around, around * 1.4), haze * 6.5).rgb * .125;
  mirrored += textureLod(mirrorMap, mirrorUv + vec2(around * .7, around * 2.2), haze * 7.).rgb * .125 + textureLod(mirrorMap, mirrorUv + vec2(-around * .8, -around * .6), haze * 6.5).rgb * .125;
  seen = mix(seen, mirrored, mirrorOn); reach = mix(reach, 1., mirrorOn);
#endif
radiance += seen * reach;
`;

/** Three takes five samples at a shadow's edge, which leaves a visible grain on plain cloth; more of them read as a soft edge. */
export function smoothShadows(taps: number) {
  const chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/, `shadow = 0.; for ( int i = 0; i < ${taps}; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${taps}, phi ) * radius, shadowCoord.z ) ); shadow /= ${taps}.;`);
}

/** Only the key lamp reaches walls and stitches; the rim lamp is there for cloth and metal. */
export const keyOnly = (() => { const [before, after] = THREE.ShaderChunk.lights_fragment_begin.split('SpotLight spotLight;'); return `${before}SpotLight spotLight;${after.replace('RE_Direct( directLight', 'if ( UNROLLED_LOOP_INDEX < 1 ) RE_Direct( directLight')}`; })();

function patch(material: THREE.MeshStandardMaterial, uniforms: RoomUniforms, mirror: boolean) {
  if (mirror) material.defines = { ...material.defines, PLANAR_MIRROR: 1 };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom;').replace('#include <project_vertex>', '#include <project_vertex>\nvRoom = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${reflectionInput}`)
      .replace('#include <roughnessmap_fragment>', '#ifdef USE_ROUGHNESSMAP\nfloat roughnessFactor = clamp(roughness + (texture2D(roughnessMap, vRoughnessMapUv).g - .5) * .24, .03, 1.);\n#else\nfloat roughnessFactor = roughness;\n#endif')
      .replace('#include <lights_fragment_begin>', keyOnly.replace('if ( UNROLLED_LOOP_INDEX < 1 ) RE_Direct(', 'directLight.color *= lampLevel * lightTint; if ( UNROLLED_LOOP_INDEX < 1 ) RE_Direct('))
      .replace('#include <lights_fragment_maps>', bakedLight)
      // A bevel two millimetres wide that catches a lamp would shimmer as the visitor moves; no wall needs to be brighter than this.
      .replace('#include <opaque_fragment>', 'outgoingLight /= max(1., max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / 1.7);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `ad-room-${mirror}`;
}

export class Room {
  readonly group = new THREE.Group();
  readonly named = new Map<string, THREE.Mesh>();
  readonly floors: THREE.Mesh[] = [];
  readonly glows = new Map<string, { material: THREE.MeshBasicMaterial; color: THREE.Color; level: number }>();
  readonly uniforms: RoomUniforms;
  private readonly materials: THREE.Material[] = [];
  private readonly lightmaps: THREE.Texture[] = [];
  constructor(readonly name: string, readonly box: RoomBox, readonly eye: THREE.Vector3) {
    this.group.name = name;
    this.uniforms = {
      boxMin: { value: box.min }, boxMax: { value: box.max }, boxAt: { value: eye }, lightLevel: { value: 1 }, lampLevel: { value: 1 }, lightTint: { value: new THREE.Color(1, 1, 1) }, paleTint: { value: new THREE.Color(1, 1, 1) }, darkTint: { value: new THREE.Color(1, 1, 1) }, knee: { value: 1.4 },
      mirrorMap: { value: null }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorOn: { value: 0 },
    };
  }

  static async load(name: string, box: RoomBox, eye: THREE.Vector3, detail: 2048 | 4096, anisotropy: number): Promise<Room> {
    const base = `/media/house/${name}`, room = new Room(name, box, eye);
    const manifest = await again(() => fetch(`${base}/manifest.json`).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json() as Promise<Manifest>; }));
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const lights = Object.entries(manifest.lightmaps).map(async ([key, entry]) => {
      const file = entry.files[String(detail)] ?? Object.values(entry.files)[0], texture = await fetchPicture(`${base}/${file}`, false);
      texture.colorSpace = THREE.SRGBColorSpace; texture.channel = 1; texture.anisotropy = 4; room.lightmaps.push(texture);
      return [key, { texture, range: entry.range }] as const;
    });
    const wanted = new Set(Object.values(manifest.meshes).map(m => m.material));
    const surfaces = [...wanted].filter(key => manifest.materials[key]).map(async key => {
      const s = manifest.materials[key], repeat = 1 / (s.metresPerRepeat ?? 1), t = s.textures ?? {};
      const layer = async (url: string | undefined, color: boolean) => {
        if (!url) return null;
        const own = sameAs(await picture(url)); own.wrapS = own.wrapT = THREE.RepeatWrapping; own.repeat.set(repeat, repeat); own.anisotropy = anisotropy;
        if (color) own.colorSpace = THREE.SRGBColorSpace;
        return own;
      };
      const [map, normalMap, roughnessMap] = await Promise.all([layer(t.color, true), layer(t.normal, false), layer(t.rough, false)]);
      return [key, { surface: s, map, normalMap, roughnessMap }] as const;
    });
    const [gltf, lightEntries, surfaceEntries] = await Promise.all([again(() => loader.loadAsync(`${base}/${(manifest.glb ?? 'room.glb').split(' ')[0]}`)), Promise.all(lights), Promise.all(surfaces)]);
    const light = new Map(lightEntries), surface = new Map(surfaceEntries), made = new Map<string, THREE.Material>();
    const found: THREE.Mesh[] = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh); });
    for (const mesh of found) {
      const key = manifest.meshes[mesh.name] ? mesh.name : mesh.parent && manifest.meshes[mesh.parent.name] ? mesh.parent.name : mesh.name, info = manifest.meshes[key];
      if (!info) continue;
      const mirror = key.startsWith('floor_mirror'), glow = manifest.emissive?.[info.material], id = glow ? `${info.material}/${key.startsWith('portal') ? key : ''}` : `${info.material}/${info.lightmap}/${mirror}`;
      let material = made.get(id);
      if (!material) {
        if (glow || info.material.startsWith('emit')) {
          const color = new THREE.Color(...(glow?.color ?? [1, 1, 1] as [number, number, number])), level = glow?.intensity ?? 1, basic = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(level), side: THREE.DoubleSide });
          room.glows.set(key.startsWith('portal') ? key : info.material, { material: basic, color, level }); material = basic;
        } else {
          const s = surface.get(info.material), lm = info.lightmap ? light.get(info.lightmap) : undefined, metal = (s?.surface.metalness ?? 0) > .5;
          const standard = new THREE.MeshStandardMaterial({ color: new THREE.Color(...(s?.surface.tint ?? [.5, .5, .5] as [number, number, number])), roughness: s?.surface.roughness ?? .8, metalness: s?.surface.metalness ?? 0, map: s?.map ?? null, normalMap: s?.normalMap ?? null, roughnessMap: s?.roughnessMap ?? null });
          if (lm && !metal) { standard.lightMap = lm.texture; standard.lightMapIntensity = (lm.range ?? 6) * Math.PI; }
          if (s?.surface.opacity !== undefined && s.surface.opacity < 1) { standard.transparent = true; standard.opacity = s.surface.opacity; standard.depthWrite = false; standard.side = THREE.DoubleSide; }
          if (/linen|velvet|cloth/.test(info.material)) standard.side = THREE.DoubleSide;
          patch(standard, room.uniforms, mirror); material = standard;
        }
        made.set(id, material); room.materials.push(material);
      }
      mesh.material = material; mesh.receiveShadow = !(glow || info.material.startsWith('emit')); mesh.castShadow = false;
      mesh.matrixAutoUpdate = false; room.named.set(key, mesh);
      if (mirror) room.floors.push(mesh);
    }
    room.group.add(gltf.scene);
    return room;
  }

  setGlow(key: string, amount: number) { const g = this.glows.get(key); if (g) g.material.color.copy(g.color).multiplyScalar(g.level * amount); }

  dispose() {
    this.group.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.materials.forEach(m => m.dispose()); this.lightmaps.forEach(t => t.dispose());
  }
}

/** Photograph a room from one point, for reflections and for the light that falls on shirts and sculpture. */
export function photograph(renderer: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3, size = 256): THREE.Texture {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false }), camera = new THREE.CubeCamera(.05, 40, target); let pmrem = darkroom.get(renderer); if (!pmrem) darkroom.set(renderer, pmrem = new THREE.PMREMGenerator(renderer));
  camera.position.copy(at); camera.updateMatrixWorld(true);
  camera.update(renderer, scene);
  const map = pmrem.fromCubemap(target.texture).texture;
  target.dispose();
  return map;
}
const darkroom = new WeakMap<THREE.WebGLRenderer, THREE.PMREMGenerator>();
