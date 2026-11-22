import { describe, expect, it } from "vitest";
import { TAG_FULL_DISTANCE, TAG_HIDDEN_DISTANCE, edgePointer, tagOpacity } from "./screenSpace.ts";

describe("tagOpacity", () => {
  it("is opaque up close", () => {
    expect(tagOpacity(TAG_FULL_DISTANCE)).toBe(1);
  });

  it("fades with distance", () => {
    const halfway = (TAG_FULL_DISTANCE + TAG_HIDDEN_DISTANCE) / 2;
    expect(tagOpacity(halfway)).toBeCloseTo(0.5);
  });

  it("vanishes far away", () => {
    expect(tagOpacity(TAG_HIDDEN_DISTANCE + 50)).toBe(0);
  });
});

describe("edgePointer", () => {
  it("passes on-screen points through", () => {
    expect(edgePointer(0.5, -0.5, false)).toMatchObject({ onScreen: true, x: 0.75, y: 0.75 });
  });

  describe("when off to the right", () => {
    const pointer = edgePointer(3, 0, false);

    it("clamps to the right edge", () => {
      expect(pointer.onScreen).toBe(false);
      expect(pointer.x).toBeCloseTo(0.94);
      expect(pointer.y).toBeCloseTo(0.5);
    });

    it("points right", () => {
      expect(pointer.angle).toBeCloseTo(0);
    });
  });

  describe("when behind the camera", () => {
    it("mirrors to the opposite side", () => {
      const pointer = edgePointer(0.2, 0, true);
      expect(pointer.onScreen).toBe(false);
      expect(pointer.x).toBeLessThan(0.5);
    });

    it("drops to the bottom when dead behind", () => {
      expect(edgePointer(0, 0, true).y).toBeCloseTo(0.94);
    });
  });
});
