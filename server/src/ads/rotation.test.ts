import type { AdSlot } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { assignAds, changedAds, type CreativeCatalog } from "./rotation.ts";

function slot(id: number, kind: AdSlot["kind"]): AdSlot {
  return { id, kind, position: [0, 0], heading: 0 };
}

const TWO_CREATIVES: CreativeCatalog = {
  billboard: ["b-1", "b-2"],
  post: ["p-1", "p-2"],
  wall: ["w-1", "w-2"],
};

describe("assignAds", () => {
  describe("when slots are given", () => {
    it("returns one assignment per slot in slot order", () => {
      const slots = [slot(7, "post"), slot(2, "billboard"), slot(5, "wall")];
      const assignments = assignAds(slots, TWO_CREATIVES, 0);
      expect(assignments.map(([slotId]) => slotId)).toEqual([7, 2, 5]);
    });

    it("picks creatives of the slot's own kind", () => {
      const assignments = assignAds([slot(0, "billboard"), slot(0, "wall")], TWO_CREATIVES, 0);
      expect(assignments).toEqual([
        [0, "b-1"],
        [0, "w-1"],
      ]);
    });

    it("omits slots whose kind has no creatives", () => {
      const catalog: CreativeCatalog = { ...TWO_CREATIVES, post: [] };
      const assignments = assignAds([slot(1, "post"), slot(2, "billboard")], catalog, 0);
      expect(assignments).toEqual([[2, "b-1"]]);
    });
  });

  describe("when the round advances", () => {
    it("changes every slot with two creatives", () => {
      const slots = [slot(0, "billboard"), slot(1, "billboard"), slot(2, "billboard")];
      const before = assignAds(slots, TWO_CREATIVES, 4);
      const after = assignAds(slots, TWO_CREATIVES, 5);
      for (const [index, [, creativeId]] of before.entries()) {
        expect(after[index]![1]).not.toBe(creativeId);
      }
    });

    it("gives neighbouring slots different creatives", () => {
      const slots = [slot(3, "post"), slot(4, "post")];
      const [first, second] = assignAds(slots, TWO_CREATIVES, 9);
      expect(first![1]).not.toBe(second![1]);
    });

    it("wraps around the creative list", () => {
      const slots = [slot(0, "billboard")];
      const first = assignAds(slots, TWO_CREATIVES, 0);
      const wrapped = assignAds(slots, TWO_CREATIVES, 2);
      expect(wrapped).toEqual(first);
    });
  });

  describe("when the round is negative", () => {
    it("picks a creative from the list", () => {
      const slots = [slot(0, "billboard")];
      const [assignment] = assignAds(slots, TWO_CREATIVES, -1);
      expect(TWO_CREATIVES.billboard).toContain(assignment![1]);
    });

    it("matches the equivalent positive round", () => {
      const slots = [slot(0, "billboard"), slot(1, "billboard")];
      expect(assignAds(slots, TWO_CREATIVES, -1)).toEqual(assignAds(slots, TWO_CREATIVES, 1));
    });
  });
});

describe("changedAds", () => {
  describe("when some slots keep their creative", () => {
    it("returns only the slots whose creative differs", () => {
      const previous: [number, string][] = [
        [0, "b-1"],
        [1, "b-2"],
      ];
      const next: [number, string][] = [
        [0, "b-1"],
        [1, "b-1"],
      ];
      expect(changedAds(previous, next)).toEqual([[1, "b-1"]]);
    });
  });

  describe("when a slot is new", () => {
    it("includes the slot", () => {
      expect(
        changedAds(
          [[0, "b-1"]],
          [
            [0, "b-1"],
            [5, "w-2"],
          ],
        ),
      ).toEqual([[5, "w-2"]]);
    });
  });

  describe("when a slot only existed before", () => {
    it("ignores the slot", () => {
      expect(
        changedAds(
          [
            [0, "b-1"],
            [9, "w-1"],
          ],
          [[0, "b-1"]],
        ),
      ).toEqual([]);
    });
  });

  describe("when next is in a different order", () => {
    it("keeps the order of next", () => {
      const previous: [number, string][] = [
        [0, "b-1"],
        [1, "b-1"],
      ];
      const next: [number, string][] = [
        [1, "b-2"],
        [0, "b-2"],
      ];
      expect(changedAds(previous, next)).toEqual([
        [1, "b-2"],
        [0, "b-2"],
      ]);
    });
  });
});
