import { describe, expect, it } from "vitest";
import {
  cityFrame,
  followFrame,
  LOOK_AHEAD,
  nextMinimapMode,
  toFramePoint,
} from "./minimapMode.ts";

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
  describe("when heading east", () => {
    it("looks ahead by 30% of the radius", () => {
      expect(followFrame([100, 200], 0, 600, 300)).toEqual({
        centre: [190, 200],
        metresPerPixel: 2,
        width: 300,
        height: 300,
      });
    });

    it("draws the cab 45px west of the middle", () => {
      const frame = followFrame([100, 200], 0, 600, 300);
      expect(toFramePoint(frame, [100, 200])).toEqual([105, 150]);
    });
  });

  describe("when heading north", () => {
    it("looks north, cab below centre", () => {
      const frame = followFrame([100, 200], Math.PI / 2, 600, 300);
      expect(frame.centre[0]).toBeCloseTo(100);
      expect(frame.centre[1]).toBeCloseTo(290);
      const [x, y] = toFramePoint(frame, [100, 200]);
      expect(x).toBeCloseTo(150);
      expect(y).toBeCloseTo(195);
    });
  });

  describe("when heading is arbitrary", () => {
    it("keeps the cab at a fixed offset", () => {
      const frame = followFrame([100, 200], 2.2, 600, 300);
      const [x, y] = toFramePoint(frame, [100, 200]);
      expect(Math.hypot(x - 150, y - 150)).toBeCloseTo((LOOK_AHEAD * 300) / 2);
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
