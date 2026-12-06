import { describe, expect, it } from "vitest";
import { MAX_CAR_RADIUS } from "./physics.ts";
import { CAR_IDS, CARS, type CarId } from "./roster.ts";
import { performanceIndex } from "./tuning.ts";

const FREE = CAR_IDS.filter((id) => CARS[id].price === 0);
const PAID = CAR_IDS.filter((id) => CARS[id].price > 0);

const indexOf = (id: CarId) => performanceIndex(CARS[id]);

describe("when the roster is priced", () => {
  it("no paid cab beats the best free cab", () => {
    expect(Math.max(...PAID.map(indexOf))).toBeLessThanOrEqual(Math.max(...FREE.map(indexOf)));
  });

  it("no paid cab is below the worst free cab", () => {
    expect(Math.min(...PAID.map(indexOf))).toBeGreaterThanOrEqual(Math.min(...FREE.map(indexOf)));
  });
});

describe("when the roster is on the road", () => {
  it("no cab is wider than the physics allows", () => {
    expect(Math.max(...CAR_IDS.map((id) => CARS[id].radius))).toBeLessThanOrEqual(MAX_CAR_RADIUS);
  });
});
