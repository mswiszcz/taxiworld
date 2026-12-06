import { describe, expect, it } from "vitest";
import { scrollCue } from "./modalLayer.ts";

describe("scrollCue", () => {
  describe("when everything fits", () => {
    it("shows no cue", () => {
      expect(scrollCue(0, 200, 200)).toBeUndefined();
    });
  });

  it("points below at the top", () => {
    expect(scrollCue(0, 320, 116)).toBe("below");
  });

  it("points both ways in the middle", () => {
    expect(scrollCue(100, 320, 116)).toBe("both");
  });

  it("points above at the end", () => {
    expect(scrollCue(204, 320, 116)).toBe("above");
  });

  describe("with sub-pixel rounding", () => {
    it("treats 2 px as the end", () => {
      expect(scrollCue(1.5, 320, 317)).toBeUndefined();
    });
  });
});
