import { describe, expect, it } from "vitest";
import { Color, Vector3 } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { roofEnvelope, type Edge, type SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import { gableCopings, type Gable } from "./gables.ts";

const ring: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 8],
  [0, 8],
];
const edge: Edge = { kind: "party", source: 0, street: false, low: 0, high: 0 };
const slice: SliceEnvelope = {
  id: 0,
  building: 0,
  owner: "city",
  ring,
  edges: ring.map(() => edge),
  foot: -0.3,
  start: 0,
  grid: { origin: 0, ground: 0, storey: 3.5, rows: 2 },
  attic: 0,
  wallTop: 10,
  roof: { ...roofEnvelope(ring, new Set(), "flat", 10, 10), heightAt: () => undefined },
};
const gable: Gable = {
  edge: 0,
  rake: [
    [[0, 0], 10],
    [[4, 3], 14],
    [[6, 3], 14],
    [[10, 0], 10],
  ],
  outward: [0, -1],
  stone: new Color("#ccc"),
};

const covered = (hiddenTo: number): Stretch => ({
  from: 0,
  to: 1,
  contact: { kind: "solid", sibling: false },
  hiddenTo,
  clearance: 0.1,
});

function faceNormals(hiddenTo: number): Vector3[] {
  const edges: EdgeExposure[] = ring.map(() => ({ length: 10, stretches: [covered(hiddenTo)] }));
  const [geometry] = gableCopings(slice, [gable], edges, [slice]);
  const position = geometry!.getAttribute("position");
  const corner = (k: number) => new Vector3().fromBufferAttribute(position, k);
  return Array.from({ length: position.count / 3 }, (_, t) => {
    const [a, b, c] = [corner(3 * t), corner(3 * t + 1), corner(3 * t + 2)];
    return b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  });
}

describe("gableCopings", () => {
  describe("when a neighbour hides the lower rake", () => {
    it("caps both open ends", () => {
      const ends = faceNormals(12).filter((n) => Math.abs(n.x) > 0.99);
      expect(ends.map((n) => Math.sign(n.x)).sort()).toEqual([-1, -1, 1, 1]);
    });
  });

  describe("when the whole rake is coped", () => {
    it("adds no end caps", () => {
      expect(faceNormals(-Infinity).filter((n) => Math.abs(n.x) > 0.99)).toEqual([]);
    });
  });
});
