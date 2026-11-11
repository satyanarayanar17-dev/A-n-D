import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const catalog = JSON.parse(await readFile(path.join(root, 'packages/catalog/catalog.json'), 'utf8'));
const rows = [];
for (const product of catalog) {
  const master = await stat(path.join(root, 'assets/3d/masters', `${product.id}.blend`));
  assert(master.isFile() && master.size > 10000, `${product.id}: editable Blender master`);
  const directory = path.join(root, 'apps/storefront/public/media/wardrobe', product.id);
  const bytes = await readFile(path.join(directory, 'garment.glb'));
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, `${product.id}: GLB signature`);
  assert.equal(bytes.readUInt32LE(4), 2, `${product.id}: glTF 2.0`);
  assert.equal(bytes.readUInt32LE(8), bytes.length, `${product.id}: complete export`);
  const jsonLength = bytes.readUInt32LE(12);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a, `${product.id}: JSON chunk`);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8').trim());
  assert(gltf.meshes?.length, `${product.id}: actual mesh geometry`);
  assert(gltf.animations?.length, `${product.id}: baked garment movement`);
  assert(gltf.materials?.length && gltf.images?.length, `${product.id}: textured materials`);
  assert(gltf.buffers.every(buffer => !buffer.uri), `${product.id}: self-contained geometry`);
  assert(gltf.images.every(image => image.bufferView !== undefined), `${product.id}: self-contained images`);
  let triangles = 0;
  let volumetric = false;
  for (const mesh of gltf.meshes) for (const primitive of mesh.primitives) {
    assert(primitive.mode === undefined || primitive.mode === 4, `${product.id}: triangle mesh`);
    const positions = gltf.accessors[primitive.attributes.POSITION];
    triangles += (primitive.indices === undefined ? positions.count : gltf.accessors[primitive.indices].count) / 3;
    if (positions.min && positions.max && positions.max.every((value, axis) => value - positions.min[axis] > 0.05)) volumetric = true;
  }
  assert(volumetric, `${product.id}: dimensional garment, not an image plane`);
  for (const view of ['front', 'back', 'side', 'three-quarter', 'detail']) {
    const image = await readFile(path.join(directory, `${view}.webp`));
    assert(image.length > 500, `${product.id}/${view}: nonempty render`);
    assert.equal(image.toString('ascii', 0, 4), 'RIFF', `${product.id}/${view}: WebP container`);
    assert.equal(image.toString('ascii', 8, 12), 'WEBP', `${product.id}/${view}: WebP image`);
  }
  rows.push({ product: product.id, triangles, modelMB: +(bytes.length / 1048576).toFixed(2) });
}
assert.equal(rows.length, 13);
assert((await stat(path.join(root, 'assets/3d'))).isDirectory(), 'Editable asset source directory exists');
console.table(rows);
console.log(`Verified ${rows.length} self-contained animated GLBs and ${rows.length * 5} rendered views. ${rows.filter(row => row.triangles > 30000).length} models exceed the 30,000-triangle target.`);
