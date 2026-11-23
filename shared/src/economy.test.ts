import { describe, expect, it } from "vitest";
import type { LicenceGrade } from "./constants.ts";
import { shiftPayout, WALLET } from "./economy.ts";

function placementBonus(rank: number, ranked = 5): number {
  return shiftPayout("C", rank, ranked, 1) - WALLET.gradePayout.C;
}

describe("shiftPayout", () => {
  it("pays nothing when the shift had no fares", () => {
    expect(shiftPayout("S", 1, 10, 0)).toBe(0);
  });

  it("pays nothing for a fraction of a fare", () => {
    expect(shiftPayout("S", 1, 10, 0.5)).toBe(0);
  });

  it("pays the grade alone when fewer than five cabs were ranked", () => {
    expect(shiftPayout("A", 1, 4, 3)).toBe(WALLET.gradePayout.A);
  });

  it("pays a higher grade more than a lower one", () => {
    const grades: LicenceGrade[] = ["S", "A", "B", "C", "D", "E"];
    const payouts = grades.map((grade) => shiftPayout(grade, 99, 1, 1));
    expect(payouts).toEqual([...payouts].sort((a, b) => b - a));
  });

  it("pays a placement bonus for the first place", () => {
    expect(placementBonus(1)).toBeGreaterThan(placementBonus(2));
  });

  it("pays the same bonus for places two and three", () => {
    expect(placementBonus(2)).toBe(placementBonus(3));
    expect(placementBonus(2)).toBeGreaterThan(0);
  });

  it("pays a smaller bonus from fourth to tenth place", () => {
    expect(placementBonus(3)).toBeGreaterThan(placementBonus(4));
    expect(placementBonus(4)).toBe(placementBonus(10));
    expect(placementBonus(10)).toBeGreaterThan(0);
  });

  it("pays no bonus from eleventh place", () => {
    expect(placementBonus(11)).toBe(0);
  });

  it("pays no bonus for rank zero", () => {
    expect(placementBonus(0)).toBe(0);
  });

  it("withholds placement when fewer than five cabs were ranked", () => {
    expect(shiftPayout("C", 1, 4, 1)).toBe(WALLET.gradePayout.C);
  });
});
