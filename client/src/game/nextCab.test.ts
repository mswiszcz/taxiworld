import { describe, expect, it } from "vitest";
import { CARS, EMPTY_PROGRESS } from "@taxiworld/shared";
import {
  doubleCoinsGoalLabel,
  nextCab,
  nextCabLine,
  podiumBoostGoalLabel,
  resultsBalance,
} from "./nextCab.ts";

describe("nextCab", () => {
  it("prices the float at 240 Cab Coins", () => {
    expect(CARS.float.price).toBe(240);
  });

  it("returns the float at empty progress via unlockStatus", () => {
    expect(nextCab(0, new Set(), EMPTY_PROGRESS)).toEqual({
      car: "float",
      name: CARS.float.name,
      price: 240,
      short: 240,
    });
    expect(nextCab(0, new Set(), EMPTY_PROGRESS)?.car).toBe("float");
  });

  it("picks the cheapest cab not owned", () => {
    expect(nextCab(100, new Set())).toEqual({
      car: "float",
      name: CARS.float.name,
      price: CARS.float.price,
      short: CARS.float.price - 100,
    });
  });

  it("skips cabs already owned", () => {
    expect(nextCab(0, new Set(["float"]))?.car).toBe("cart");
  });

  it("is short 0 at exactly the price", () => {
    expect(nextCab(CARS.float.price, new Set())?.short).toBe(0);
  });

  it("is short 0 above the price", () => {
    expect(nextCab(CARS.float.price + 50, new Set())?.short).toBe(0);
  });

  describe("with every cab owned", () => {
    it("returns null", () => {
      expect(
        nextCab(
          0,
          new Set(["pickup", "float", "cart", "tuktuk", "icecream", "ecar", "cabrio", "limo"]),
        ),
      ).toBeNull();
    });
  });
});

describe("nextCabLine", () => {
  it("counts the coins still needed", () => {
    expect(nextCabLine(nextCab(100, new Set())!)).toBe(
      `${CARS.float.price - 100} Cab Coins to the ${CARS.float.name}`,
    );
  });

  it("cheers when it is affordable", () => {
    expect(nextCabLine(nextCab(CARS.float.price, new Set())!)).toBe(
      `You can afford the ${CARS.float.name}!`,
    );
  });
});

describe("resultsBalance", () => {
  const shift = { walletEarned: 40, payout: 10 };

  it("adds the first shift's card coins", () => {
    expect(resultsBalance(100, shift, 5)).toBe(155);
  });

  describe("with a second shift on the same screen", () => {
    it("builds on the first result", () => {
      const first = resultsBalance(100, shift, 5);
      expect(resultsBalance(first, { walletEarned: 20, payout: 0 }, 0)).toBe(175);
    });
  });

  describe("when the ad answered a wallet", () => {
    it("builds the next shift on that wallet", () => {
      const adWallet = resultsBalance(100, shift, 5) + 50;
      expect(resultsBalance(adWallet, { walletEarned: 20, payout: 0 }, 0)).toBe(225);
    });
  });

  it("includes first shift and coin boost bonuses", () => {
    expect(
      resultsBalance(
        0,
        { walletEarned: 10, payout: 5, firstShiftBonus: 100, coinBoostBonus: 15 },
        0,
      ),
    ).toBe(130);
  });
});

describe("doubleCoinsGoalLabel", () => {
  it("anchors to the next cab unlock when doubling reaches the price", () => {
    const short = 30;
    const balance = CARS.float.price - short;
    expect(doubleCoinsGoalLabel(40, balance, new Set())).toBe(
      `Double coins (+40) · Unlocks ${CARS.float.name}!`,
    );
  });

  it("uses the plain label when still short after doubling", () => {
    expect(doubleCoinsGoalLabel(20, 0, new Set())).toBe("Double coins (+20)");
  });

  it("anchors to the float at empty progress when doubling reaches 240", () => {
    expect(doubleCoinsGoalLabel(40, 240 - 30, new Set(), EMPTY_PROGRESS)).toBe(
      `Double coins (+40) · Unlocks ${CARS.float.name}!`,
    );
  });
});

describe("podiumBoostGoalLabel", () => {
  it("anchors to the next cab unlock when doubling reaches the price", () => {
    const short = 30;
    const balance = CARS.float.price - short;
    expect(podiumBoostGoalLabel(40, balance, new Set())).toBe(
      `Double coins (+40) + Charged Start · Unlocks ${CARS.float.name}!`,
    );
  });

  it("promotes 2x next round and rare power when still short", () => {
    expect(podiumBoostGoalLabel(20, 0, new Set())).toBe(
      "Double coins (+20) + 2× Next Round & Rare Power",
    );
  });
});
