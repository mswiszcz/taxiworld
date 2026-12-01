const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR_LENGTH = 13;
const IHDR_TYPE = [0x49, 0x48, 0x44, 0x52];
const IEND_TRAILER = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
const MIN_LENGTH = 57;
const MAX_DIMENSION = 16384;

export type PngDimensions = { width: number; height: number };

function matchesAt(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((byte, index) => bytes[offset + index] === byte);
}

function isValidDimension(value: number): boolean {
  return value >= 1 && value <= MAX_DIMENSION;
}

export function pngDimensions(bytes: Uint8Array): PngDimensions | null {
  if (bytes.length < MIN_LENGTH) return null;
  if (!matchesAt(bytes, 0, SIGNATURE)) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== IHDR_LENGTH) return null;
  if (!matchesAt(bytes, 12, IHDR_TYPE)) return null;

  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!isValidDimension(width) || !isValidDimension(height)) return null;

  if (!matchesAt(bytes, bytes.length - IEND_TRAILER.length, IEND_TRAILER)) return null;

  return { width, height };
}
