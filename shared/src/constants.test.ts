import { describe, expect, it } from "vitest";
import { nextLicenceGrade } from "./constants.ts";

describe("nextLicenceGrade", () => {
  it("returns D with full gap at £0", () => {
    expect(nextLicenceGrade(0)).toEqual({ grade: "D", remaining: 75, floor: 0, target: 75 });
  });

  it("computes remaining pounds for intermediate grades", () => {
    expect(nextLicenceGrade(110)).toEqual({ grade: "C", remaining: 40, floor: 75, target: 150 });
    expect(nextLicenceGrade(358.25)).toEqual({
      grade: "A",
      remaining: 41.75,
      floor: 275,
      target: 400,
    });
  });

  it("returns null once grade S is reached", () => {
    expect(nextLicenceGrade(600)).toBeNull();
    expect(nextLicenceGrade(950)).toBeNull();
  });
});
