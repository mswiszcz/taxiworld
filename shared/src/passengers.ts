import { FARE_BASE, FARE_PER_METER } from "./constants.ts";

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

export const NERVOUS = { calmShare: 1, scareShare: 0.25, scareCooldownSeconds: 1.5 } as const;
export const TOURIST = { sightRadius: 45, sightTip: 4, maxSights: 4 } as const;
export const GROUP = {
  minStops: 2,
  maxStops: 3,
  legMinDistance: 150,
  legMaxDistance: 700,
  bonusPerStop: 4,
  timeBonusFactor: 0.5,
} as const;
export const VIP = { closingSpeedFactor: 0.5, pickupImmunitySeconds: 1 } as const;

export function pickPassenger(roll: number): PassengerKind {
  if (!(roll >= 0 && roll < 1)) return "regular";
  const total = PASSENGER_KINDS.reduce((sum, kind) => sum + PASSENGERS[kind].share, 0);
  let cumulative = 0;
  for (const kind of PASSENGER_KINDS) {
    cumulative += PASSENGERS[kind].share;
    if (roll * total < cumulative) return kind;
  }
  return "regular";
}

export function baseFare(distance: number): number {
  return FARE_BASE + distance * FARE_PER_METER;
}
