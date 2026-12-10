import type { DriveInput } from "./physics.ts";
import { ITEMS } from "./constants.ts";
import type { CarSpec } from "./roster.ts";

export const EFFECT_KINDS = [
  "juggernaut",
  "magnet",
  "overdrive",
  "freezeClock",
  "spin",
  "escort",
  "pinball",
  "hover",
  "midas",
  "phantomFleet",
  "driftStorm",
] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

export interface ActiveEffect {
  kind: EffectKind;
  remaining: number;
}

export const DOUBLE_DECKER_MASS_FACTOR = 4;
export const OVERDRIVE_MAX_SPEED_FACTOR = 1.45;
export const OVERDRIVE_ACCELERATION_FACTOR = 2.2;
export const SPIN_STEER_HZ = 1.5;

export function hasEffect(effects: readonly ActiveEffect[], kind: EffectKind): boolean {
  return effects.some((effect) => effect.kind === kind && effect.remaining > 0);
}

function remainingOf(effects: readonly ActiveEffect[], kind: EffectKind): number {
  return effects.reduce(
    (longest, effect) => (effect.kind === kind ? Math.max(longest, effect.remaining) : longest),
    0,
  );
}

export function applyEffects(
  spec: CarSpec,
  input: DriveInput,
  effects: readonly ActiveEffect[],
): { spec: CarSpec; input: DriveInput } {
  if (effects.length === 0) return { spec, input };
  const modified = { ...spec };
  let driven = input;
  if (hasEffect(effects, "overdrive")) {
    modified.maxSpeed *= OVERDRIVE_MAX_SPEED_FACTOR;
    modified.acceleration *= OVERDRIVE_ACCELERATION_FACTOR;
  }
  if (hasEffect(effects, "juggernaut")) modified.mass *= DOUBLE_DECKER_MASS_FACTOR;
  if (hasEffect(effects, "hover")) driven = { ...driven, hover: true };
  if (hasEffect(effects, "pinball")) driven = { ...driven, pinball: true };
  if (hasEffect(effects, "driftStorm")) {
    driven = { ...driven, driftChargeFactor: ITEMS.driftStorm.chargeFactor };
  }
  const spin = remainingOf(effects, "spin");
  if (spin > 0) {
    driven = {
      ...driven,
      throttle: 0,
      handbrake: true,
      nitro: false,
      steer: Math.sin(spin * 2 * Math.PI * SPIN_STEER_HZ) >= 0 ? 1 : -1,
      spinning: true,
    };
  }
  return { spec: modified, input: driven };
}

export function tickEffects(effects: ActiveEffect[], dt: number): ActiveEffect[] {
  return effects
    .map((effect) => ({ kind: effect.kind, remaining: effect.remaining - dt }))
    .filter((effect) => effect.remaining > 1e-9);
}

export function addEffect(effects: ActiveEffect[], kind: EffectKind, seconds: number): void {
  const current = effects.find((effect) => effect.kind === kind);
  if (current) current.remaining = Math.max(current.remaining, seconds);
  else effects.push({ kind, remaining: seconds });
}
