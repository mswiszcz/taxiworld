import type { CarSpec } from "./roster.ts";

export const TUNING_SLOTS = ["engine", "suspension", "tyres", "body"] as const;
export type TuningSlot = (typeof TUNING_SLOTS)[number];

export type TunableStat =
  | "maxSpeed"
  | "acceleration"
  | "braking"
  | "turnRate"
  | "grip"
  | "driftGrip"
  | "mass"
  | "nitroThrust";

export const TUNING_PART_IDS = [
  "torqueCam",
  "longGears",
  "stiffSprings",
  "softDampers",
  "streetSlicks",
  "driftCompound",
  "bullBar",
  "carbonPanels",
  "shortShift",
  "coilovers",
  "semiSlicks",
  "rollCage",
] as const;
export type TuningPartId = (typeof TUNING_PART_IDS)[number];

export interface TuningPart {
  id: TuningPartId;
  slot: TuningSlot;
  name: string;
  blurb: string;
  price: number;
  modifiers: Partial<Record<TunableStat, number>>;
}

export const TUNING_PARTS: Record<TuningPartId, TuningPart> = {
  torqueCam: {
    id: "torqueCam",
    slot: "engine",
    name: "Torque Cam",
    blurb: "Pulls hard off the line, tops out lower.",
    price: 300,
    modifiers: { acceleration: 1.05, maxSpeed: 0.95 },
  },
  longGears: {
    id: "longGears",
    slot: "engine",
    name: "Long Gears",
    blurb: "Stretches the top end, slower to get going.",
    price: 300,
    modifiers: { maxSpeed: 1.03, acceleration: 0.94 },
  },
  stiffSprings: {
    id: "stiffSprings",
    slot: "suspension",
    name: "Stiff Springs",
    blurb: "Sharper turn-in, the back steps out less.",
    price: 200,
    modifiers: { turnRate: 1.04, driftGrip: 0.84 },
  },
  softDampers: {
    id: "softDampers",
    slot: "suspension",
    name: "Soft Dampers",
    blurb: "Settles into slides, slower to change direction.",
    price: 200,
    modifiers: { driftGrip: 1.12, turnRate: 0.93 },
  },
  streetSlicks: {
    id: "streetSlicks",
    slot: "tyres",
    name: "Street Slicks",
    blurb: "Bites hard on tarmac, lets go of the drift.",
    price: 180,
    modifiers: { grip: 1.05, driftGrip: 0.85 },
  },
  driftCompound: {
    id: "driftCompound",
    slot: "tyres",
    name: "Drift Compound",
    blurb: "Slides on command, gives up some bite.",
    price: 180,
    modifiers: { driftGrip: 1.12, grip: 0.92 },
  },
  bullBar: {
    id: "bullBar",
    slot: "body",
    name: "Bull Bar",
    blurb: "Heavier and tougher in bumps, slower to launch.",
    price: 240,
    modifiers: { mass: 1.15, acceleration: 0.95 },
  },
  carbonPanels: {
    id: "carbonPanels",
    slot: "body",
    name: "Carbon Panels",
    blurb: "Light and quick off the mark, shoved around by bumps.",
    price: 240,
    modifiers: { mass: 0.86, acceleration: 1.02 },
  },
  shortShift: {
    id: "shortShift",
    slot: "engine",
    name: "Short-Ratio Gearbox",
    blurb: "Snappy launches through the gears, trims top speed.",
    price: 380,
    modifiers: { acceleration: 1.07, maxSpeed: 0.94 },
  },
  coilovers: {
    id: "coilovers",
    slot: "suspension",
    name: "Street Coilovers",
    blurb: "Razor-sharp turn-in and road grip, snaps out of drifts.",
    price: 340,
    modifiers: { turnRate: 1.06, grip: 1.04, driftGrip: 0.72 },
  },
  semiSlicks: {
    id: "semiSlicks",
    slot: "tyres",
    name: "R-Compound Semi-Slicks",
    blurb: "Track-day bite under braking and corners, less drift slide.",
    price: 320,
    modifiers: { grip: 1.08, braking: 1.06, driftGrip: 0.74 },
  },
  rollCage: {
    id: "rollCage",
    slot: "body",
    name: "Outlaw Roll Cage",
    blurb: "Armoured chassis with extra nitro punch, weighs down top end.",
    price: 420,
    modifiers: { mass: 1.18, nitroThrust: 1.06, maxSpeed: 0.96 },
  },
};

export type TuningLoadout = Partial<Record<TuningSlot, TuningPartId>>;

const ROUNDING = 1000;

export function tunedSpec(base: CarSpec, loadout: TuningLoadout): CarSpec {
  const tuned: CarSpec = { ...base };
  for (const slot of TUNING_SLOTS) {
    const id = loadout[slot];
    if (!id) continue;
    const part = TUNING_PARTS[id];
    if (part.slot !== slot) continue;
    for (const [stat, multiplier] of Object.entries(part.modifiers)) {
      const key = stat as TunableStat;
      tuned[key] = Math.round(tuned[key] * multiplier! * ROUNDING) / ROUNDING;
    }
  }
  return tuned;
}

export function performanceIndex(spec: CarSpec): number {
  return (
    spec.maxSpeed ** 0.35 *
    spec.acceleration ** 0.25 *
    spec.turnRate ** 0.15 *
    spec.grip ** 0.1 *
    spec.driftGrip ** 0.05 *
    spec.braking ** 0.05 *
    spec.nitroThrust ** 0.05 *
    spec.mass ** 0.05
  );
}

export const MAX_PART_COST = 0.01;
