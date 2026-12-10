import {
  BONUS_POOL,
  GROUP,
  NERVOUS,
  PASSENGERS,
  SURGE,
  TIME_BONUS,
  TOURIST,
  baseFare,
  type FareRating,
  type Landmark,
  type Vec2,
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

export function landmarksNear(landmarks: readonly Landmark[], [x, y]: Vec2): number[] {
  return landmarks.flatMap((landmark, index) =>
    Math.hypot(landmark.position[0] - x, landmark.position[1] - y) <= TOURIST.sightRadius
      ? [index]
      : [],
  );
}

export function openFare(
  customer: Customer,
  routeTime: () => number,
  landmarks: readonly Landmark[],
  at: Vec2,
): Fare {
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
    bonus: passenger === "nervous" ? roundCents(baseFare(distance) * NERVOUS.calmShare) : 0,
    later: [...later],
    stops: 1 + later.length,
    lastScareAt: -Infinity,
    seen: new Set(passenger === "tourist" ? landmarksNear(landmarks, at) : []),
    surge: Boolean(customer.surge),
    ...(customer.megaSurge && { megaSurge: true }),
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

export function scare(fare: Fare, now: number): boolean {
  if (fare.passenger !== "nervous" || fare.bonus <= 0) return false;
  if (now - fare.lastScareAt < NERVOUS.scareCooldownSeconds) return false;
  fare.lastScareAt = now;
  const loss = roundCents(baseFare(fare.distance) * NERVOUS.scareShare);
  fare.bonus = Math.max(0, roundCents(fare.bonus - loss));
  return true;
}

export function sight(
  fare: Fare,
  landmarks: readonly Landmark[],
  at: Vec2,
  tipMultiplier = 1,
): number[] {
  if (fare.passenger !== "tourist") return [];
  const tip = roundCents(TOURIST.sightTip * tipMultiplier);
  const cap = roundCents(tip * TOURIST.maxSights);
  const paid: number[] = [];
  for (const index of landmarksNear(landmarks, at)) {
    if (index === fare.destinationIndex || fare.seen.has(index)) continue;
    fare.seen.add(index);
    if (fare.bonus >= cap) continue;
    fare.bonus = roundCents(fare.bonus + tip);
    paid.push(index);
  }
  return paid;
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
  const surgeMult = fare.surge ? (fare.megaSurge ? SURGE.megaMultiplier : SURGE.fareMultiplier) : 1;
  const pooledBonus = Math.min(
    BONUS_POOL.maxMultiplier,
    1 + Math.max(0, comboMult - 1) + streakBonus + speedBonus + rushBonus,
  );
  return {
    fareMoney: roundCents(
      baseFare(fare.distance) *
        PASSENGERS[fare.passenger].fareFactor *
        perkFactor *
        surgeMult *
        pooledBonus +
        fare.tips +
        bonus,
    ),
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
    dropoffShieldTriggered: false,
    dropoffShieldUntil: -Infinity,
  });
}
