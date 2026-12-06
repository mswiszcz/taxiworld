import { describe, expect, it } from "vitest";
import { CARS } from "@taxiworld/shared";
import { nextCab, nextCabLine, resultsBalance } from "./nextCab.ts";

describe("nextCab", () => {
  it("picks the cheapest cab not owned", () => {
    expect(nextCab(100, new Set())).toEqual({
      car: "float",
      name: CARS.float.name,
      price: CARS.float.price,
      short: CARS.float.price - 100,
    });
  });

  it("skips cabs already owned", () => {
    expect(nextCab(0, new Set(["float"]))?.car).toBe("tuktuk");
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
        nextCab(0, new Set(["pickup", "float", "tuktuk", "icecream", "ebike", "cabrio", "limo"])),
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
});
