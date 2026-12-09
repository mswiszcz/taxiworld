import { describe, expect, it } from "vitest";
import {
  PASSENGER_KINDS,
  PASSENGER_UNLOCK_TIER,
  PASSENGERS,
  isPassengerUnlocked,
  newlyUnlockedPassengers,
  pickPassenger,
  unlockedPassengersForTier,
  type PassengerKind,
} from "./passengers.ts";

describe("pickPassenger", () => {
  it.each<[number, PassengerKind]>([
    [0, "regular"],
    [0.4399, "regular"],
    [0.44, "impatient"],
    [0.5599, "impatient"],
    [0.56, "thrill"],
    [0.68, "nervous"],
    [0.78, "group"],
    [0.86, "tourist"],
    [0.94, "vip"],
    [0.9999, "vip"],
  ])("when the roll is %s picks %s", (roll, kind) => {
    expect(pickPassenger(roll)).toBe(kind);
  });

  it.each([1, -0.1, Number.NaN])("when the roll is %s falls back to regular", (roll) => {
    expect(pickPassenger(roll)).toBe("regular");
  });

  it("when rolls are evenly spread picks each kind in proportion to its share", () => {
    const counts = new Map<PassengerKind, number>();
    for (let i = 0; i < 10_000; i++) {
      const kind = pickPassenger(i / 10_000);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    for (const kind of PASSENGER_KINDS) {
      expect(counts.get(kind)).toBe(PASSENGERS[kind].share * 100);
    }
  });

  it("renormalizes shares cleanly across a restricted tier pool", () => {
    const tier1 = unlockedPassengersForTier(1);
    const totalShare = tier1.reduce((sum, kind) => sum + PASSENGERS[kind].share, 0);
    expect(totalShare).toBe(62);
    const counts = new Map<PassengerKind, number>();
    for (let i = 0; i < 6200; i++) {
      const kind = pickPassenger(i / 6200, tier1);
      expect(tier1).toContain(kind);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    expect(counts.get("regular")).toBe(4400);
    expect(counts.get("impatient")).toBe(1200);
    expect(counts.get("vip")).toBe(600);
    expect(counts.get("thrill")).toBeUndefined();
  });
});

describe("passenger rank unlocks", () => {
  it("maps all 7 passenger kinds across tiers 1 to 5", () => {
    expect(PASSENGER_UNLOCK_TIER).toEqual({
      regular: 1,
      impatient: 1,
      vip: 1,
      thrill: 2,
      tourist: 3,
      group: 4,
      nervous: 5,
    });
    expect(unlockedPassengersForTier(1)).toEqual(["regular", "impatient", "vip"]);
    expect(unlockedPassengersForTier(2)).toEqual(["regular", "impatient", "thrill", "vip"]);
    expect(unlockedPassengersForTier(3)).toEqual([
      "regular",
      "impatient",
      "thrill",
      "tourist",
      "vip",
    ]);
    expect(unlockedPassengersForTier(4)).toEqual([
      "regular",
      "impatient",
      "thrill",
      "group",
      "tourist",
      "vip",
    ]);
    expect(unlockedPassengersForTier(5)).toEqual(PASSENGER_KINDS);
  });

  it("checks whether a kind is unlocked at a given tier", () => {
    expect(isPassengerUnlocked("vip", 1)).toBe(true);
    expect(isPassengerUnlocked("thrill", 1)).toBe(false);
    expect(isPassengerUnlocked("thrill", 2)).toBe(true);
    expect(isPassengerUnlocked("nervous", 4)).toBe(false);
    expect(isPassengerUnlocked("nervous", 5)).toBe(true);
  });

  it("lists newly unlocked passengers ordered by tier for single and multi-tier jumps", () => {
    expect(newlyUnlockedPassengers(2, 2)).toEqual([]);
    expect(newlyUnlockedPassengers(1, 2)).toEqual(["thrill"]);
    expect(newlyUnlockedPassengers(1, 4)).toEqual(["thrill", "tourist", "group"]);
    expect(newlyUnlockedPassengers(1, 5)).toEqual(["thrill", "tourist", "group", "nervous"]);
  });
});
