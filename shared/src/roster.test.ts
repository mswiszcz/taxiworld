import { describe, expect, it } from "vitest";
import { MAX_CAR_RADIUS } from "./physics.ts";
import { CAR_IDS, CAB_PERK_IDS, CARS, type CarId } from "./roster.ts";
import { performanceIndex } from "./tuning.ts";

const FREE = CAR_IDS.filter((id) => CARS[id].price === 0);
const PAID = CAR_IDS.filter((id) => CARS[id].price > 0);

const indexOf = (id: CarId) => performanceIndex(CARS[id]);

describe("when the roster is priced", () => {
  it("gives every paid cab a modest performance upgrade over the best free starter", () => {
    const bestFree = Math.max(...FREE.map(indexOf));
    expect(Math.min(...PAID.map(indexOf))).toBeGreaterThan(bestFree);
  });

  it("keeps paid cabs within an 8.5% fair ceiling above the best free starter", () => {
    const bestFree = Math.max(...FREE.map(indexOf));
    expect(Math.max(...PAID.map(indexOf))).toBeLessThanOrEqual(bestFree * 1.085);
  });

  it("gives every paid cab a unique signature perk and none to free starters", () => {
    for (const id of FREE) expect(CARS[id].perk).toBeUndefined();
    const perkIds = PAID.map((id) => CARS[id].perk?.id);
    expect(new Set(perkIds).size).toBe(PAID.length);
    for (const id of perkIds) expect(CAB_PERK_IDS).toContain(id);
  });
});

describe("when the roster is on the road", () => {
  it("no cab is wider than the physics allows", () => {
    expect(Math.max(...CAR_IDS.map((id) => CARS[id].radius))).toBeLessThanOrEqual(MAX_CAR_RADIUS);
  });
});

type Stat =
  | "maxSpeed"
  | "reverseSpeed"
  | "acceleration"
  | "turnRate"
  | "driftGrip"
  | "grip"
  | "braking"
  | "mass"
  | "radius"
  | "nitroThrust";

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

  it("the tuk-tuk is lightest, turns tightest, and reverses fastest", () => {
    expect([
      ...lowest("mass"),
      ...lowest("radius"),
      ...highest("turnRate"),
      ...highest("reverseSpeed"),
    ]).toEqual(["tuktuk", "tuktuk", "tuktuk", "tuktuk"]);
  });

  it("the van holds a drift best", () => {
    expect(highest("driftGrip")).toEqual(["icecream"]);
  });

  it("the electric car stops hardest", () => {
    expect(highest("braking")).toEqual(["ecar"]);
  });

  it("the cabrio grips best", () => {
    expect(highest("grip")).toEqual(["cabrio"]);
  });

  it("the limo is fastest, corners least, and is widest", () => {
    expect(highest("maxSpeed")).toEqual(["limo"]);
    expect(lowest("turnRate")).toEqual(["limo"]);
    expect(highest("radius")).toEqual(["limo"]);
    expect(CARS.limo.radius).toBe(MAX_CAR_RADIUS);
  });

  it("the pickup is heaviest and hits hardest", () => {
    expect([...highest("mass"), ...highest("nitroThrust"), ...lowest("acceleration")]).toEqual([
      "pickup",
      "pickup",
      "pickup",
    ]);
  });
});
