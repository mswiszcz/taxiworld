import { describe, expect, it } from "vitest";
import { cityFrame, followFrame, nextMinimapMode, toFramePoint } from "./minimapMode.ts";

const bounds = { minX: -1000, minY: -500, maxX: 1000, maxY: 500 };

describe("nextMinimapMode", () => {
  describe("when the mode is small", () => {
    it("steps to medium", () => {
      expect(nextMinimapMode("small")).toBe("medium");
    });
  });

  describe("when the mode is overlay", () => {
    it("wraps to small", () => {
      expect(nextMinimapMode("overlay")).toBe("small");
    });
  });
});

describe("followFrame", () => {
  it("centres on the cab at the view scale", () => {
    expect(followFrame([100, 200], 600, 300)).toEqual({
      centre: [100, 200],
      metresPerPixel: 2,
      width: 300,
      height: 300,
    });
  });
});

describe("cityFrame", () => {
  it("when wide fits the width", () => {
    const frame = cityFrame(bounds, 1040, 540, 20);
    expect(frame.centre).toEqual([0, 0]);
    expect(frame.metresPerPixel).toBe(2);
  });

  it("when tall fits the width of the city", () => {
    const frame = cityFrame(bounds, 540, 1040, 20);
    expect(frame.metresPerPixel).toBe(4);
    expect(toFramePoint(frame, [-1000, 500])).toEqual([20, 395]);
  });

  it("when frame is tiny clamps usable size to one pixel", () => {
    expect(cityFrame(bounds, 30, 30, 20).metresPerPixel).toBe(2000);
  });

  it("when city has no extent uses one metre per pixel", () => {
    const point = { minX: 5, minY: 5, maxX: 5, maxY: 5 };
    expect(cityFrame(point, 100, 100, 10).metresPerPixel).toBe(1);
  });
});

describe("toFramePoint", () => {
  const frame = cityFrame(bounds, 1040, 540, 20);

  it("maps the centre to the middle", () => {
    expect(toFramePoint(frame, [0, 0])).toEqual([520, 270]);
  });

  it("maps the north-west corner to the top left", () => {
    expect(toFramePoint(frame, [-1000, 500])).toEqual([20, 20]);
  });

  it("maps the south-east corner to the bottom right", () => {
    expect(toFramePoint(frame, [1000, -500])).toEqual([1020, 520]);
  });
});
