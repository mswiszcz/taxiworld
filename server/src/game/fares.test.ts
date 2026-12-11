import {
  DRIFTER,
  GROUP,
  LIVE_EVENT_CONFIG,
  MENACE,
  TIME_BONUS,
  baseFare,
  hotPotatoJackpot,
  type Landmark,
  type PassengerKind,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import type { Fare } from "./cab.ts";
import type { Customer, Leg } from "./customers.ts";
import {
  fareTip,
  nextLeg,
  openFare,
  recordDriftStack,
  recordWreck,
  roundCents,
  settle,
} from "./fares.ts";

const landmarks: Landmark[] = [
  { id: "a", name: "A", position: [0, 0] },
  { id: "b", name: "B", position: [100, 0] },
  { id: "c", name: "C", position: [200, 0] },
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
  return openFare(customer(passenger, overrides), () => 100);
}

const base = baseFare(500);

describe("openFare", () => {
  it.each([
    ["regular", 100],
    ["impatient", 70],
    ["menace", 110],
    ["drifter", 110],
  ] as const)("times a %s trip", (passenger, limit) => {
    const opened = fare(passenger);
    expect(opened.timeLimit).toBeCloseTo(limit);
    expect(opened.timeLeft).toBeCloseTo(limit);
  });

  describe("with a carried clock", () => {
    it("keeps it without a factor", () => {
      const routeTime = vi.fn(() => 100);
      const carried = { timeLimit: 70, timeLeft: 20 };
      const opened = openFare(customer("impatient", { carried }), routeTime);
      expect(opened).toMatchObject(carried);
      expect(routeTime).not.toHaveBeenCalled();
    });
  });

  it("starts bonus at 0", () => {
    expect(fare("menace").bonus).toBe(0);
    expect(fare("drifter").bonus).toBe(0);
  });

  it("counts stops from the legs", () => {
    expect(fare("group", { later: [leg] })).toMatchObject({ stops: 2, later: [leg] });
  });
});

describe("fareTip", () => {
  const award = { tip: "drift", amount: 1.13, combo: 2 } as const;

  it("keeps the amount for active fare kinds", () => {
    expect(fareTip(fare("regular"), award)).toEqual({ ...award, amount: 1.13 });
    expect(fareTip(fare("drifter"), award)).toEqual({ ...award, amount: 1.13 });
  });
});

describe("recordDriftStack", () => {
  it("stacks up to maxStacks and computes bonus from baseFare", () => {
    const drifter = fare("drifter");
    for (let i = 1; i <= DRIFTER.maxStacks; i++) {
      expect(recordDriftStack(drifter)).toEqual({
        stacks: i,
        bonus: roundCents(base * DRIFTER.fareBonusPerRelease * i),
      });
    }
    expect(recordDriftStack(drifter)).toBeNull();
    expect(recordDriftStack(fare("regular"))).toBeNull();
  });
});

describe("recordWreck", () => {
  it("pays knockMoney with per-traffic cooldown", () => {
    const menace = fare("menace");
    expect(recordWreck(menace, 4, 10)).toBe(true);
    expect(menace.bonus).toBe(MENACE.knockMoney);
    expect(recordWreck(menace, 4, 10 + MENACE.knockCooldownSeconds - 0.1)).toBe(false);
    expect(recordWreck(menace, 5, 10.2)).toBe(true);
    expect(menace.bonus).toBe(MENACE.knockMoney * 2);
    expect(recordWreck(fare("regular"), 4, 20)).toBe(false);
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

  it("adds drift stack and wrecking bonuses", () => {
    const drifter = fare("drifter");
    recordDriftStack(drifter);
    expect(settle(drifter, "normal")).toMatchObject({
      fareMoney: roundCents(base + drifter.bonus),
      bonus: drifter.bonus,
    });

    const menace = fare("menace");
    recordWreck(menace, 1, 1);
    expect(settle(menace, "slow")).toMatchObject({
      fareMoney: roundCents(base + MENACE.knockMoney),
      bonus: MENACE.knockMoney,
    });
  });

  it("pays 3x for eventVip, 3.5x for robber, and 3x with booking floor for arrested fares", () => {
    const eventVip = fare("vip", { role: "eventVip", eventKind: "royalWedding" });
    expect(settle(eventVip, "speedy", 1.5).fareMoney).toBe(
      roundCents(base * LIVE_EVENT_CONFIG.vipFareMultiplier * 1.5),
    );

    const robber = fare("vip", { role: "robber", eventKind: "museumHeist" });
    expect(
      settle(robber, "speedy", 2.5, { streakBonus: 0.6, speedBonus: 0.3, rushBonus: 0.5 })
        .fareMoney,
    ).toBe(roundCents(base * LIVE_EVENT_CONFIG.robberFareMultiplier * 3.5));

    const shortArrested = fare("vip", { distance: 100 });
    shortArrested.role = "arrested";
    shortArrested.eventKind = "museumHeist";
    expect(settle(shortArrested, "normal").fareMoney).toBe(LIVE_EVENT_CONFIG.bookingMinPayout);

    const freshHotPotato = fare("vip", { role: "hotPotato", eventKind: "hotPotato" });
    expect(freshHotPotato.bonus).toBe(hotPotatoJackpot(0));
    expect(settle(freshHotPotato, "normal")).toMatchObject({
      fareMoney: roundCents(base * LIVE_EVENT_CONFIG.hotPotatoFareMultiplier + hotPotatoJackpot(0)),
      bonus: hotPotatoJackpot(0),
    });

    const escalatedHotPotato = fare("vip", {
      role: "hotPotato",
      eventKind: "hotPotato",
      hotPotatoPasses: 3,
      hotPotatoLastVictim: 9,
    });
    expect(escalatedHotPotato.hotPotatoPasses).toBe(3);
    expect(escalatedHotPotato.hotPotatoLastVictim).toBe(9);
    expect(settle(escalatedHotPotato, "speedy", 1.5)).toMatchObject({
      fareMoney: roundCents(
        base * LIVE_EVENT_CONFIG.hotPotatoFareMultiplier * 1.5 + hotPotatoJackpot(3),
      ),
      bonus: hotPotatoJackpot(3),
    });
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
      destination: landmarks[2],
      destinationIndex: 2,
      distance: 300,
      later: [],
      timeLimit: 55,
      timeLeft: 55,
      tips: 0,
      bonus: 0,
      aboardSeconds: 30,
    });
  });
});
