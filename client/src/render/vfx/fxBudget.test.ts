import { describe, expect, it } from "vitest";
import { coverageScale, lodShare, projectedShare } from "./fxBudget.ts";

describe("lodShare", () => {
  const bands = [
    { within: 30, share: 1 },
    { within: 60, share: 0.5 },
  ];

  it("gives full detail up close", () => {
    expect(lodShare(10, bands)).toBe(1);
  });

  it("includes the edge of a band", () => {
    expect(lodShare(30, bands)).toBe(1);
  });

  it("thins in the next band", () => {
    expect(lodShare(45, bands)).toBe(0.5);
  });

  it("drops out beyond the last band", () => {
    expect(lodShare(61, bands)).toBe(0);
  });

  it("drops out without bands", () => {
    expect(lodShare(0, [])).toBe(0);
  });
});

describe("projectedShare", () => {
  const tanHalf = Math.tan((50 * Math.PI) / 360);

  it("shrinks with the square of distance", () => {
    const near = projectedShare(1, 5, tanHalf, 1.6);
    const far = projectedShare(1, 10, tanHalf, 1.6);
    expect(near / far).toBeCloseTo(4);
  });

  it("covers the view when the disc fills it", () => {
    const distance = 2;
    const radius = Math.sqrt((1.6 * (2 * distance * tanHalf) ** 2) / Math.PI);
    expect(projectedShare(radius, distance, tanHalf, 1.6)).toBeCloseTo(1);
  });

  it("covers everything when at the eye", () => {
    expect(projectedShare(0.5, 0, tanHalf, 1.6)).toBe(1);
  });
});

describe("coverageScale", () => {
  it("leaves clumps alone under the cap", () => {
    expect(coverageScale(0.2, 0.3)).toBe(1);
  });

  it("brings the area down to the cap", () => {
    const scale = coverageScale(0.6, 0.3);
    expect(scale * scale * 0.6).toBeCloseTo(0.3);
  });

  it("copes with nothing covered", () => {
    expect(coverageScale(0, 0.3)).toBe(1);
  });
});
