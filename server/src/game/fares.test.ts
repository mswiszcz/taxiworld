import {
  GROUP,
  NERVOUS,
  SURGE,
  TIME_BONUS,
  TOURIST,
  baseFare,
  type Landmark,
  type PassengerKind,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import type { Fare } from "./cab.ts";
import type { Customer, Leg } from "./customers.ts";
import { fareTip, nextLeg, openFare, roundCents, scare, settle, sight } from "./fares.ts";

const landmarks: Landmark[] = [
  { id: "a", name: "A", position: [0, 0] },
  { id: "b", name: "B", position: [100, 0] },
  { id: "c", name: "C", position: [200, 0] },
  { id: "d", name: "D", position: [300, 0] },
  { id: "e", name: "E", position: [400, 0] },
  { id: "f", name: "F", position: [500, 0] },
  { id: "g", name: "G", position: [600, 0] },
];

const leg: Leg = { destination: landmarks[2]!, destinationIndex: 2, distance: 300 };

function customer(passenger: PassengerKind, overrides: Partial<Customer> = {}): Customer {
  return {
    id: 1,
    position: [0, -500],
    stop: null,
    destination: landmarks[0]!,
    destinationIndex: 0,
    distance: 500,
    reservedFor: null,
    reservedUntil: 0,
    expiresAt: Infinity,
    carried: null,
    passenger,
    later: [],
    ...overrides,
  };
}

function fare(passenger: PassengerKind, overrides: Partial<Customer> = {}): Fare {
  return openFare(customer(passenger, overrides), () => 100, landmarks, [0, -500]);
}

const base = baseFare(500);

describe("openFare", () => {
  it.each([
    ["regular", 100],
    ["impatient", 70],
    ["nervous", 120],
    ["tourist", 160],
  ] as const)("times a %s trip", (passenger, limit) => {
    const opened = fare(passenger);
    expect(opened.timeLimit).toBeCloseTo(limit);
    expect(opened.timeLeft).toBeCloseTo(limit);
  });

  describe("with a carried clock", () => {
    it("keeps it without a factor", () => {
      const routeTime = vi.fn(() => 100);
      const carried = { timeLimit: 70, timeLeft: 20 };
      const opened = openFare(customer("impatient", { carried }), routeTime, landmarks, [0, -500]);
      expect(opened).toMatchObject(carried);
      expect(routeTime).not.toHaveBeenCalled();
    });

    it("gives a nervous rider a fresh calm bonus", () => {
      const carried = { timeLimit: 70, timeLeft: 20 };
      expect(fare("nervous", { carried }).bonus).toBe(roundCents(base * NERVOUS.calmShare));
    });
  });

  it("starts the calm bonus at the base fare", () => {
    expect(fare("nervous").bonus).toBe(roundCents(base));
  });

  it("starts every other bonus at 0", () => {
    expect(fare("tourist").bonus).toBe(0);
  });

  it("counts stops from the legs", () => {
    expect(fare("group", { later: [leg] })).toMatchObject({ stops: 2, later: [leg] });
  });

  it("marks a tourist's nearby landmarks seen", () => {
    const opened = openFare(customer("tourist"), () => 100, landmarks, [110, 30]);
    expect([...opened.seen]).toEqual([1]);
  });
});

describe("fareTip", () => {
  const award = { tip: "drift", amount: 1.13, combo: 2 } as const;

  it("doubles for a thrill-seeker", () => {
    expect(fareTip(fare("thrill"), award)).toEqual({ ...award, amount: 2.26 });
  });

  it("keeps the amount for a regular", () => {
    expect(fareTip(fare("regular"), award)).toEqual({ ...award, amount: 1.13 });
  });
});

describe("scare", () => {
  const quarter = roundCents(base * NERVOUS.scareShare);

  it("takes a quarter of the base fare", () => {
    const nervous = fare("nervous");
    expect(scare(nervous, 10)).toBe(true);
    expect(nervous.bonus).toBe(roundCents(roundCents(base) - quarter));
  });

  it("counts twice inside the cooldown once", () => {
    const nervous = fare("nervous");
    scare(nervous, 10);
    expect(scare(nervous, 10 + NERVOUS.scareCooldownSeconds - 0.05)).toBe(false);
    expect(scare(nervous, 10 + NERVOUS.scareCooldownSeconds)).toBe(true);
  });

  it("floors at 0 and then stays quiet", () => {
    const nervous = fare("nervous");
    for (let i = 0; i < 5; i++) scare(nervous, i * 10);
    expect(nervous.bonus).toBe(0);
    expect(scare(nervous, 100)).toBe(false);
  });

  it("leaves other kinds alone", () => {
    expect(scare(fare("regular"), 10)).toBe(false);
  });
});

describe("sight", () => {
  const near = (index: number) => [landmarks[index]!.position[0], 20] as const;

  it("pays a landmark once", () => {
    const tourist = fare("tourist");
    expect(sight(tourist, landmarks, [...near(1)])).toEqual([1]);
    expect(sight(tourist, landmarks, [...near(1)])).toEqual([]);
    expect(tourist.bonus).toBe(TOURIST.sightTip);
  });

  it("never pays the destination", () => {
    const tourist = fare("tourist");
    expect(sight(tourist, landmarks, [...near(0)])).toEqual([]);
  });

  it("stops paying after the cap", () => {
    const tourist = fare("tourist");
    const paid = [1, 2, 3, 4, 5].flatMap((index) => sight(tourist, landmarks, [...near(index)]));
    expect(paid).toEqual([1, 2, 3, 4]);
    expect(tourist.bonus).toBe(TOURIST.sightTip * TOURIST.maxSights);
  });

  it("scales landmark tips and cap when given a perk multiplier", () => {
    const tourist = fare("tourist");
    const paid = [1, 2, 3, 4, 5].flatMap((index) => sight(tourist, landmarks, [...near(index)], 2));
    expect(paid).toEqual([1, 2, 3, 4]);
    expect(tourist.bonus).toBe(roundCents(TOURIST.sightTip * 2 * TOURIST.maxSights));
  });

  it("ignores other kinds", () => {
    expect(sight(fare("regular"), landmarks, [...near(1)])).toEqual([]);
  });
});

describe("settle", () => {
  it("pays an impatient rider 2.5 times plus tips", () => {
    const impatient = fare("impatient");
    impatient.tips = 3.33;
    expect(settle(impatient, "speedy")).toEqual({
      fareMoney: roundCents(base * 2.5 + 3.33),
      tips: 3.33,
      bonus: 0,
      timeBonus: TIME_BONUS.speedy,
    });
  });

  it("pays a VIP double", () => {
    expect(settle(fare("vip"), "normal").fareMoney).toBe(roundCents(base * 2));
  });

  it("adds a clean ride bonus", () => {
    expect(settle(fare("nervous"), "normal")).toMatchObject({
      fareMoney: roundCents(base * 2),
      bonus: roundCents(base),
    });
  });

  it("adds sightseeing", () => {
    const tourist = fare("tourist");
    sight(tourist, landmarks, [100, 20]);
    expect(settle(tourist, "slow")).toMatchObject({
      fareMoney: roundCents(base + TOURIST.sightTip),
      bonus: TOURIST.sightTip,
    });
  });

  it("multiplies the base fare by comboMult and surge", () => {
    const regular = fare("regular", { surge: true });
    expect(settle(regular, "speedy", 1.5).fareMoney).toBe(
      roundCents(base * SURGE.fareMultiplier * 1.5),
    );
  });

  it("pools streak, speed, and rush bonuses up to the cap and pays mega surge", () => {
    const mega = fare("regular", { surge: true, megaSurge: true });
    expect(
      settle(mega, "speedy", 2.5, { streakBonus: 0.6, speedBonus: 0.3, rushBonus: 0.5 }).fareMoney,
    ).toBe(roundCents(base * SURGE.megaMultiplier * 3.5));
  });

  it("multiplies fare pay by perkFactor for cab perks like VIP Magnet", () => {
    const vip = fare("vip");
    expect(settle(vip, "speedy", 1, { perkFactor: 1.25 }).fareMoney).toBe(
      roundCents(base * 2 * 1.25),
    );
  });

  describe("with a group", () => {
    it("pays no bonus before the last stop", () => {
      expect(settle(fare("group", { later: [leg] }), "speedy")).toEqual({
        fareMoney: roundCents(base),
        tips: 0,
        bonus: 0,
        timeBonus: TIME_BONUS.speedy * GROUP.timeBonusFactor,
      });
    });

    it("pays the group bonus at the last stop", () => {
      const group = fare("group", { later: [leg] });
      nextLeg(group, () => 50);
      expect(settle(group, "speedy")).toMatchObject({
        fareMoney: roundCents(baseFare(leg.distance) + GROUP.bonusPerStop * 2),
        bonus: GROUP.bonusPerStop * 2,
        timeBonus: TIME_BONUS.speedy * GROUP.timeBonusFactor,
      });
    });
  });
});

describe("nextLeg", () => {
  it("takes the next leg with a fresh clock", () => {
    const group = fare("group", { later: [leg] });
    Object.assign(group, { tips: 2, timeLeft: 10, aboardSeconds: 30 });
    const timeLimit = vi.fn(() => 55);
    nextLeg(group, timeLimit);
    expect(timeLimit).toHaveBeenCalledWith(0, 2);
    expect(group).toMatchObject({
      destination: leg.destination,
      destinationIndex: 2,
      distance: 300,
      later: [],
      stops: 2,
      timeLimit: 55,
      timeLeft: 55,
      tips: 0,
      bonus: 0,
      aboardSeconds: 30,
    });
  });
});
