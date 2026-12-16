import { describe, expect, it } from 'vitest';
import { isJpeg, sha256Hex, stripJpegExif } from '@look-product/domain';

function buildSyntheticJpegWithExifGps(): Uint8Array {
  const exifPayload = new TextEncoder().encode('Exif\0\0GPS_LAT_48_2082_LON_16_3738_SECRET');
  const app1Len = exifPayload.length + 2;
  const comPayload = new TextEncoder().encode('CameraOwnerComment');
  const comLen = comPayload.length + 2;

  const bytes: number[] = [
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, // APP0 (kept)
    0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exifPayload, // APP1 EXIF/GPS (must strip)
    0xff, 0xfe, (comLen >> 8) & 0xff, comLen & 0xff, ...comPayload, // COM (must strip)
    0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0x33, 0x44, // SOS + image entropy data
    0xff, 0xd9, // EOI
  ];
  return new Uint8Array(bytes);
}

describe('Zero-EXIF binary JPEG stripper & SHA-256 deduplication', () => {
  it('strips APP1 EXIF/GPS and COM segments while keeping valid JPEG SOI/APP0/SOS/EOI', async () => {
    const raw = buildSyntheticJpegWithExifGps();
    expect(isJpeg(raw)).toBe(true);
    const rawStr = new TextDecoder().decode(raw);
    expect(rawStr).toContain('GPS_LAT_48_2082');
    expect(rawStr).toContain('CameraOwnerComment');

    const cleaned = stripJpegExif(raw);
    expect(isJpeg(cleaned)).toBe(true);
    expect(cleaned[cleaned.length - 2]).toBe(0xff);
    expect(cleaned[cleaned.length - 1]).toBe(0xd9);

    const cleanStr = new TextDecoder().decode(cleaned);
    expect(cleanStr).not.toContain('Exif');
    expect(cleanStr).not.toContain('GPS_LAT_48_2082');
    expect(cleanStr).not.toContain('CameraOwnerComment');
    expect(cleaned.length).toBeLessThan(raw.length);

    // Stripping is idempotent and yields identical SHA-256 hash
    const cleanedAgain = stripJpegExif(cleaned);
    expect(await sha256Hex(cleaned)).toBe(await sha256Hex(cleanedAgain));
  });
});
