import { describe, expect, it } from "vitest";
import { meetsTargets, shares, type Counts } from "./targets.ts";

const full: Counts = { people: 8, trees: 2, vehicles: 1, accents: 1 };

describe("meetsTargets", () => {
  it("passes a frame at every threshold", () => {
    expect(meetsTargets(full)).toEqual({
      people: true,
      trees: true,
      vehicles: true,
      accents: true,
      all: true,
    });
  });

  it("fails only the short count", () => {
    const met = meetsTargets({ ...full, people: 7 });
    expect(met.people).toBe(false);
    expect(met.trees).toBe(true);
    expect(met.all).toBe(false);
  });

  it("fails an empty frame everywhere", () => {
    const met = meetsTargets({ people: 0, trees: 0, vehicles: 0, accents: 0 });
    expect(Object.values(met)).toEqual([false, false, false, false, false]);
  });
});

describe("shares", () => {
  it("is zero without frames", () => {
    expect(shares([]).all).toBe(0);
  });

  it("counts the frames meeting each target", () => {
    const frames = [full, { ...full, vehicles: 0 }, { ...full, trees: 1 }, full];
    const result = shares(frames);
    expect(result.vehicles).toBe(0.75);
    expect(result.trees).toBe(0.75);
    expect(result.all).toBe(0.5);
  });
});
