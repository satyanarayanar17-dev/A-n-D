import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { MAX_EDGE, MAX_INPUT_PIXELS, MediaRejection, MODERATION_PREVIEW_EDGE, sniffImage, THUMB_EDGE } from './media-rules';

export interface ProcessedImage {
  image: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: string;
}
export type ProcessResult = { ok: true; image: ProcessedImage } | { ok: false; code: MediaRejection };

const decoderOptions = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' as const, sequentialRead: false };

/**
 * The only way bytes from a member become bytes we store: sniff, decode with a pixel limit, apply the EXIF
 * orientation, shrink to fit 2048 px and re-encode as WebP. sharp drops all metadata unless asked to keep it, so
 * EXIF, GPS, ICC profiles and comments never reach disk. Animated inputs (APNG, animated WebP) are refused.
 */
export async function processUpload(bytes: Buffer): Promise<ProcessResult> {
  if (!sniffImage(bytes)) return { ok: false, code: 'UNSUPPORTED_TYPE' };
  try {
    const metadata = await sharp(bytes, decoderOptions).metadata();
    if (!metadata.format || !['jpeg', 'png', 'webp'].includes(metadata.format)) return { ok: false, code: 'UNSUPPORTED_TYPE' };
    if ((metadata.pages ?? 1) > 1 || !metadata.width || !metadata.height) return { ok: false, code: 'INVALID_IMAGE' };
    const base = () => sharp(bytes, decoderOptions).rotate();
    const image = await base().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer({ resolveWithObject: true });
    const thumb = await base().resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 74, effort: 4 }).toBuffer();
    return { ok: true, image: { image: image.data, thumb, width: image.info.width, height: image.info.height, sha256: createHash('sha256').update(image.data).digest('hex') } };
  } catch {
    // Corrupt data, a decompression bomb past the pixel limit, truncated files: all the same refusal, never the library's text.
    return { ok: false, code: 'INVALID_IMAGE' };
  }
}

/** A staff-only preview of a stored image: at most 800 px, as a data URL, so no image route for staff exists. */
export async function moderationPreview(stored: Buffer): Promise<{ dataUrl: string; width: number; height: number; bytes: number }> {
  const out = await sharp(stored, { limitInputPixels: MAX_INPUT_PIXELS }).resize({ width: MODERATION_PREVIEW_EDGE, height: MODERATION_PREVIEW_EDGE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer({ resolveWithObject: true });
  return { dataUrl: `data:image/webp;base64,${out.data.toString('base64')}`, width: out.info.width, height: out.info.height, bytes: out.data.length };
}
