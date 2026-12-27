import * as THREE from 'three';

/** A dropped connection should not close the shop: try twice more before giving up. */
export async function again<T>(load: () => Promise<T>, times = 3): Promise<T> {
  for (let i = 1; ; i++) { try { return await load(); } catch (error) { if (i >= times) throw error; await new Promise(r => setTimeout(r, 350 * i)); } }
}

/** Safari before 17 and Firefox before 98 ignore the options that `picture` depends on; they unpack pictures the ordinary way. */
function modern() {
  if (typeof createImageBitmap !== 'function') return false; const agent = navigator.userAgent, version = (at: RegExp) => Number(at.exec(agent)?.[1] ?? 0);
  if (/^((?!chrome|android).)*safari/i.test(agent)) return version(/Version\/(\d+)/) >= 17;
  return !/Firefox\//.test(agent) || version(/Firefox\/(\d+)/) >= 98;
}
const ordinary = new THREE.TextureLoader();

/** Downloads a picture and unpacks it away from the page's own thread. `upright` pictures start at the bottom, as WebGL counts; baked light does not. */
export function picture(url: string, upright = true): Promise<THREE.Texture> {
  return again(async () => {
    if (!modern()) { const texture = await ordinary.loadAsync(url); texture.flipY = upright; return texture; }
    const { DefaultLoadingManager: progress } = THREE; progress.itemStart(url);
    try {
      const response = await fetch(url); if (!response.ok) throw new Error(`${url}: ${response.status}`);
      const texture = new THREE.Texture(await createImageBitmap(await response.blob(), { ...(upright ? { imageOrientation: 'flipY' as const } : {}), premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
      texture.flipY = upright; texture.needsUpdate = true; return texture;
    } catch (error) { progress.itemError(url); throw error; } finally { progress.itemEnd(url); }
  });
}

/** The same picture at another scale. The pixels stay the ones already on the graphics processor. */
export function sameAs(texture: THREE.Texture): THREE.Texture { const { source } = texture, version = source.version, copy = texture.clone(); source.version = version; return copy; }

/** Every picture that the materials of an object use. */
export function picturesOf(root: THREE.Object3D): Set<THREE.Texture> {
  const found = new Set<THREE.Texture>();
  root.traverse(o => { const m = (o as THREE.Mesh).material; for (const one of Array.isArray(m) ? m : m ? [m] : []) for (const value of Object.values(one)) if (value instanceof THREE.Texture && !value.isRenderTargetTexture) found.add(value); });
  return found;
}

const soon = () => new Promise<void>(done => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });

/**
 * Brings things to the graphics processor without anybody noticing. While the house is still closed it only stops now and
 * then for the page to breathe; once the doors are open it carries one thing between two frames.
 */
export class Porter {
  open = false;
  private line: Promise<unknown> = Promise.resolve(); private since = 0;
  private readonly brought = new WeakSet<THREE.Texture>();
  /** Shaders are written for the kind of picture they draw into. */
  private readonly sheet = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
  private readonly eye = new THREE.PerspectiveCamera();
  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  pause(): Promise<void> { return this.open && !document.hidden ? new Promise(done => requestAnimationFrame(() => { void soon().then(done); })) : soon(); }
  private turn<T>(work: () => T): Promise<T> {
    const run = this.line.then(async () => { if (this.open || performance.now() - this.since > 14) { await this.pause(); this.since = performance.now(); } return work(); });
    this.line = run.catch(() => undefined); return run;
  }
  /** Hands pictures over one at a time, then lets go of the unpacked copy. */
  async bring(pictures: Iterable<THREE.Texture | null | undefined>) {
    for (const texture of pictures) {
      if (!texture?.image || this.brought.has(texture)) continue; this.brought.add(texture);
      await this.turn(() => { this.renderer.initTexture(texture); const image: unknown = texture.image; if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close(); });
    }
  }
  /** Gets every material of a scene ready before the first time it is drawn. */
  async rehearse(scene: THREE.Scene, only: THREE.Object3D = scene) {
    await this.turn(() => undefined); const { renderer } = this, before = renderer.getRenderTarget(); renderer.setRenderTarget(this.sheet);
    const ready = renderer.compileAsync(only, this.eye, scene); renderer.setRenderTarget(before); await ready;
  }
  dispose() { this.sheet.dispose(); }
}
