import { describe, expect, it } from "vitest";
import { ratingWindow } from "./fare.ts";

describe("ratingWindow", () => {
  it("is speedy early in the fare", () => {
    expect(ratingWindow(18, 20)).toBe("speedy");
  });

  it("is normal mid-fare", () => {
    expect(ratingWindow(6, 20)).toBe("normal");
  });

  it("is slow near the end", () => {
    expect(ratingWindow(1, 20)).toBe("slow");
  });

  describe("with exactly half the time left", () => {
    it("is normal", () => {
      expect(ratingWindow(10, 20)).toBe("normal");
    });
  });

  describe("with exactly a fifth left", () => {
    it("is slow", () => {
      expect(ratingWindow(4, 20)).toBe("slow");
    });
  });

  describe("without a time limit", () => {
    it("reads as slow", () => {
      expect(ratingWindow(0, 0)).toBe("slow");
    });
  });
});
