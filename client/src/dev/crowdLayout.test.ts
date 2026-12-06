import { mulberry32 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { placeCrowd } from "./crowdLayout.ts";

describe("placeCrowd", () => {
  it.each([60, 100, 160])("places exactly %i figures", (count) => {
    expect(placeCrowd(count, 60, mulberry32(1))).toHaveLength(count);
  });

  it("keeps every figure inside the field", () => {
    for (const { x, z } of placeCrowd(160, 60, mulberry32(7))) {
      expect(Math.abs(x)).toBeLessThanOrEqual(30);
      expect(Math.abs(z)).toBeLessThanOrEqual(30);
    }
  });

  it("keeps figures apart", () => {
    const crowd = placeCrowd(160, 60, mulberry32(3));
    let closest = Infinity;
    crowd.forEach((a, i) =>
      crowd
        .slice(i + 1)
        .forEach((b) => (closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z)))),
    );
    expect(closest).toBeGreaterThan(1.2);
  });

  it("is deterministic for a seed", () => {
    expect(placeCrowd(60, 60, mulberry32(5))).toEqual(placeCrowd(60, 60, mulberry32(5)));
  });

  it("uses both clips and a phase within 0..1", () => {
    const crowd = placeCrowd(100, 60, mulberry32(9));
    expect(new Set(crowd.map((figure) => figure.clip))).toEqual(new Set([0, 1]));
    for (const { phase } of crowd) expect(phase).toBeGreaterThanOrEqual(0);
    for (const { phase } of crowd) expect(phase).toBeLessThan(1);
  });

  it("rejects a non-positive-integer count", () => {
    expect(() => placeCrowd(0, 60, mulberry32(1))).toThrow(/positive integer/);
    expect(() => placeCrowd(2.5, 60, mulberry32(1))).toThrow(/positive integer/);
  });
});
