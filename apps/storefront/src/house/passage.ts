import * as THREE from 'three';

/** Bend a camera's near plane onto `plane` (world space), so that nothing on its far side is drawn. */
export function clipAt(camera: THREE.PerspectiveCamera, plane: THREE.Plane) {
  own.copy(plane).applyMatrix4(camera.matrixWorldInverse); clip.set(own.normal.x, own.normal.y, own.normal.z, own.constant);
  const p = camera.projectionMatrix.elements, qx = (Math.sign(clip.x) + p[8]) / p[0], qy = (Math.sign(clip.y) + p[9]) / p[5], qw = (1 + p[10]) / p[14];
  clip.multiplyScalar(2 / (clip.x * qx + clip.y * qy - clip.z + clip.w * qw));
  p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
const own = new THREE.Plane(), clip = new THREE.Vector4();

/** An opening in a wall: across the way from the hall, or (`exit`) in a side wall, where stepping through also turns the visitor round and puts them at x = exit. */
export type Opening = { x: number; z: number; width: number; height: number; exit?: number };
/** Where the street door of a boutique is, in its own plan. */
export const THRESHOLD = 7.42;

/**
 * A doorway onto another place: the room behind is drawn live from where the visitor stands, so walking
 * towards the door shows more of it, and walking through it needs no cut.
 */
export class Doorway {
  readonly material: THREE.ShaderMaterial; readonly target: THREE.WebGLRenderTarget; private readonly camera = new THREE.PerspectiveCamera();
  shown = 0; hot = 0; private frame = 0; private readonly step = new THREE.Matrix4(); private readonly edge = new THREE.Plane();
  constructor(readonly opening: Opening, glow: THREE.Color, private readonly tint: number) {
    const { x, z, exit } = opening;
    if (exit === undefined) { this.step.makeTranslation(-x, 0, THRESHOLD - z); this.edge.setComponents(0, 0, -1, THRESHOLD - .04); }
    else { this.step.set(-1, 0, 0, exit + x, 0, 1, 0, 0, 0, 0, -1, 2 * z, 0, 0, 0, 1); this.edge.setComponents(1, 0, 0, -exit - .02); }
    this.target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
    this.material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, toneMapped: false,
      uniforms: { view: { value: this.target.texture }, size: { value: new THREE.Vector2(1, 1) }, shown: { value: 0 }, hot: { value: 0 }, glow: { value: glow.clone() }, flat_: { value: 0 }, level: { value: 1 }, haze: { value: exit === undefined ? 1 : .12 }, time: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform sampler2D view; uniform vec2 size; uniform float shown; uniform float hot; uniform vec3 glow; uniform float flat_; uniform float level; uniform float haze; uniform float time;
        void main() {
          vec2 q = vUv - vec2(.5, .42); float rays = .92 + .08 * sin(vUv.x * 26. + time * .35) * sin(vUv.x * 9. - time * .22);
          vec3 light = glow * (.42 + 1.05 * exp(-dot(q * vec2(2.2, 1.7), q * vec2(2.2, 1.7)) * 1.5)) * rays;
          float edge = smoothstep(.36, .5, abs(q.x)) + smoothstep(.42, .60, q.y);
          vec3 room = texture2D(view, gl_FragCoord.xy / size).rgb * level;
          room = mix(room, glow, (.05 + .05 * hot + edge * .10) * haze) + glow * hot * .10 * mix(.5, 1., haze);
          vec3 c = mix(light, room, shown * (1. - flat_)); if (flat_ > .5) c = mix(light, glow * .55, shown);
          gl_FragColor = vec4(c, 1.);
        }`,
    });
  }

  /** True when stepping through also turns the visitor round. */
  get turns() { return this.opening.exit !== undefined; }
  /** The same head, moved from this side of the doorway to the other. */
  carry(at: THREE.Vector3) { return at.applyMatrix4(this.step); }

  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.PerspectiveCamera, width: number, height: number, share: number, every: number) {
    const u = this.material.uniforms; this.frame++; u.size.value.set(width, height);
    const { opening } = this, w = Math.max(16, Math.round(width * share)), h = Math.max(16, Math.round(height * share)); if (this.target.width !== w || this.target.height !== h) { this.target.setSize(w, h); this.frame = 0; }
    // The part of the screen this doorway covers.
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1, ahead = false;
    for (let i = 0; i < 4; i++) { const side = (i & 1 ? .5 : -.5) * opening.width; corner.set(opening.x + (opening.exit === undefined ? side : 0), i & 2 ? opening.height : 0, opening.z + (opening.exit === undefined ? 0 : side)); const front = corner.clone().applyMatrix4(eye.matrixWorldInverse).z < -.05; if (!front) { x0 = y0 = -1; x1 = y1 = 1; ahead = true; break; } corner.project(eye); ahead = true; x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y); }
    x0 = Math.max(-1, x0); y0 = Math.max(-1, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1); if (!ahead || x1 <= x0 || y1 <= y0) return;
    if (every > 1 && this.frame % every) return;
    const { camera, target } = this; camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false; camera.projectionMatrix.copy(eye.projectionMatrix); camera.near = eye.near; camera.far = eye.far;
    camera.matrixWorld.multiplyMatrices(this.step, eye.matrixWorld); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    clipAt(camera, this.edge);
    const px = Math.floor((x0 * .5 + .5) * w) - 1, py = Math.floor((y0 * .5 + .5) * h) - 1; target.scissorTest = true; target.scissor.set(Math.max(0, px), Math.max(0, py), Math.ceil((x1 - x0) * .5 * w) + 3, Math.ceil((y1 - y0) * .5 * h) + 3);
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); void this.tint;
  }
  dispose() { this.material.dispose(); this.target.dispose(); }
}
const corner = new THREE.Vector3();
