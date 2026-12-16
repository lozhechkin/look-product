/**
 * Pure WebCrypto / Uint8Array JPEG metadata (EXIF / APP1 / APP2..APP15 / COM) stripper
 * and SHA-256 content hasher. Runs natively inside Cloudflare Workers with zero Node deps.
 */

const JPEG_SOI_0 = 0xff;
const JPEG_SOI_1 = 0xd8;

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === JPEG_SOI_0 && bytes[1] === JPEG_SOI_1;
}

/**
 * Strips EXIF (APP1), XMP, IPTC, ICC/GPS metadata segments (0xFFE1..0xFFEF) and COM (0xFFFE)
 * from a JPEG binary buffer while preserving SOI, APP0 (JFIF), DQT, DHT, SOF, SOS, and image entropy data.
 * Non-JPEG payloads are returned unchanged (caller should validate allowed MIME types).
 */
export function stripJpegExif(input: Uint8Array): Uint8Array {
  if (!isJpeg(input)) {
    return input;
  }

  const chunks: Uint8Array[] = [input.subarray(0, 2)]; // SOI 0xFFD8
  let offset = 2;

  while (offset + 1 < input.length) {
    if (input[offset] !== 0xff) {
      // Malformed marker alignment; preserve remaining image payload safely.
      chunks.push(input.subarray(offset));
      break;
    }

    // Skip fill 0xFF padding bytes
    while (offset < input.length && input[offset] === 0xff) {
      offset++;
    }
    if (offset >= input.length) break;

    const marker = input[offset]!;
    offset++;

    // EOI (0xD9)
    if (marker === 0xd9) {
      chunks.push(new Uint8Array([0xff, 0xd9]));
      break;
    }

    // Standalone markers without length (RST0..RST7, TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      chunks.push(new Uint8Array([0xff, marker]));
      continue;
    }

    // SOS (0xDA) — Start of Scan: copy header + entropy-coded stream to end of file
    if (marker === 0xda) {
      chunks.push(new Uint8Array([0xff, marker]));
      chunks.push(input.subarray(offset));
      break;
    }

    if (offset + 1 >= input.length) {
      break;
    }

    const segmentLength = ((input[offset]! << 8) | input[offset + 1]!) >>> 0;
    if (segmentLength < 2 || offset + segmentLength > input.length) {
      // Truncated segment — stop safely
      break;
    }

    // Drop APP1..APP15 (0xE1..0xEF: EXIF, GPS, XMP, Adobe, etc.) and COM (0xFE)
    const isMetadataSegment = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadataSegment) {
      chunks.push(new Uint8Array([0xff, marker]));
      chunks.push(input.subarray(offset, offset + segmentLength));
    }

    offset += segmentLength;
  }

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
