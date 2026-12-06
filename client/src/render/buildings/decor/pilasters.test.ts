import { Color } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { roofEnvelope, type Edge, type SliceEnvelope } from "../envelope.ts";
import type { Joint } from "../plots.ts";
import type { Quad } from "../quads.ts";
import { pilasterQuads } from "./pilasters.ts";
import type { ShopBay, ShopFrontage } from "./shopLayout.ts";

const edge: Edge = { kind: "open", source: 0, street: true, low: 0, high: 0 };
const trim = new Color("#F6EBD2");

function slice(ring: Vec2[], ground: 0 | 4.2): SliceEnvelope {
  return {
    id: 0,
    building: 0,
    owner: "city",
    ring,
    edges: ring.map(() => edge),
    foot: -0.3,
    start: 0,
    grid: { origin: 0, ground, storey: 3.5, rows: 3 },
    attic: 0.6,
    wallTop: 15,
    roof: roofEnvelope(ring, new Set(), "flat", 15, 15),
  };
}

const box: Vec2[] = [
  [0, 0],
  [24, 0],
  [24, 10],
  [0, 10],
];

const bent = (degrees: number): Vec2[] => {
  const turn = (degrees * Math.PI) / 180;
  const knee: Vec2 = [24 + 24 * Math.cos(turn), 24 * Math.sin(turn)];
  return [
    [0, 0],
    [24, 0],
    knee,
    [knee[0] - 10 * Math.sin(turn), knee[1] + 10 * Math.cos(turn)],
    [0, 10],
  ];
};

const shop = {} as ShopBay;
const lowest = (quads: Quad[]) =>
  Math.min(...quads.flatMap(({ corners }) => corners.map(([, h]) => h)));
const plan = (quads: Quad[]): Vec2[] =>
  quads.flatMap(({ corners }) => corners.map(([x, , z]): Vec2 => [x, -z]));

describe("pilasterQuads", () => {
  const joint: Joint = { edge: 0, at: 0.5 };

  describe("between shop bays", () => {
    it("starts above the shelf", () => {
      const shops: ShopFrontage[] = [[undefined, undefined, shop, shop, undefined, undefined]];
      expect(lowest(pilasterQuads(slice(box, 4.2), [joint], shops, trim))).toBeGreaterThan(4.2);
    });
  });

  describe("without a shop beside the joint", () => {
    it("starts at the facade base", () => {
      const shops: ShopFrontage[] = [[shop, undefined, undefined, undefined, undefined, shop]];
      expect(lowest(pilasterQuads(slice(box, 4.2), [joint], shops, trim))).toBe(0);
    });
  });

  const out = (point: Vec2, from: Vec2, to: Vec2) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    return ((point[0] - from[0]) * dy - (point[1] - from[1]) * dx) / Math.hypot(dx, dy);
  };

  for (const degrees of [15, -15]) {
    describe(`on a ${degrees > 0 ? "convex" : "concave"} bend`, () => {
      const ring = bent(degrees);
      const points = plan(pilasterQuads(slice(ring, 0), [{ edge: 0, at: 1 }], [], trim));
      const first = points.map((p) => out(p, ring[0]!, ring[1]!));
      const second = points.map((p) => out(p, ring[1]!, ring[2]!));

      it("never cuts into the walls", () => {
        points.forEach((_, k) => {
          const [a, b] = [first[k]!, second[k]!];
          const outside = degrees > 0 ? Math.max(a, b) : Math.min(a, b);
          expect(outside).toBeGreaterThan(-1e-6);
        });
      });

      it("faces both walls at the pilaster depth", () => {
        const at = (offsets: number[]) =>
          offsets.filter((offset) => Math.abs(offset - 0.15) < 1e-6).length;
        expect(at(first)).toBeGreaterThanOrEqual(2);
        expect(at(second)).toBeGreaterThanOrEqual(2);
      });
    });
  }
});
