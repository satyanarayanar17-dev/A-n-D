import * as THREE from 'three';

/** A polished floor at y = 0: the room seen from below it, at reduced size, with softer copies for rough stone. */
export class Mirror {
  readonly target: THREE.WebGLRenderTarget;
  readonly matrix = new THREE.Matrix4();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly flip = new THREE.Matrix4().makeScale(1, -1, 1);
  constructor() {
    this.target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 0 });
    this.target.texture.wrapS = this.target.texture.wrapT = THREE.MirroredRepeatWrapping;
  }
  resize(width: number, height: number, share: number) { this.target.setSize(Math.max(16, Math.round(width * share)), Math.max(16, Math.round(height * share))); }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.PerspectiveCamera, hide: THREE.Object3D[], height = 0) {
    const { camera } = this;
    // Reflect the eye in the floor. The image comes out upside down and is read back the same way.
    camera.projectionMatrix.copy(eye.projectionMatrix); camera.near = eye.near; camera.far = eye.far;
    camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
    const m = this.flip.clone(); m.elements[13] = height * 2;
    // A mirrored view turns triangles inside out, so mirror the picture sideways as well: the winding is right again.
    camera.matrixWorld.multiplyMatrices(m, eye.matrixWorld).multiply(side); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camera.matrix.copy(camera.matrixWorld);
    // Clip everything below the floor by bending the near plane onto it.
    this.plane.setComponents(0, 1, 0, -height - .002).applyMatrix4(camera.matrixWorldInverse);
    const { clip } = this, p = camera.projectionMatrix; clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const qx = (Math.sign(clip.x) + p.elements[8]) / p.elements[0], qy = (Math.sign(clip.y) + p.elements[9]) / p.elements[5], qz = -1, qw = (1 + p.elements[10]) / p.elements[14];
    clip.multiplyScalar(2 / (clip.x * qx + clip.y * qy + clip.z * qz + clip.w * qw));
    p.elements[2] = clip.x; p.elements[6] = clip.y; p.elements[10] = clip.z + 1; p.elements[14] = clip.w;
    camera.projectionMatrixInverse.copy(p).invert();
    this.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(p).multiply(camera.matrixWorldInverse);
    const seen = hide.map(o => o.visible); hide.forEach(o => { o.visible = false; });
    const before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(before);
    renderer.shadowMap.autoUpdate = shadows; hide.forEach((o, i) => { o.visible = seen[i]; });
  }
  dispose() { this.target.dispose(); }
}
const side = new THREE.Matrix4().makeScale(-1, 1, 1);
