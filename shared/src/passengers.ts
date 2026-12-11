import { FARE_BASE, FARE_PER_METER } from "./constants.ts";
import type { GarageTier } from "./progression.ts";

export const PASSENGERS = {
  regular: { label: "Regular", pitch: "", share: 44, timeFactor: 1, fareFactor: 1, tipFactor: 1 },
  impatient: {
    label: "In a Hurry",
    pitch: "Short timer, big pay",
    share: 12,
    timeFactor: 0.7,
    fareFactor: 2.5,
    tipFactor: 1,
  },
  thrill: {
    label: "Thrill-Seeker",
    pitch: "Tips doubled",
    share: 12,
    timeFactor: 1,
    fareFactor: 1,
    tipFactor: 2,
  },
  nervous: {
    label: "Nervous",
    pitch: "Clean ride bonus. No stunt tips",
    share: 10,
    timeFactor: 1.2,
    fareFactor: 1,
    tipFactor: 0,
  },
  group: {
    label: "Group",
    pitch: "Several drop-offs",
    share: 8,
    timeFactor: 1,
    fareFactor: 1,
    tipFactor: 1,
  },
  tourist: {
    label: "Tourist",
    pitch: "Pass landmarks for sightseeing tips",
    share: 8,
    timeFactor: 1.6,
    fareFactor: 1,
    tipFactor: 1,
  },
  vip: {
    label: "VIP",
    pitch: "Double fare. Easy to steal",
    share: 6,
    timeFactor: 1,
    fareFactor: 2,
    tipFactor: 1,
  },
} as const;
export type PassengerKind = keyof typeof PASSENGERS;
export const PASSENGER_KINDS = Object.keys(PASSENGERS) as PassengerKind[];

export const PASSENGER_UNLOCK_TIER: Record<PassengerKind, GarageTier> = {
  regular: 1,
  impatient: 1,
  vip: 1,
  thrill: 2,
  tourist: 3,
  group: 4,
  nervous: 5,
};

export function isPassengerUnlocked(kind: PassengerKind, tier: GarageTier): boolean {
  return PASSENGER_UNLOCK_TIER[kind] <= tier;
}

export function unlockedPassengersForTier(tier: GarageTier): PassengerKind[] {
  return PASSENGER_KINDS.filter((kind) => PASSENGER_UNLOCK_TIER[kind] <= tier);
}

export function newlyUnlockedPassengers(tierBefore: number, tierAfter: number): PassengerKind[] {
  if (!(tierAfter > tierBefore)) return [];
  return PASSENGER_KINDS.filter(
    (kind) => PASSENGER_UNLOCK_TIER[kind] > tierBefore && PASSENGER_UNLOCK_TIER[kind] <= tierAfter,
  ).sort((a, b) => PASSENGER_UNLOCK_TIER[a] - PASSENGER_UNLOCK_TIER[b]);
}

export const NERVOUS = { calmShare: 1, scareShare: 0.25, scareCooldownSeconds: 1.5 } as const;
export const TOURIST = { sightRadius: 45, sightTip: 4, maxSights: 4 } as const;
export const GROUP = {
  minStops: 2,
  maxStops: 3,
  legMinDistance: 200,
  legMaxDistance: 700,
  bonusPerStop: 4,
  timeBonusFactor: 0.5,
} as const;
export const VIP = { closingSpeedFactor: 0.5, pickupImmunitySeconds: 1 } as const;

export function pickPassenger(roll: number, allowed?: readonly PassengerKind[]): PassengerKind {
  const pool = allowed && allowed.length > 0 ? allowed : PASSENGER_KINDS;
  const fallback = pool[0] ?? "regular";
  if (!(roll >= 0 && roll < 1)) return fallback;
  const total = pool.reduce((sum, kind) => sum + PASSENGERS[kind].share, 0);
  if (total <= 0) return fallback;
  let cumulative = 0;
  for (const kind of pool) {
    cumulative += PASSENGERS[kind].share;
    if (roll * total < cumulative) return kind;
  }
  return fallback;
}

export function baseFare(distance: number): number {
  return FARE_BASE + distance * FARE_PER_METER;
}
