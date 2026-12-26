import sharp from 'sharp';
import { Semaphore } from '../common/semaphore.js';
import { PHOTO_MAX_DIMENSION, PHOTO_MAX_INPUT_PIXELS, PHOTO_WEBP_QUALITY, UPLOAD_CONCURRENCY } from './auctions.constants.js';

sharp.cache(false);
sharp.concurrency(1);

const transcoding = new Semaphore(1, UPLOAD_CONCURRENCY);

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function startsWith(buffer: Buffer, bytes: number[], offset = 0): boolean {
  return buffer.length >= offset + bytes.length && bytes.every((byte, index) => buffer[offset + index] === byte);
}

export function hasImageSignature(buffer: Buffer): boolean {
  return startsWith(buffer, JPEG) || startsWith(buffer, PNG) || (startsWith(buffer, RIFF) && startsWith(buffer, WEBP, 8));
}

export async function toWebp(buffer: Buffer): Promise<Buffer | null> {
  if (!hasImageSignature(buffer)) {
    return null;
  }
  return transcoding.run(() => transcode(buffer));
}

async function transcode(buffer: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(buffer, { limitInputPixels: PHOTO_MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: PHOTO_MAX_DIMENSION, height: PHOTO_MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: PHOTO_WEBP_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}
