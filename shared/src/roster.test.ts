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

type Stat =
  | "maxSpeed"
  | "acceleration"
  | "turnRate"
  | "driftGrip"
  | "grip"
  | "mass"
  | "radius"
  | "dashImpulse";

const strictly = (stat: Stat, sign: 1 | -1) =>
  CAR_IDS.filter((id) =>
    CAR_IDS.every((other) => other === id || sign * (CARS[id][stat] - CARS[other][stat]) > 0),
  );
const lowest = (stat: Stat) => strictly(stat, -1);
const highest = (stat: Stat) => strictly(stat, 1);

describe("with each cab's character", () => {
  it("the float is slowest and quickest off", () => {
    expect([...lowest("maxSpeed"), ...highest("acceleration")]).toEqual(["float", "float"]);
  });

  it("the tuk-tuk turns tightest and is light", () => {
    const fourWheeled = CAR_IDS.filter((id) => id !== "ebike" && id !== "tuktuk");
    expect(highest("turnRate")).toEqual(["tuktuk"]);
    expect(fourWheeled.every((id) => CARS.tuktuk.mass < CARS[id].mass)).toBe(true);
    expect(fourWheeled.every((id) => CARS.tuktuk.radius < CARS[id].radius)).toBe(true);
  });

  it("the van holds a drift best", () => {
    expect(highest("driftGrip")).toEqual(["icecream"]);
  });

  it("the bike is lightest and narrowest", () => {
    expect([...lowest("mass"), ...lowest("radius")]).toEqual(["ebike", "ebike"]);
  });

  it("the cabrio grips best", () => {
    expect(highest("grip")).toEqual(["cabrio"]);
  });

  it("the limo corners least and is widest", () => {
    expect(lowest("turnRate")).toEqual(["limo"]);
    expect(highest("radius")).toEqual(["limo"]);
    expect(CARS.limo.radius).toBe(MAX_CAR_RADIUS);
  });

  it("the pickup is heaviest and hits hardest", () => {
    expect([...highest("mass"), ...highest("dashImpulse"), ...lowest("acceleration")]).toEqual([
      "pickup",
      "pickup",
      "pickup",
    ]);
  });
});
