import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { hasImageSignature, toWebp } from './image.js';

function solid(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 40, g: 90, b: 160 } } });
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function pngHeaderOnly(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('image', () => {
  it.each([
    ['HTML', Buffer.from('<html><script>alert(1)</script></html>')],
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')],
    ['PDF', Buffer.from('%PDF-1.7\n1 0 obj\n')],
    ['RIFF that is not WebP', Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ')],
  ])('V29 refuses %s by its signature, whatever the declared type', async (_name, buffer) => {
    expect(hasImageSignature(buffer)).toBe(false);
    expect(await toWebp(buffer)).toBeNull();
  });

  it('V29 refuses a JPEG signature followed by garbage', async () => {
    const truncated = (await solid(64, 64).jpeg().toBuffer()).subarray(0, 120);
    expect(hasImageSignature(truncated)).toBe(true);
    expect(await toWebp(truncated)).toBeNull();
  });

  it('V30 re-encodes a JPEG with EXIF GPS into a WebP without metadata', async () => {
    const jpeg = await solid(64, 48)
      .jpeg()
      .withExif({ IFD0: { Copyright: 'Owner' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '50/1 3/1 0/1' } })
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();
    const webp = await toWebp(jpeg);
    const metadata = await sharp(webp as Buffer).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.exif).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
  });

  it('V30 applies the EXIF orientation before dropping it', async () => {
    const rotated = await solid(64, 32).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const metadata = await sharp((await toWebp(rotated)) as Buffer).metadata();
    expect([metadata.width, metadata.height]).toEqual([32, 64]);
  });

  it('V31 shrinks a large photo to fit 2048 pixels and accepts PNG and WebP input', async () => {
    const large = await toWebp(await solid(3000, 1500).png().toBuffer());
    const metadata = await sharp(large as Buffer).metadata();
    expect([metadata.width, metadata.height]).toEqual([2048, 1024]);
    expect(await toWebp(await solid(32, 32).webp().toBuffer())).not.toBeNull();
  });

  it('V31 refuses images above 25 megapixels, including a 20000 x 20000 header', async () => {
    expect(await toWebp(await solid(6000, 6000).png({ compressionLevel: 9 }).toBuffer())).toBeNull();
    expect(await toWebp(pngHeaderOnly(20_000, 20_000))).toBeNull();
  });

  it('VE48 transcodes one image at a time', async () => {
    const source = await solid(3000, 3000).png().toBuffer();
    let active = 0;
    let peak = 0;
    const prototype = sharp.prototype as { toBuffer: (this: sharp.Sharp) => Promise<Buffer> };
    const { toBuffer } = prototype;
    const spy = jest.spyOn(prototype, 'toBuffer').mockImplementation(async function (this: sharp.Sharp) {
      active += 1;
      peak = Math.max(peak, active);
      const output = await toBuffer.call(this);
      active -= 1;
      return output;
    });
    const images = await Promise.all([toWebp(source), toWebp(source), toWebp(source)]);
    spy.mockRestore();
    expect(images.every((image) => image !== null)).toBe(true);
    expect(peak).toBe(1);
  });
});
