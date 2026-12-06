import { describe, expect, it } from "vitest";
import { TAG_FULL_DISTANCE, TAG_HIDDEN_DISTANCE, tagOpacity } from "./screenSpace.ts";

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
