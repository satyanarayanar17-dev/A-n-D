/**
 * Reader for the packed garment files written by tools/house/garment/export.py:
 * a gzip stream holding a JSON header and byte-plane, delta-coded arrays.
 */
type Head = { type: 'uint8' | 'uint16' | 'int16' | 'uint32'; n: number; count: number; at: number; delta: boolean };
type PackArray = Uint8Array | Uint16Array | Int16Array | Uint32Array;

export type Pack = {
  info: { range: number; poses: string[]; vertices: number; triangles: number; stitch?: number; label?: number };
  has: (name: string) => boolean;
  raw: (name: string) => PackArray;
  /** Quantised metres back to float metres. */
  metres: (name: string) => Float32Array;
};

const makers = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array } as const;
const cache = new Map<string, Promise<Pack>>();

export function loadPack(url: string): Promise<Pack> {
  let pending = cache.get(url);
  if (!pending) {
    pending = read(url);
    pending.catch(() => cache.delete(url));
    cache.set(url, pending);
  }
  return pending;
}

async function read(url: string): Promise<Pack> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const buffer = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const size = new DataView(buffer).getUint32(0, true);
  const { arrays, ...info } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Pack['info'] & { arrays: Record<string, Head> };
  const bytes = new Uint8Array(buffer, 4 + size);
  const decoded = new Map<string, PackArray>();
  const raw = (name: string): PackArray => {
    const known = decoded.get(name);
    if (known) return known;
    const head = arrays[name];
    if (!head) throw new Error(`${url} has no ${name}`);
    const { n, count, at, delta } = head, total = n * count, width = makers[head.type].BYTES_PER_ELEMENT;
    const out = new makers[head.type](total);
    for (let c = 0; c < n; c++) {
      let sum = 0;
      for (let i = 0, j = at + c * count; i < count; i++, j++) {
        let value = bytes[j];
        for (let b = 1; b < width; b++) value |= bytes[j + b * total] << (8 * b);
        sum = delta ? sum + value | 0 : value;
        out[i * n + c] = sum;
      }
    }
    decoded.set(name, out);
    return out;
  };
  return {
    info, raw,
    has: name => name in arrays,
    metres: name => {
      const source = raw(name), out = new Float32Array(source.length), k = info.range / 65534;
      for (let i = 0; i < source.length; i++) out[i] = source[i] * k;
      return out;
    },
  };
}
