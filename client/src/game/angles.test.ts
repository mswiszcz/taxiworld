import { describe, expect, it } from "vitest";
import { approachAngle } from "./angles.ts";

describe("approachAngle", () => {
  it("eases toward the target", () => {
    const next = approachAngle(0, 1, 5, 0.1);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(1);
  });

  it("turns the short way round", () => {
    expect(approachAngle(3, -3, 5, 0.1)).toBeGreaterThan(3);
  });

  describe("with a long step", () => {
    it("settles on the target", () => {
      expect(approachAngle(0, 1, 5, 10)).toBeCloseTo(1);
    });
  });
});
