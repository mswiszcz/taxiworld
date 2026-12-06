import { describe, expect, it } from "vitest";
import {
  cabFigureDetail,
  DETAIL_BAND,
  DETAIL_PIXELS,
  DetailLevels,
  projectedHeight,
  selectDetail,
} from "./detail.ts";

const BELOW = 1 - DETAIL_BAND;

describe("projectedHeight", () => {
  it("fills the viewport at the frustum height", () => {
    expect(projectedHeight(1, 90, 800, 2)).toBeCloseTo(800);
  });

  it("halves at twice the distance", () => {
    expect(projectedHeight(20, 50, 900, 1.75)).toBeCloseTo(projectedHeight(10, 50, 900, 1.75) / 2);
  });

  it("is not finite at zero distance", () => {
    expect(Number.isFinite(projectedHeight(0, 50, 900, 1.75))).toBe(false);
  });
});

describe("selectDetail", () => {
  describe("without a previous level", () => {
    it.each([
      [DETAIL_PIXELS.full, "full"],
      [DETAIL_PIXELS.full - 0.1, "cab"],
      [DETAIL_PIXELS.cab, "cab"],
      [DETAIL_PIXELS.cab - 0.1, "rival"],
      [DETAIL_PIXELS.rival, "rival"],
      [DETAIL_PIXELS.rival - 0.1, "none"],
      [0, "none"],
    ])("maps %f px to %s", (pixels, level) => {
      expect(selectDetail(pixels)).toBe(level);
    });
  });

  describe("when shrinking", () => {
    it.each([
      ["full", DETAIL_PIXELS.full * BELOW, "full"],
      ["full", DETAIL_PIXELS.full * BELOW - 0.1, "cab"],
      ["cab", DETAIL_PIXELS.cab * BELOW, "cab"],
      ["cab", DETAIL_PIXELS.cab * BELOW - 0.1, "rival"],
      ["rival", DETAIL_PIXELS.rival * BELOW, "rival"],
      ["rival", DETAIL_PIXELS.rival * BELOW - 0.1, "none"],
    ] as const)("holds %s inside the band (%f px → %s)", (previous, pixels, level) => {
      expect(selectDetail(pixels, previous)).toBe(level);
    });
  });

  describe("when growing", () => {
    it.each([
      ["none", DETAIL_PIXELS.rival - 0.1, "none"],
      ["rival", DETAIL_PIXELS.cab - 0.1, "rival"],
      ["cab", DETAIL_PIXELS.full - 0.1, "cab"],
      ["cab", DETAIL_PIXELS.full, "full"],
      ["none", DETAIL_PIXELS.full, "full"],
    ] as const)("needs the full threshold (%s, %f px → %s)", (previous, pixels, level) => {
      expect(selectDetail(pixels, previous)).toBe(level);
    });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "draws nothing for %f",
    (pixels) => {
      expect(selectDetail(pixels, "full")).toBe("none");
    },
  );
});

describe("cabFigureDetail", () => {
  it("goes full when large", () => {
    expect(cabFigureDetail(DETAIL_PIXELS.full, "cab")).toBe("full");
  });

  it("holds full inside the band", () => {
    expect(cabFigureDetail(DETAIL_PIXELS.full * BELOW, "full")).toBe("full");
  });

  it.each([0, DETAIL_PIXELS.rival - 1, Number.NaN])("never hides the driver (%f px)", (pixels) => {
    expect(cabFigureDetail(pixels, "full")).toBe("cab");
  });
});

describe("DetailLevels", () => {
  it("holds each figure's level", () => {
    const levels = new DetailLevels<number>();
    levels.level(1, DETAIL_PIXELS.cab);
    levels.level(2, DETAIL_PIXELS.rival);
    const inBand = DETAIL_PIXELS.cab * BELOW;
    expect([levels.level(1, inBand), levels.level(2, inBand)]).toEqual(["cab", "rival"]);
  });

  describe("when a figure is forgotten", () => {
    it("starts it afresh", () => {
      const levels = new DetailLevels<number>();
      levels.level(1, DETAIL_PIXELS.cab);
      levels.forget(1);
      expect(levels.level(1, DETAIL_PIXELS.cab * BELOW)).toBe("rival");
    });
  });

  describe("when a figure drops to none", () => {
    it("needs the full threshold back", () => {
      const levels = new DetailLevels<number>();
      levels.level(1, DETAIL_PIXELS.rival);
      levels.level(1, 0);
      expect(levels.level(1, DETAIL_PIXELS.rival * BELOW)).toBe("none");
    });
  });
});
