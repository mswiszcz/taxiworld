import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { bayEdge, edgeLayout } from "../../facadeAtlas.ts";
import { fasciaSpans } from "./shopSigns.ts";

const shop = { variant: 0, form: 2, awningReach: 1 };
const RING: Vec2[] = [
  [0, 0],
  [16, 0],
  [16, 10],
  [0, 10],
];
const edge = (k: number) => bayEdge(edgeLayout(RING, 0), k);

describe("fasciaSpans", () => {
  describe("with neighbouring shop bays", () => {
    it("merges them into one span", () => {
      expect(fasciaSpans(RING, [[undefined, shop, shop, undefined]])).toEqual([
        [[edge(1), edge(3)]],
      ]);
    });
  });

  describe("with a window bay between shops", () => {
    it("keeps two spans", () => {
      expect(fasciaSpans(RING, [[shop, undefined, shop, undefined]])).toEqual([
        [
          [edge(0), edge(1)],
          [edge(2), edge(3)],
        ],
      ]);
    });
  });

  describe("without shops on a wall", () => {
    it("gives no span", () => {
      expect(fasciaSpans(RING, [[], [undefined]])).toEqual([[], []]);
    });
  });
});
