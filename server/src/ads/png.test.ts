import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { pngDimensions } from "./png.ts";

function makePng(width: number, height: number): Uint8Array {
  return new Uint8Array(PNG.sync.write(new PNG({ width, height })));
}

function withByte(bytes: Uint8Array, index: number, value: number): Uint8Array {
  const copy = new Uint8Array(bytes);
  copy[index] = value;
  return copy;
}

function withUint32(bytes: Uint8Array, offset: number, value: number): Uint8Array {
  const copy = new Uint8Array(bytes);
  new DataView(copy.buffer).setUint32(offset, value);
  return copy;
}

const JPEG_HEADER = new Uint8Array([
  0xff,
  0xd8,
  0xff,
  0xe0,
  0x00,
  0x10,
  0x4a,
  0x46,
  ...new Array(60).fill(0),
]);

describe("pngDimensions", () => {
  describe("when given a real PNG", () => {
    it("reads width and height", () => {
      expect(pngDimensions(makePng(2048, 512))).toEqual({ width: 2048, height: 512 });
    });

    it("reads a 1x1 image", () => {
      expect(pngDimensions(makePng(1, 1))).toEqual({ width: 1, height: 1 });
    });

    it("reads the image from a view with a non-zero byteOffset", () => {
      const png = makePng(300, 40);
      const pooled = new Uint8Array(png.length + 17);
      pooled.set(png, 17);
      expect(pngDimensions(pooled.subarray(17))).toEqual({ width: 300, height: 40 });
    });

    it("accepts the 16384 dimension limit", () => {
      const png = withUint32(withUint32(makePng(1, 1), 16, 16384), 20, 16384);
      expect(pngDimensions(png)).toEqual({ width: 16384, height: 16384 });
    });
  });

  describe("when given bytes that are not a valid PNG", () => {
    it("returns null for empty input", () => {
      expect(pngDimensions(new Uint8Array())).toBeNull();
    });

    it("returns null for a 56 byte input with valid headers and trailer", () => {
      const head = makePng(4, 4).subarray(0, 33);
      const trailer = makePng(4, 4).subarray(-12);
      const padded = new Uint8Array(56);
      padded.set(head, 0);
      padded.set(trailer, 44);
      expect(pngDimensions(padded)).toBeNull();
    });

    it("reads a 57 byte input with valid headers and trailer", () => {
      const head = makePng(4, 4).subarray(0, 33);
      const trailer = makePng(4, 4).subarray(-12);
      const padded = new Uint8Array(57);
      padded.set(head, 0);
      padded.set(trailer, 45);
      expect(pngDimensions(padded)).toEqual({ width: 4, height: 4 });
    });

    it("returns null for a wrong signature", () => {
      expect(pngDimensions(withByte(makePng(4, 4), 0, 0x88))).toBeNull();
    });

    it("returns null for JPEG bytes", () => {
      expect(pngDimensions(JPEG_HEADER)).toBeNull();
    });

    it("returns null when the IHDR length is not 13", () => {
      expect(pngDimensions(withUint32(makePng(4, 4), 8, 14))).toBeNull();
    });

    it("returns null when the first chunk is not IHDR", () => {
      expect(pngDimensions(withByte(makePng(4, 4), 12, 0x58))).toBeNull();
    });

    it("returns null when width is 0", () => {
      expect(pngDimensions(withUint32(makePng(4, 4), 16, 0))).toBeNull();
    });

    it("returns null when width is 16385", () => {
      expect(pngDimensions(withUint32(makePng(4, 4), 16, 16385))).toBeNull();
    });

    it("returns null when height is 0", () => {
      expect(pngDimensions(withUint32(makePng(4, 4), 20, 0))).toBeNull();
    });

    it("returns null when the file is truncated before IEND", () => {
      const png = makePng(4, 4);
      expect(pngDimensions(png.subarray(0, png.length - 1))).toBeNull();
    });

    it("returns null when the IEND trailer is corrupted", () => {
      expect(pngDimensions(withByte(makePng(4, 4), makePng(4, 4).length - 1, 0x00))).toBeNull();
    });
  });
});
