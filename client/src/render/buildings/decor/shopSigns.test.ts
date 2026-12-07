import { describe, expect, it } from "vitest";
import { fasciaSpans } from "./shopSigns.ts";

const shop = { variant: 0, form: 2, awningReach: 1 };

describe("fasciaSpans", () => {
  describe("with neighbouring shop bays", () => {
    it("merges them into one span", () => {
      expect(fasciaSpans([[undefined, shop, shop, undefined]])).toEqual([[[0.25, 0.75]]]);
    });
  });

  describe("with a window bay between shops", () => {
    it("keeps two spans", () => {
      expect(fasciaSpans([[shop, undefined, shop, undefined]])).toEqual([
        [
          [0, 0.25],
          [0.5, 0.75],
        ],
      ]);
    });
  });

  describe("without shops on a wall", () => {
    it("gives no span", () => {
      expect(fasciaSpans([[], [undefined]])).toEqual([[], []]);
    });
  });
});
