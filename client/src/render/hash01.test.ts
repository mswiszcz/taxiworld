import { describe, expect, it } from "vitest";
import { hash01 } from "./hash01.ts";

describe("hash01", () => {
  it("stays in the unit range", () => {
    for (let i = 0; i < 200; i++) {
      const value = hash01(i, i * 7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("repeats for the same pair", () => {
    expect(hash01(3, 9)).toBe(hash01(3, 9));
  });

  it("differs between pairs", () => {
    expect(hash01(3, 9)).not.toBe(hash01(9, 3));
  });
});
