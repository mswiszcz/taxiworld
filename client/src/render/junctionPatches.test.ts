import { describe, expect, it } from "vitest";
import { pointInPolygon, type Road, type Vec2 } from "@taxiworld/shared";
import { junctionPatches } from "./junctionPatches.ts";

const road = (kind: Road["kind"], points: Vec2[], bridge = false): Road => ({
  kind,
  width: 8,
  bridge,
  points,
});

const corner = [
  road("minor", [
    [-50, 0],
    [0, 0],
  ]),
  road("major", [
    [0, 0],
    [0, 50],
  ]),
];

describe("junctionPatches", () => {
  it("fills the outer corner of a bend", () => {
    const [patch] = junctionPatches(corner);
    expect(pointInPolygon(1.5, -1.5, patch!.ring)).toBe(true);
  });

  it("takes the busiest road's kind", () => {
    expect(junctionPatches(corner)[0]!.kind).toBe("major");
  });

  it("identifies outer perimeter edges for junction kerbs", () => {
    const [patch] = junctionPatches(corner);
    expect(patch!.outerEdges.length).toBeGreaterThan(0);
    expect(
      patch!.outerEdges.some(([a, b]) => (a[0] > 0 && b[1] < 0) || (a[1] < 0 && b[0] > 0)),
    ).toBe(true);
  });

  describe("with a bridge", () => {
    it("adds no patch", () => {
      expect(junctionPatches([corner[0]!, { ...corner[1]!, bridge: true }])).toEqual([]);
    });
  });
});
