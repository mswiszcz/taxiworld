import { FARE_BASE, FARE_PER_METER } from "./constants.ts";
import type { DriveInput } from "./physics.ts";
import type { CarSpec } from "./roster.ts";

export const PASSENGERS = {
  regular: { label: "Regular", pitch: "", share: 38, timeFactor: 1, fareFactor: 1, tipFactor: 1 },
  impatient: {
    label: "In a Hurry",
    pitch: "Short timer, big pay",
    share: 14,
    timeFactor: 0.7,
    fareFactor: 2.5,
    tipFactor: 1,
  },
  vip: {
    label: "VIP",
    pitch: "Double fare. Easy to steal",
    share: 8,
    timeFactor: 1,
    fareFactor: 2,
    tipFactor: 1,
  },
  group: {
    label: "Group",
    pitch: "Several drop-offs",
    share: 10,
    timeFactor: 1,
    fareFactor: 1,
    tipFactor: 1,
  },
  menace: {
    label: "Wrecking Crew",
    pitch: "Smash traffic for combo & bonus",
    share: 15,
    timeFactor: 1.1,
    fareFactor: 1,
    tipFactor: 1,
  },
  drifter: {
    label: "Drift Sensei",
    pitch: "Turbo drifts stack +20% fare",
    share: 15,
    timeFactor: 1.1,
    fareFactor: 1,
    tipFactor: 1,
  },
} as const;
export type PassengerKind = keyof typeof PASSENGERS;
export const PASSENGER_KINDS = Object.keys(PASSENGERS) as PassengerKind[];

export const GROUP = {
  minStops: 2,
  maxStops: 3,
  legMinDistance: 200,
  legMaxDistance: 700,
  bonusPerStop: 4,
  timeBonusFactor: 0.5,
} as const;
export const VIP = { closingSpeedFactor: 0.5, pickupImmunitySeconds: 1 } as const;
export const MENACE = {
  knockMoney: 3,
  knockNitroRefill: 0.1,
  knockFlingMultiplier: 1.5,
  smashTipMultiplier: 3,
  knockCooldownSeconds: 1,
} as const;
export const DRIFTER = {
  driftChargeMultiplier: 1.35,
  driftGripMultiplier: 0.9,
  fareBonusPerRelease: 0.2,
  maxStacks: 5,
  sparkRadius: 6,
  sparkSoapySeconds: 0.35,
  sparkCooldownSeconds: 2,
} as const;

/** Applies the active passenger's deterministic driving modifier (server + client predictor). */
export function applyPassengerPhysics(
  spec: CarSpec,
  input: DriveInput,
  passenger: PassengerKind | null | undefined,
): { spec: CarSpec; input: DriveInput } {
  if (passenger !== "drifter") return { spec, input };
  return {
    spec: { ...spec, driftGrip: spec.driftGrip * DRIFTER.driftGripMultiplier },
    input: {
      ...input,
      driftChargeFactor: (input.driftChargeFactor ?? 1) * DRIFTER.driftChargeMultiplier,
    },
  };
}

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
