import {
  BONUS_POOL,
  DRIFTER,
  GROUP,
  LIVE_EVENT_CONFIG,
  MENACE,
  PASSENGERS,
  TIME_BONUS,
  baseFare,
  hotPotatoJackpot,
  type FareRating,
} from "@taxiworld/shared";
import type { Fare } from "./cab.ts";
import type { Customer } from "./customers.ts";
import type { TipAward } from "./tips.ts";

export interface Settlement {
  fareMoney: number;
  tips: number;
  bonus: number;
  timeBonus: number;
}

export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function openFare(customer: Customer, routeTime: () => number): Fare {
  const { passenger, later, distance } = customer;
  const timeLimit = customer.carried?.timeLimit ?? routeTime() * PASSENGERS[passenger].timeFactor;
  return {
    customerId: customer.id,
    destination: customer.destination,
    destinationIndex: customer.destinationIndex,
    distance,
    timeLimit,
    timeLeft: customer.carried?.timeLeft ?? timeLimit,
    tips: 0,
    aboardSeconds: 0,
    passenger,
    bonus: customer.role === "hotPotato" ? hotPotatoJackpot(customer.hotPotatoPasses ?? 0) : 0,
    later: [...later],
    stops: 1 + later.length,
    driftStacks: 0,
    knockedTraffic: new Map(),
    lastDriftSparkAt: new Map(),
    ...(customer.role && customer.role !== "tourist" && { role: customer.role }),
    ...(customer.eventKind && { eventKind: customer.eventKind }),
    ...(customer.hotPotatoItem && { hotPotatoItem: customer.hotPotatoItem }),
    ...(customer.role === "hotPotato" && {
      hotPotatoPasses: customer.hotPotatoPasses ?? 0,
      ...(customer.hotPotatoLastVictim !== undefined && {
        hotPotatoLastVictim: customer.hotPotatoLastVictim,
      }),
    }),
    dropoffShieldTriggered: false,
    dropoffShieldUntil: -Infinity,
  };
}

export function tipFactor(fare: Fare | null): number {
  return fare ? PASSENGERS[fare.passenger].tipFactor : 0;
}

export function fareTip(fare: Fare, award: TipAward): TipAward {
  return { ...award, amount: roundCents(award.amount * tipFactor(fare)) };
}

export function recordDriftStack(fare: Fare): { stacks: number; bonus: number } | null {
  if (fare.passenger !== "drifter" || fare.driftStacks >= DRIFTER.maxStacks) return null;
  fare.driftStacks++;
  fare.bonus = roundCents(baseFare(fare.distance) * DRIFTER.fareBonusPerRelease * fare.driftStacks);
  return { stacks: fare.driftStacks, bonus: fare.bonus };
}

export function recordWreck(fare: Fare, trafficId: number, now: number): boolean {
  if (fare.passenger !== "menace") return false;
  const last = fare.knockedTraffic.get(trafficId) ?? -Infinity;
  if (now - last < MENACE.knockCooldownSeconds) return false;
  fare.knockedTraffic.set(trafficId, now);
  fare.bonus = roundCents(fare.bonus + MENACE.knockMoney);
  return true;
}

export interface SettleBonusOptions {
  streakBonus?: number;
  speedBonus?: number;
  rushBonus?: number;
  perkFactor?: number;
}

export function settle(
  fare: Fare,
  rating: FareRating,
  comboMult = 1,
  { streakBonus = 0, speedBonus = 0, rushBonus = 0, perkFactor = 1 }: SettleBonusOptions = {},
): Settlement {
  const group = fare.passenger === "group";
  const bonus = group
    ? fare.later.length === 0
      ? GROUP.bonusPerStop * fare.stops
      : 0
    : fare.bonus;
  const roleMult =
    fare.role === "eventVip"
      ? LIVE_EVENT_CONFIG.vipFareMultiplier
      : fare.role === "robber"
        ? LIVE_EVENT_CONFIG.robberFareMultiplier
        : fare.role === "arrested"
          ? LIVE_EVENT_CONFIG.bookingFareMultiplier
          : fare.role === "hotPotato"
            ? LIVE_EVENT_CONFIG.hotPotatoFareMultiplier
            : PASSENGERS[fare.passenger].fareFactor;
  const pooledBonus = Math.min(
    BONUS_POOL.maxMultiplier,
    1 + Math.max(0, comboMult - 1) + streakBonus + speedBonus + rushBonus,
  );
  const rawFare = baseFare(fare.distance) * roleMult * perkFactor * pooledBonus;
  const guardedFare =
    fare.role === "arrested" ? Math.max(LIVE_EVENT_CONFIG.bookingMinPayout, rawFare) : rawFare;
  return {
    fareMoney: roundCents(guardedFare + fare.tips + bonus),
    tips: fare.tips,
    bonus,
    timeBonus: TIME_BONUS[rating] * (group ? GROUP.timeBonusFactor : 1),
  };
}

export function nextLeg(fare: Fare, timeLimit: (from: number, to: number) => number): void {
  const leg = fare.later[0]!;
  const limit = timeLimit(fare.destinationIndex, leg.destinationIndex);
  Object.assign(fare, {
    destination: leg.destination,
    destinationIndex: leg.destinationIndex,
    distance: leg.distance,
    later: fare.later.slice(1),
    timeLimit: limit,
    timeLeft: limit,
    tips: 0,
    bonus: 0,
    driftStacks: 0,
    knockedTraffic: new Map(),
    lastDriftSparkAt: new Map(),
    dropoffShieldTriggered: false,
    dropoffShieldUntil: -Infinity,
  });
}
