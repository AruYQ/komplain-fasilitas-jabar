import sharp from 'sharp';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_DIMENSION_PX = 10_000;
export const MAX_IMAGE_PIXELS = 25_000_000;
export const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type DetectedImageFormat = 'jpeg' | 'png' | 'webp';

export interface SanitizedPhotoOutput {
  detailBuffer: Buffer;
  thumbBuffer: Buffer;
  blurDataUrl: string;
  contentType: 'image/webp';
  detailWidth: number;
  detailHeight: number;
  thumbWidth: number;
  thumbHeight: number;
}

export class PhotoValidationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'PhotoValidationError';
  }
}

/**
 * Verifies real image format from magic bytes rather than trusting browser MIME headers.
 */
export function detectImageFormatByMagicBytes(buffer: Buffer): DetectedImageFormat | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Validates size + magic bytes, auto-orients pixels, strips ALL EXIF/GPS/IPTC/XMP metadata,
 * and outputs compressed WebP detail + thumbnail buffers.
 */
export async function sanitizeReportPhoto(
  inputBuffer: Buffer,
  declaredMimeType?: string,
): Promise<SanitizedPhotoOutput> {
  if (inputBuffer.length === 0) {
    throw new PhotoValidationError('File foto kosong.', 400);
  }
  if (inputBuffer.length > MAX_PHOTO_BYTES) {
    throw new PhotoValidationError('Ukuran foto melebihi batas maksimum 5 MB.', 413);
  }
  if (declaredMimeType && !ALLOWED_IMAGE_MIME_TYPES.has(declaredMimeType)) {
    throw new PhotoValidationError('Format foto harus JPEG, PNG, atau WebP.', 415);
  }

  const detected = detectImageFormatByMagicBytes(inputBuffer);
  if (!detected) {
    throw new PhotoValidationError('File bukan gambar JPEG, PNG, atau WebP yang valid.', 415);
  }

  try {
    // Inspect decoded image metadata before full raster decode to catch dimension bombs or mismatched containers
    const probe = await sharp(inputBuffer, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
      sequentialRead: true,
    }).metadata();

    if (
      probe.format !== detected ||
      !probe.width ||
      !probe.height ||
      probe.width > MAX_IMAGE_DIMENSION_PX ||
      probe.height > MAX_IMAGE_DIMENSION_PX
    ) {
      throw new PhotoValidationError(
        'Dimensi atau struktur gambar tidak valid atau melebihi batas aman server.',
        400,
      );
    }

    // `.rotate()` bakes EXIF orientation into pixels; omitting `.withMetadata()` strips EXIF/GPS/XMP/IPTC/ICC.
    const detailResult = await sharp(inputBuffer, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
      sequentialRead: true,
    })
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    const thumbResult = await sharp(detailResult.data)
      .resize({
        width: 480,
        height: 480,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 76 })
      .toBuffer({ resolveWithObject: true });

    const blurBuffer = await sharp(thumbResult.data)
      .resize({ width: 16, height: 16, fit: 'inside' })
      .webp({ quality: 25 })
      .toBuffer();

    return {
      detailBuffer: detailResult.data,
      thumbBuffer: thumbResult.data,
      blurDataUrl: `data:image/webp;base64,${blurBuffer.toString('base64')}`,
      contentType: 'image/webp',
      detailWidth: detailResult.info.width,
      detailHeight: detailResult.info.height,
      thumbWidth: thumbResult.info.width,
      thumbHeight: thumbResult.info.height,
    };
  } catch (error) {
    if (error instanceof PhotoValidationError) throw error;
    throw new PhotoValidationError('Foto rusak atau tidak dapat diproses di server.', 400);
  }
}
