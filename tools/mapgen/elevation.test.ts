import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  createElevationSource,
  decodeTerrarium,
  decodeTerrariumPng,
  tilesCovering,
  worldPixel,
} from "./elevation.ts";

function terrariumPng(size: number, metres: (px: number, py: number) => number): Buffer {
  const png = new PNG({ width: size, height: size });
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const value = metres(px, py) + 32768;
      const o = (py * size + px) * 4;
      png.data[o] = Math.floor(value / 256);
      png.data[o + 1] = Math.floor(value % 256);
      png.data[o + 2] = Math.round((value % 1) * 256);
      png.data[o + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

describe("decodeTerrarium", () => {
  it.each([
    [128, 0, 0, 0],
    [128, 10, 128, 10.5],
    [127, 255, 0, -1],
    [0, 0, 0, -32768],
  ])("decodes (%i, %i, %i) to %f m", (r, g, b, metres) => {
    expect(decodeTerrarium(r, g, b)).toBe(metres);
  });
});

describe("decodeTerrariumPng", () => {
  it("decodes every pixel row-major", () => {
    const heights = decodeTerrariumPng(terrariumPng(256, (px, py) => px - py / 4));
    expect(heights).toHaveLength(256 * 256);
    expect(heights[0]).toBe(0);
    expect(heights[3]).toBe(3);
    expect(heights[256 * 2 + 1]).toBe(0.5);
  });

  describe("with a non-tile image", () => {
    it("rejects it", () => {
      expect(() => decodeTerrariumPng(terrariumPng(4, () => 0))).toThrow(/expected 256×256/);
    });
  });
});

describe("tilesCovering", () => {
  it("lists every z15 tile of the bbox", () => {
    const [px, py] = worldPixel({ lat: 51.5, lon: -0.12 }, 15);
    const tile = { x: Math.floor(px / 256), y: Math.floor(py / 256) };
    const tiles = tilesCovering({ south: 51.499, west: -0.121, north: 51.501, east: -0.119 }, 15);
    expect(tiles).toContainEqual(tile);
    expect(tiles.length).toBeLessThanOrEqual(4);
  });
});

describe("createElevationSource", () => {
  const tiles = new Map([
    ["0/0", new Float32Array(256 * 256).map((_, i) => i % 256)],
    ["1/0", new Float32Array(256 * 256).map((_, i) => 256 + (i % 256))],
  ]);
  const source = createElevationSource(tiles, 1);
  const at = (px: number, py: number) => {
    const lon = (px / 512) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / 512))) * 180) / Math.PI;
    return source({ lat, lon });
  };

  it("interpolates between pixel centres", () => {
    expect(at(10.5, 100.5)).toBeCloseTo(10, 3);
    expect(at(11, 100.5)).toBeCloseTo(10.5, 3);
  });

  it("interpolates across a tile seam", () => {
    expect(at(256, 100.5)).toBeCloseTo(255.5, 3);
  });

  describe("outside the loaded tiles", () => {
    it("fails loudly", () => {
      expect(() => at(10, 300)).toThrow(/not loaded/);
    });
  });
});
