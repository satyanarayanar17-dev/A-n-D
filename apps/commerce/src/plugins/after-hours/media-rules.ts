// Pure module: what an upload may be, decided from its bytes and never from what the client claims.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 25_000_000;
export const MAX_EDGE = 2048;
export const THUMB_EDGE = 480;
export const MODERATION_PREVIEW_EDGE = 800;
export const MAX_PENDING_PER_MEMBER = 20;
export const MAX_CONCURRENT_PROCESSING = 2;
/** Unattached uploads older than this are deleted by the sweep. */
export const ORPHAN_AFTER_MS = 24 * 3_600_000;

export const MEDIA_PURPOSES = ['FIT', 'IDEA'] as const;
export type MediaPurpose = typeof MEDIA_PURPOSES[number];
export const MEDIA_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED'] as const;
export type MediaStatus = typeof MEDIA_STATUSES[number];
export const isMediaPurpose = (value: unknown): value is MediaPurpose => typeof value === 'string' && (MEDIA_PURPOSES as readonly string[]).includes(value);

export type SniffedImage = 'jpeg' | 'png' | 'webp';

/**
 * JPEG, PNG and WebP by magic number. Everything else (SVG, GIF, HEIC, PDF, HTML, text, an empty body) is null.
 * (The decoder repeats this check: a file that sniffs as an image but does not decode is refused there.)
 */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((value, index) => bytes[index] === value)) return 'png';
  const ascii = (start: number, text: string) => bytes.length >= start + text.length && [...text].every((character, index) => bytes[start + index] === character.charCodeAt(0));
  if (bytes.length >= 12 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp';
  return null;
}

/** A storage key is a random UUID (version 4). Used for file names and as the public media id. */
export const isMediaId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);

export type MediaRejection = 'UNSUPPORTED_TYPE' | 'INVALID_IMAGE' | 'FILE_TOO_LARGE' | 'NO_FILE';
export const MEDIA_REJECTION_MESSAGES: Record<MediaRejection, string> = {
  UNSUPPORTED_TYPE: 'Only JPEG, PNG and WebP images are accepted.',
  INVALID_IMAGE: 'This image could not be read, is animated, or is too large in pixels. Try another file.',
  FILE_TOO_LARGE: 'Images can be at most 5 MB.',
  NO_FILE: 'Choose one image to upload.',
};
