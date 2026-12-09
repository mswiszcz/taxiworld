import { describe, expect, it } from "vitest";
import { join, setup } from "../test/simulation.ts";
import { Standings, cabTier, dropOneTier, licenceGrade, streakBonus } from "./rank.ts";

describe("cabTier", () => {
  it.each([
    [0, "plain"],
    [1, "plain"],
    [2, "chrome"],
    [3, "chrome"],
    [4, "gold"],
    [6, "gold"],
    [7, "royal"],
    [20, "royal"],
  ])("maps a streak of %i to %s", (streak, tier) => {
    expect(cabTier(streak)).toBe(tier);
  });
});

describe("dropOneTier", () => {
  it("falls to the floor of the tier below", () => {
    expect([9, 5, 3, 1].map(dropOneTier)).toEqual([4, 2, 0, 0]);
  });
});

describe("streakBonus", () => {
  it("maps streaks to tier fare bonuses", () => {
    expect([0, 1, 2, 4, 7].map(streakBonus)).toEqual([0, 0, 0.15, 0.35, 0.6]);
  });
});

describe("licenceGrade", () => {
  it.each([
    [0, "E"],
    [149.99, "E"],
    [150, "D"],
    [325, "C"],
    [550, "B"],
    [850, "A"],
    [1199.99, "A"],
    [1200, "S"],
  ])("grades £%f as %s", (money, grade) => {
    expect(licenceGrade(money)).toBe(grade);
  });
});

describe("Standings", () => {
  function field(...moneys: number[]) {
    const { sim } = setup();
    const cabs = moneys.map((money, i) => {
      const cab = join(sim, `p${i}`);
      cab.money = money;
      return cab;
    });
    const standings = new Standings();
    standings.update(cabs);
    return { cabs, standings };
  }

  it("lists the top five earners", () => {
    const { cabs, standings } = field(5, 50, 20, 0, 70, 10, 30);
    expect(standings.board().map((entry) => entry.money)).toEqual([70, 50, 30, 20, 10]);
    expect(standings.board()[0]!.net).toBe(cabs[4]!.net);
  });

  it("ranks a cab among those on shift", () => {
    const { cabs, standings } = field(5, 50, 20);
    expect(standings.positionOf(cabs[0]!)).toBe(3);
    expect(standings.ranked).toBe(3);
  });

  it("leaves cabs off shift unranked", () => {
    const { cabs, standings } = field(5, 50);
    cabs[1]!.onShift = false;
    standings.update(cabs);
    expect(standings.ranked).toBe(1);
  });

  it("crowns the richest cab", () => {
    const { cabs, standings } = field(5, 50, 20);
    expect(standings.crown).toBe(cabs[1]);
  });

  it("keeps the crown on a tie", () => {
    const { cabs, standings } = field(50, 20);
    cabs[1]!.money = 50;
    standings.update(cabs);
    expect(standings.crown).toBe(cabs[0]);
  });

  describe("when nobody has earned yet", () => {
    it("crowns nobody", () => {
      expect(field(0, 0).standings.crown).toBeNull();
    });
  });

  it("rates the poorest as fully poor", () => {
    const { cabs, standings } = field(5, 50, 20);
    expect(standings.poorness(cabs[0]!)).toBe(1);
    expect(standings.poorness(cabs[1]!)).toBe(0);
  });
});
