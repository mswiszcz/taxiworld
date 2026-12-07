import { describe, expect, it } from "vitest";
import { missionCard, shiftPayoutLines } from "./wallet.ts";

const mission = {
  id: "fares3",
  text: "Deliver 3 passengers",
  progress: 2,
  target: 3,
  reward: 15,
  done: false,
};

describe("missionCard", () => {
  it("shows progress and reward", () => {
    const card = missionCard(mission)!;
    expect(card.text).toBe("Deliver 3 passengers");
    expect(card.count).toBe("2/3");
    expect(card.reward).toBe("+15 ◉");
    expect(card.fraction).toBeCloseTo(2 / 3, 6);
  });

  it("reads out in words", () => {
    expect(missionCard(mission)!.spoken).toBe(
      "Mission: Deliver 3 passengers, 2 of 3. Reward 15 Cab Coins.",
    );
  });

  describe("without a mission", () => {
    it("shows nothing", () => {
      expect(missionCard(null)).toBeUndefined();
    });
  });

  describe("when progress overshoots", () => {
    it("caps at the target", () => {
      const card = missionCard({ ...mission, progress: 5, done: true })!;
      expect(card.count).toBe("3/3");
      expect(card.fraction).toBe(1);
      expect(card.spoken).toContain("done");
    });
  });

  describe("with a zero target", () => {
    it("shows an empty bar", () => {
      expect(missionCard({ ...mission, progress: 0, target: 0 })!.fraction).toBe(0);
    });
  });
});

describe("shiftPayoutLines", () => {
  it("lists coins, then the shift bonus", () => {
    expect(shiftPayoutLines(12, 30)).toEqual({
      lines: [
        { label: "Cab Coins", amount: 12 },
        { label: "shift bonus", amount: 30 },
      ],
      total: 42,
    });
  });

  describe("without a shift bonus", () => {
    it("omits the bonus line", () => {
      expect(shiftPayoutLines(7, 0)).toEqual({
        lines: [{ label: "Cab Coins", amount: 7 }],
        total: 7,
      });
    });
  });

  describe("with an ad bonus", () => {
    it("adds the bonus line to the total", () => {
      expect(shiftPayoutLines(12, 30, 42)).toEqual({
        lines: [
          { label: "Cab Coins", amount: 12 },
          { label: "shift bonus", amount: 30 },
          { label: "ad bonus", amount: 42 },
        ],
        total: 84,
      });
    });
  });

  describe("with first shift and coin boost bonuses", () => {
    it("includes both bonus lines in the total", () => {
      expect(shiftPayoutLines(10, 5, { firstShiftBonus: 100, coinBoostBonus: 15 })).toEqual({
        lines: [
          { label: "Cab Coins", amount: 10 },
          { label: "shift bonus", amount: 5 },
          { label: "first shift bonus", amount: 100 },
          { label: "2× coin boost", amount: 15 },
        ],
        total: 130,
      });
    });
  });
});
