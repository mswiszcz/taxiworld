import type { DriveInput } from "./physics.ts";
import { ITEMS, SLIPSTREAM } from "./constants.ts";
import type { CarSpec } from "./roster.ts";

export const EFFECT_KINDS = [
  "juggernaut",
  "magnet",
  "overdrive",
  "spin",
  "pinball",
  "midas",
  "royalEscort",
  "tubeExpress",
  "driftStorm",
  "kaiju",
  "rc",
  "soapy",
  "sirenPlow",
  "hyper",
  "hyperGrip",
  "lowGrav",
  "superBumper",
  "oily",
  "policeSiren",
  "tourBus",
  "slingshot",
] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

export interface ActiveEffect {
  kind: EffectKind;
  remaining: number;
}

export const DOUBLE_DECKER_MASS_FACTOR = 4;
export const HEAVY_TRAFFIC_FLING_SPEED = 32;
export const SUPER_BUMPER_MASS_FACTOR = 3;
export const OVERDRIVE_MAX_SPEED_FACTOR = 1.45;
export const OVERDRIVE_ACCELERATION_FACTOR = 2.2;
export const SPIN_STEER_HZ = 1.5;
export const KAIJU_MASS_FACTOR = 4;
export const KAIJU_RADIUS_FACTOR = 1.4;
export const KAIJU_VISUAL_SCALE = 1.85;
export const RC_RADIUS_FACTOR = 0.6;
export const RC_VISUAL_SCALE = 0.5;
export const RC_TURN_RATE_FACTOR = 1.55;
export const RC_ACCEL_FACTOR = 1.55;
export const RC_MAX_SPEED_FACTOR = 1.15;
export const RC_GRIP_FACTOR = 1.5;
export const SOAPY_GRIP_FACTOR = 0.08;
export const SOAPY_DRIFT_GRIP_FACTOR = 0.1;
export const SOAPY_TURN_RATE_FACTOR = 1.35;
export const SOAPY_BRAKING_FACTOR = 0.45;
export const OILY_GRIP_FACTOR = 0.05;
export const OILY_DRIFT_GRIP_FACTOR = 0.06;
export const OILY_TURN_RATE_FACTOR = 1.5;
export const OILY_BRAKING_FACTOR = 0.3;
export const SIREN_PLOW_MASS_FACTOR = 2.5;
export const SIREN_PLOW_SPEED_FACTOR = 1.15;
export const SIREN_PLOW_ACCEL_FACTOR = 1.25;
export const SIREN_PLOW_FLING_SPEED = 30;
export const HYPER_MAX_SPEED_FACTOR = 2.0;
export const HYPER_ACCEL_FACTOR = 1.6;
export const HYPER_GRIP_ACCEL_FACTOR = 1.75;
export const HYPER_GRIP_FACTOR = 1.45;
export const HYPER_NITRO_REGEN_FACTOR = 3;
export const LOW_GRAV_FACTOR = 0.42;
export const POLICE_SIREN_MASS_FACTOR = 1.5;
export const POLICE_SIREN_SPEED_FACTOR = 1.08;
export const POLICE_SIREN_ACCEL_FACTOR = 1.15;
export const POLICE_SIREN_NITRO_REGEN_FACTOR = 1.5;
export const POLICE_SIREN_FLING_SPEED = 24;
export const TOUR_BUS_MASS_FACTOR = 2.5;
export const TOUR_BUS_SPEED_FACTOR = 1.05;
export const TOUR_BUS_ACCEL_FACTOR = 1.1;
export const TOUR_BUS_FLING_SPEED = 24;
export const SLINGSHOT_MAX_SPEED_FACTOR = SLIPSTREAM.slingshotSpeedFactor;
export const SLINGSHOT_ACCEL_FACTOR = SLIPSTREAM.slingshotAccelFactor;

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
  if (hasEffect(effects, "superBumper")) modified.mass *= SUPER_BUMPER_MASS_FACTOR;
  if (hasEffect(effects, "kaiju")) {
    modified.mass *= KAIJU_MASS_FACTOR;
    modified.radius *= KAIJU_RADIUS_FACTOR;
  }
  if (hasEffect(effects, "rc")) {
    modified.radius *= RC_RADIUS_FACTOR;
    modified.turnRate *= RC_TURN_RATE_FACTOR;
    modified.acceleration *= RC_ACCEL_FACTOR;
    modified.maxSpeed *= RC_MAX_SPEED_FACTOR;
    modified.grip *= RC_GRIP_FACTOR;
    modified.driftGrip *= RC_GRIP_FACTOR;
  }
  if (hasEffect(effects, "oily")) {
    modified.grip *= OILY_GRIP_FACTOR;
    modified.driftGrip *= OILY_DRIFT_GRIP_FACTOR;
    modified.turnRate *= OILY_TURN_RATE_FACTOR;
    modified.braking *= OILY_BRAKING_FACTOR;
    driven = { ...driven, soapy: true };
  } else if (hasEffect(effects, "soapy")) {
    modified.grip *= SOAPY_GRIP_FACTOR;
    modified.driftGrip *= SOAPY_DRIFT_GRIP_FACTOR;
    modified.turnRate *= SOAPY_TURN_RATE_FACTOR;
    modified.braking *= SOAPY_BRAKING_FACTOR;
    driven = { ...driven, soapy: true };
  }
  if (hasEffect(effects, "sirenPlow")) {
    modified.mass *= SIREN_PLOW_MASS_FACTOR;
    modified.maxSpeed *= SIREN_PLOW_SPEED_FACTOR;
    modified.acceleration *= SIREN_PLOW_ACCEL_FACTOR;
  }
  if (hasEffect(effects, "hyper")) {
    modified.maxSpeed *= HYPER_MAX_SPEED_FACTOR;
    modified.acceleration *= HYPER_ACCEL_FACTOR;
    driven = { ...driven, nitroRegenFactor: HYPER_NITRO_REGEN_FACTOR };
  }
  if (hasEffect(effects, "hyperGrip")) {
    modified.maxSpeed *= HYPER_MAX_SPEED_FACTOR;
    modified.acceleration *= HYPER_GRIP_ACCEL_FACTOR;
    modified.grip *= HYPER_GRIP_FACTOR;
    modified.driftGrip *= HYPER_GRIP_FACTOR;
    driven = { ...driven, nitroRegenFactor: HYPER_NITRO_REGEN_FACTOR };
  }
  if (hasEffect(effects, "lowGrav")) {
    driven = { ...driven, gravityFactor: LOW_GRAV_FACTOR };
  }
  if (hasEffect(effects, "policeSiren")) {
    modified.mass *= POLICE_SIREN_MASS_FACTOR;
    modified.maxSpeed *= POLICE_SIREN_SPEED_FACTOR;
    modified.acceleration *= POLICE_SIREN_ACCEL_FACTOR;
    driven = {
      ...driven,
      nitroRegenFactor: Math.max(driven.nitroRegenFactor ?? 1, POLICE_SIREN_NITRO_REGEN_FACTOR),
    };
  }
  if (hasEffect(effects, "tourBus")) {
    modified.mass *= TOUR_BUS_MASS_FACTOR;
    modified.maxSpeed *= TOUR_BUS_SPEED_FACTOR;
    modified.acceleration *= TOUR_BUS_ACCEL_FACTOR;
  }
  if (hasEffect(effects, "slingshot")) {
    modified.maxSpeed *= SLINGSHOT_MAX_SPEED_FACTOR;
    modified.acceleration *= SLINGSHOT_ACCEL_FACTOR;
  }
  if (hasEffect(effects, "tubeExpress")) {
    driven = { ...driven, tubeExpress: true };
  }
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

/** Returns true when `(targetX, targetY)` lies within the cab's front 180-degree half-circle arc. */
export function inFrontArc(
  originX: number,
  originY: number,
  heading: number,
  targetX: number,
  targetY: number,
): boolean {
  return (targetX - originX) * Math.cos(heading) + (targetY - originY) * Math.sin(heading) >= 0;
}
