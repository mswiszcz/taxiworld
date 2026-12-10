import { describe, expect, it } from "vitest";
import { BRIDGE_MIN_DIP, demoteFlatBridges } from "./bridges.ts";
import type { Road } from "./city.ts";
import { CollisionWorld, type HeightAt } from "./physics.ts";

const span = (kind: Road["kind"] = "minor"): Road => ({
  kind,
  width: 8,
  bridge: true,
  points: [
    [-20, 0],
    [20, 0],
  ],
});

const street: Road = {
  kind: "minor",
  width: 8,
  bridge: false,
  points: [
    [-20, 30],
    [20, 30],
  ],
};

const dip =
  (depth: number): HeightAt =>
  (x) =>
    Math.abs(x) < 12 ? -depth : 0;

const flat: HeightAt = () => 0;

describe("demoteFlatBridges", () => {
  it("demotes a bridge over flat ground", () => {
    expect(demoteFlatBridges([span()], flat)[0]!.bridge).toBe(false);
  });

  it("keeps a bridge over a 3 m dip", () => {
    expect(demoteFlatBridges([span()], dip(3))[0]!.bridge).toBe(true);
  });

  it("demotes a dip exactly at the threshold", () => {
    expect(demoteFlatBridges([span()], dip(BRIDGE_MIN_DIP))[0]!.bridge).toBe(false);
  });

  it("keeps a dip just past the threshold", () => {
    expect(demoteFlatBridges([span()], dip(BRIDGE_MIN_DIP + 0.1))[0]!.bridge).toBe(true);
  });

  it("keeps the road's kind when demoting", () => {
    expect(demoteFlatBridges([span("pedestrian")], flat)[0]).toMatchObject({
      kind: "pedestrian",
      bridge: false,
    });
  });

  it("leaves non-bridge roads untouched", () => {
    expect(demoteFlatBridges([street, span()], dip(3))[0]).toBe(street);
  });

  it("keeps a cantilevered bridge even over flat ground", () => {
    const halfBridge: Road = { ...span("pedestrian"), parapets: false, cantilever: "end" };
    expect(demoteFlatBridges([halfBridge], flat)[0]!.bridge).toBe(true);
  });

  describe("with uneven banks", () => {
    const ramp: HeightAt = (x) => (x + 40) * 0.05;

    it("measures the dip from the bank line", () => {
      expect(demoteFlatBridges([span()], ramp)[0]!.bridge).toBe(false);
    });
  });

  describe("when the world is built from it", () => {
    const world = (roads: Road[]): CollisionWorld =>
      new CollisionWorld({
        bounds: { minX: -100, minY: -100, maxX: 100, maxY: 100 },
        buildings: [],
        areas: [],
        roads,
      });

    it("drives on terrain over a demoted road", () => {
      const raised = world([span()]);
      const demoted = world(demoteFlatBridges([span()], flat));
      expect(raised.groundHeight(0, 0)).toBeGreaterThan(raised.terrainHeight(0, 0));
      expect(demoted.groundHeight(0, 0)).toBe(demoted.terrainHeight(0, 0));
    });
  });
});
