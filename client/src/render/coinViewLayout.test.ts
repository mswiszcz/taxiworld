import { COINS, type CoinSite } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { COIN_RANGE, coinGlintSpot, coinShown, hasHoop, hoopGlintSpots } from "./coinViewLayout.ts";

const site = (kind: CoinSite["kind"], coins = 40): CoinSite =>
  ({
    index: 3,
    kind,
    anchor: [10, 20],
    heading: 0.5,
    coins: Array.from({ length: coins }, (_, i) => ({ x: i, y: 2, z: 1 })),
  }) as unknown as CoinSite;

const spots = (share: number) =>
  Array.from({ length: 40 }, (_, index) => coinGlintSpot(site("major"), index, 0, share)).filter(
    Boolean,
  );

describe("coinGlintSpot", () => {
  it("sits above its coin", () => {
    const spot = spots(1)[0]!;
    expect(spot.y).toBeGreaterThan(1.4);
  });

  it("scales with the share", () => {
    expect(spots(0)).toHaveLength(0);
    expect(spots(0.1).length).toBeLessThan(spots(0.6).length);
    expect(spots(1)).toHaveLength(40);
  });

  describe("when given a spot to fill", () => {
    it("fills and returns it", () => {
      const into = { x: 0, y: 0, z: 0, phase: 0 };
      const spot = coinGlintSpot(site("major"), 4, 0, 1, into);
      expect(spot).toBe(into);
      expect(into.x).toBeGreaterThan(4);
    });
  });

  describe("with a coin index past the site", () => {
    it("gives nothing", () => {
      expect(coinGlintSpot(site("major", 2), 5, 0, 1)).toBeUndefined();
    });
  });
});

describe("hoopGlintSpots", () => {
  it("lies outside the coin ring", () => {
    for (const spot of hoopGlintSpots(site("ramp"), 2, 1)) {
      expect(Math.hypot(spot.x - 10, spot.y - 2, spot.z + 20)).toBeGreaterThan(
        COINS.ringRadius + 0.62,
      );
    }
  });
});

describe("hasHoop", () => {
  it("is true for ramps and bridges only", () => {
    expect(hasHoop(site("ramp"))).toBe(true);
    expect(hasHoop(site("bridge"))).toBe(true);
    expect(hasHoop(site("major"))).toBe(false);
  });
});

describe("coinShown", () => {
  it("shows every coin in range", () => {
    expect(coinShown(0)).toBe(true);
    expect(coinShown(COIN_RANGE)).toBe(true);
  });

  it("drops the coins beyond it", () => {
    expect(coinShown(COIN_RANGE + 1)).toBe(false);
  });
});
