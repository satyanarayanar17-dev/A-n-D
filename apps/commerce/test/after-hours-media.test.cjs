const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const sharp = require('sharp');
const { sniffImage, isMediaId, isMediaPurpose, MAX_UPLOAD_BYTES, MAX_INPUT_PIXELS, MAX_EDGE, THUMB_EDGE, MODERATION_PREVIEW_EDGE } = require('../src/plugins/after-hours/media-rules');
const { processUpload, moderationPreview } = require('../src/plugins/after-hours/media-processing');

const solid = (width, height, background = '#a83240') => sharp({ create: { width, height, channels: 3, background } });
/** A JPEG that carries a camera make, software and GPS coordinates: exactly what a phone photo carries. */
const geotagged = (width = 640, height = 480) => solid(width, height).withExif({
  IFD0: { Make: 'SecretCamera', Model: 'Model-7', Software: 'GeoTagger 9' },
  IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 30/1' },
}).jpeg().toBuffer();

test('limits match the contract: 5 MB, 25 megapixels, 2048 px, 480 px thumbnail, 800 px staff preview', () => {
  assert.equal(MAX_UPLOAD_BYTES, 5 * 1024 * 1024);
  assert.equal(MAX_INPUT_PIXELS, 25_000_000);
  assert.equal(MAX_EDGE, 2048);
  assert.equal(THUMB_EDGE, 480);
  assert.equal(MODERATION_PREVIEW_EDGE, 800);
});

test('image type is judged by the bytes: JPEG, PNG and WebP only', async () => {
  assert.equal(sniffImage(await solid(8, 8).jpeg().toBuffer()), 'jpeg');
  assert.equal(sniffImage(await solid(8, 8).png().toBuffer()), 'png');
  assert.equal(sniffImage(await solid(8, 8).webp().toBuffer()), 'webp');
  const refused = {
    svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), gif: Buffer.from('GIF89a'), gif87: Buffer.from('GIF87a'),
    html: Buffer.from('<!doctype html><html></html>'), text: Buffer.from('plain text'), pdf: Buffer.from('%PDF-1.7'), empty: Buffer.alloc(0), tiny: Buffer.from([0xff, 0xd8]),
    riffWave: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]), bmp: Buffer.from('BM------------'), heic: Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic')]),
    pngSignatureCut: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  };
  for (const [name, bytes] of Object.entries(refused)) assert.equal(sniffImage(bytes), null, name);
});

test('media ids are random v4 UUIDs and purposes are FIT or IDEA', () => {
  assert.equal(isMediaId('0b6f8f3e-5a2f-4c1e-9d3a-1f2e3d4c5b6a'), true);
  for (const bad of ['', '../x', '0b6f8f3e-5a2f-1c1e-9d3a-1f2e3d4c5b6a', '0B6F8F3E-5A2F-4C1E-9D3A-1F2E3D4C5B6A', '0b6f8f3e5a2f4c1e9d3a1f2e3d4c5b6a', 12, null, '0b6f8f3e-5a2f-4c1e-9d3a-1f2e3d4c5b6a/..']) assert.equal(isMediaId(bad), false, String(bad));
  assert.equal(isMediaPurpose('FIT'), true);
  assert.equal(isMediaPurpose('IDEA'), true);
  assert.equal(isMediaPurpose('AVATAR'), false);
  assert.equal(isMediaPurpose('fit'), false);
});

test('a geotagged photo comes out as WebP with no EXIF, no GPS and no camera strings anywhere in the bytes', async () => {
  const input = await geotagged(2600, 1950);
  const before = await sharp(input).metadata();
  assert.ok(before.exif && before.exif.length > 0, 'the fixture really carries EXIF');
  assert.ok(input.includes(Buffer.from('SecretCamera')) && input.includes(Buffer.from('GeoTagger')), 'and the camera strings are in the file');
  const result = await processUpload(input);
  assert.equal(result.ok, true);
  const { image, thumb, width, height, sha256 } = result.image;
  assert.equal(width, 2048, 'shrunk to fit 2048 px');
  assert.equal(height, 1536, 'aspect ratio kept');
  assert.match(sha256, /^[0-9a-f]{64}$/);
  for (const [name, bytes] of [['image', image], ['thumb', thumb]]) {
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.format, 'webp', name);
    assert.equal(meta.exif, undefined, `${name} has no EXIF block`);
    assert.equal(meta.icc, undefined, `${name} has no ICC profile`);
    assert.equal(meta.xmp, undefined, `${name} has no XMP`);
    for (const secret of ['SecretCamera', 'Model-7', 'GeoTagger', 'Exif', 'GPS', '51/1']) assert.equal(bytes.includes(Buffer.from(secret)), false, `${name} does not contain ${secret}`);
  }
  const thumbMeta = await sharp(thumb).metadata();
  assert.equal(thumbMeta.width, 480);
  assert.equal(thumbMeta.height, 360);
});

test('small images are never enlarged, and PNG and WebP inputs become WebP too', async () => {
  for (const format of ['png', 'webp', 'jpeg']) {
    const pipeline = solid(300, 200);
    const bytes = await (format === 'png' ? pipeline.png() : format === 'webp' ? pipeline.webp() : pipeline.jpeg()).toBuffer();
    const result = await processUpload(bytes);
    assert.equal(result.ok, true, format);
    assert.equal(result.image.width, 300, format);
    assert.equal(result.image.height, 200, format);
    assert.equal((await sharp(result.image.image).metadata()).format, 'webp', format);
    assert.equal((await sharp(result.image.thumb).metadata()).width, 300, 'the thumbnail of a small image is not enlarged either');
  }
});

test('the EXIF orientation is applied to the pixels and then dropped', async () => {
  // A 100x50 landscape marked "rotate 90 degrees": a viewer shows 50x100. The stored image must already be portrait, with no tag left.
  const landscape = await solid(100, 50).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  assert.equal((await sharp(landscape).metadata()).orientation, 6);
  const result = await processUpload(landscape);
  assert.equal(result.ok, true);
  assert.equal(result.image.width, 50);
  assert.equal(result.image.height, 100);
  assert.equal((await sharp(result.image.image).metadata()).orientation, undefined);
});

test('refusals: not an image, corrupt data, truncated files, an image over 25 megapixels, animated images', async () => {
  const text = await processUpload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));
  assert.deepEqual(text, { ok: false, code: 'UNSUPPORTED_TYPE' });
  assert.deepEqual(await processUpload(Buffer.alloc(0)), { ok: false, code: 'UNSUPPORTED_TYPE' });
  assert.deepEqual(await processUpload(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('not a real jpeg '.repeat(30))])), { ok: false, code: 'INVALID_IMAGE' });
  const whole = await solid(400, 300).jpeg().toBuffer();
  assert.deepEqual(await processUpload(whole.subarray(0, Math.floor(whole.length / 3))), { ok: false, code: 'INVALID_IMAGE' }, 'a truncated JPEG is refused, not half-stored');
  const huge = await sharp({ create: { width: 6000, height: 4500, channels: 3, background: '#112233' } }).png({ compressionLevel: 9 }).toBuffer();
  assert.ok(huge.length < MAX_UPLOAD_BYTES, 'a decompression bomb is small on the wire');
  assert.deepEqual(await processUpload(huge), { ok: false, code: 'INVALID_IMAGE' });
  const frames = [await solid(40, 40, '#ff0000').png().toBuffer(), await solid(40, 40, '#0000ff').png().toBuffer()];
  const animated = await sharp(frames, { join: { animated: true } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
  assert.equal((await sharp(animated, { animated: true }).metadata()).pages, 2, 'the fixture really is animated');
  assert.deepEqual(await processUpload(animated), { ok: false, code: 'INVALID_IMAGE' });
});

test('the staff preview is a WebP data URL of at most 800 px', async () => {
  const stored = (await processUpload(await geotagged(2400, 1800))).image.image;
  const preview = await moderationPreview(stored);
  assert.match(preview.dataUrl, /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/);
  assert.equal(preview.width, 800);
  assert.equal(preview.height, 600);
  const decoded = Buffer.from(preview.dataUrl.split(',')[1], 'base64');
  assert.equal(decoded.length, preview.bytes);
  assert.equal((await sharp(decoded).metadata()).width, 800);
  const small = await moderationPreview((await processUpload(await solid(300, 200).jpeg().toBuffer())).image.image);
  assert.equal(small.width, 300, 'a small image is not enlarged');
});
