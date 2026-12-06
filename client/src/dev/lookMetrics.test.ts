import { describe, expect, it } from "vitest";
import {
  lookStats,
  luma,
  maskCover,
  probeColour,
  saturation,
  screenBox,
  topDown,
  type Frame,
} from "./lookMetrics.ts";

type Rgba = readonly [number, number, number, number?];

function frame(width: number, height: number, paint: (x: number, y: number) => Rgba): Frame {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = paint(x, y);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

const GREY = [128, 128, 128] as const;

describe("luma", () => {
  it("weights channels by Rec. 709", () => {
    expect(luma(0x87, 0x72, 0x95)).toBeCloseTo(0.474, 3);
  });

  it("spans 0 to 1", () => {
    expect(luma(0, 0, 0)).toBe(0);
    expect(luma(255, 255, 255)).toBeCloseTo(1);
  });
});

describe("saturation", () => {
  it("is HSV chroma over value", () => {
    expect(saturation(200, 100, 50)).toBeCloseTo(0.75);
  });

  describe("with black", () => {
    it("is zero", () => {
      expect(saturation(0, 0, 0)).toBe(0);
    });
  });
});

describe("lookStats", () => {
  it("reports a flat frame", () => {
    const stats = lookStats(frame(10, 10, () => GREY));
    expect(stats).toEqual({
      medianLuma: luma(...GREY),
      p95Luma: luma(...GREY),
      darkShare: 0,
      brightShare: 0,
      saturatedShare: 0,
    });
  });

  it("ignores the side bands and sky strip", () => {
    const outside = (x: number, y: number) => x < 10 || x >= 90 || y < 12;
    const stats = lookStats(frame(100, 100, (x, y) => (outside(x, y) ? [255, 0, 0] : GREY)));
    expect(stats.saturatedShare).toBe(0);
    expect(stats.brightShare).toBe(0);
  });

  it("counts darks, brights and colour", () => {
    const paint = (x: number): Rgba =>
      x < 20 ? [0, 0, 0] : x < 30 ? [255, 255, 255] : x < 60 ? [220, 40, 40] : GREY;
    const stats = lookStats(frame(100, 100, paint));
    expect(stats.darkShare).toBeCloseTo(10 / 80);
    expect(stats.brightShare).toBeCloseTo(10 / 80);
    expect(stats.saturatedShare).toBeCloseTo(30 / 80);
  });

  it("takes median and p95 of the crop", () => {
    const stats = lookStats(frame(100, 100, (x) => [x * 2, x * 2, x * 2]));
    expect(stats.medianLuma).toBeCloseTo(100 / 255);
    expect(stats.p95Luma).toBeCloseTo(172 / 255);
  });

  describe("with a frame too small to crop", () => {
    it("throws", () => {
      expect(() => lookStats(frame(1, 1, () => GREY))).toThrow("too small");
    });
  });
});

describe("screenBox", () => {
  it("bounds opaque pixels as fractions", () => {
    const mask = frame(100, 50, (x, y) => [
      0,
      0,
      0,
      x >= 20 && x < 40 && y >= 10 && y < 35 ? 255 : 0,
    ]);
    expect(screenBox(mask)).toEqual({ left: 0.2, top: 0.2, width: 0.2, height: 0.5 });
  });

  describe("without opaque pixels", () => {
    it("is undefined", () => {
      expect(screenBox(frame(4, 4, () => [255, 255, 255, 0]))).toBeUndefined();
    });
  });
});

describe("maskCover", () => {
  it("is the opaque share of the frame", () => {
    const mask = frame(10, 10, (x, y) => [0, 0, 0, x < 5 && y < 4 ? 1 : 0]);
    expect(maskCover(mask)).toBeCloseTo(0.2);
  });

  describe("without opaque pixels", () => {
    it("is zero", () => {
      expect(maskCover(frame(4, 4, () => [255, 255, 255, 0]))).toBe(0);
    });
  });
});

describe("topDown", () => {
  it("flips rows", () => {
    const bottomUp = frame(2, 3, (_, y) => [y, 0, 0]);
    const flipped = topDown(bottomUp);
    expect([flipped.data[0], flipped.data[8], flipped.data[16]]).toEqual([2, 1, 0]);
  });
});

describe("probeColour", () => {
  const reference = { width: 100, height: 50 };
  const split = frame(100, 50, (x) => (x < 50 ? [255, 0, 0] : [0, 0, 255]));

  it("averages the box", () => {
    expect(probeColour(split, [40, 10, 20, 10], reference)).toEqual({
      hex: "#800080",
      luma: luma(128, 0, 128),
    });
  });

  describe("with a larger frame", () => {
    it("scales the box", () => {
      const double = frame(200, 100, (x) => (x < 100 ? [255, 0, 0] : [0, 0, 255]));
      expect(probeColour(double, [0, 0, 50, 50], reference).hex).toBe("#FF0000");
    });
  });

  describe("with a box outside the frame", () => {
    it("throws", () => {
      expect(() => probeColour(split, [90, 40, 20, 20], reference)).toThrow("outside the frame");
    });
  });

  describe("with an empty box", () => {
    it("throws", () => {
      expect(() => probeColour(split, [10, 10, 0, 10], reference)).toThrow("outside the frame");
    });
  });
});
