import { describe, expect, it } from "vitest";
import { contactSheet, difference, resize, type Image } from "./imageDiff.ts";

function image(width: number, height: number, paint: (x: number, y: number) => number[]): Image {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  }
  return { width, height, data };
}

const black = (width = 4, height = 4) => image(width, height, () => [0, 0, 0, 255]);

describe("difference", () => {
  describe("with identical images", () => {
    it("is zero", () => {
      expect(difference(black(), black())).toEqual({ rmse: 0, changedShare: 0 });
    });
  });

  it("measures RMSE on a 0-1 scale", () => {
    const white = image(4, 4, () => [255, 255, 255, 255]);
    expect(difference(black(), white)).toEqual({ rmse: 1, changedShare: 1 });
  });

  it("counts a pixel changed in one channel", () => {
    const dotted = image(4, 4, (x, y) => [x === 0 && y === 0 ? 51 : 0, 0, 0, 255]);
    const { rmse, changedShare } = difference(black(), dotted);
    expect(changedShare).toBe(1 / 16);
    expect(rmse).toBeCloseTo(Math.sqrt(51 ** 2 / 48) / 255);
  });

  it("ignores a wobble of three levels", () => {
    const noisy = image(4, 4, () => [3, 0, 0, 255]);
    expect(difference(black(), noisy).changedShare).toBe(0);
  });

  it("ignores alpha", () => {
    const clear = image(4, 4, () => [0, 0, 0, 0]);
    expect(difference(black(), clear).changedShare).toBe(0);
  });

  describe("with different sizes", () => {
    it("throws", () => {
      expect(() => difference(black(4, 4), black(4, 2))).toThrow("sizes differ: 4×4 vs 4×2");
    });
  });
});

describe("resize", () => {
  it("samples the nearest pixel", () => {
    const halves = image(4, 2, (x) => [x < 2 ? 255 : 0, 0, 0, 255]);
    expect([...resize(halves, 2, 1).data]).toEqual([255, 0, 0, 255, 0, 0, 0, 255]);
  });

  describe("with an empty target", () => {
    it("throws", () => {
      expect(() => resize(black(), 0, 2)).toThrow("cannot resize");
    });
  });
});

describe("contactSheet", () => {
  it("lays panels side by side", () => {
    const red = image(4, 4, () => [255, 0, 0, 255]);
    const sheet = contactSheet([black(), red], 2, 2);
    expect([sheet.width, sheet.height]).toEqual([4, 2]);
    expect([...sheet.data.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...sheet.data.subarray(8, 12)]).toEqual([255, 0, 0, 255]);
  });

  describe("without a panel", () => {
    it("leaves its slot grey", () => {
      const sheet = contactSheet([undefined, black()], 2, 2);
      expect([...sheet.data.subarray(0, 4)]).toEqual([64, 64, 64, 255]);
    });
  });
});
