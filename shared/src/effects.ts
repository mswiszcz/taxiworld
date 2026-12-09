import type { DriveInput } from "./physics.ts";
import type { CarSpec } from "./roster.ts";

export const EFFECT_KINDS = [
  "turbo",
  "spin",
  "slick",
  "shield",
  "horn",
  "fog",
  "doubleDecker",
] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

export interface ActiveEffect {
  kind: EffectKind;
  remaining: number;
}

export const TURBO_MAX_SPEED_FACTOR = 1.3;
export const TURBO_ACCELERATION_FACTOR = 2;
export const DOUBLE_DECKER_MASS_FACTOR = 4;
export const SLICK_GRIP_FACTOR = 0.3;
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
  if (hasEffect(effects, "turbo")) {
    modified.maxSpeed *= TURBO_MAX_SPEED_FACTOR;
    modified.acceleration *= TURBO_ACCELERATION_FACTOR;
  }
  if (hasEffect(effects, "doubleDecker")) modified.mass *= DOUBLE_DECKER_MASS_FACTOR;
  if (hasEffect(effects, "slick")) {
    modified.grip = spec.driftGrip * SLICK_GRIP_FACTOR;
    modified.driftGrip = spec.driftGrip * SLICK_GRIP_FACTOR;
  }
  const spin = remainingOf(effects, "spin");
  if (spin > 0) {
    driven = {
      ...input,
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
