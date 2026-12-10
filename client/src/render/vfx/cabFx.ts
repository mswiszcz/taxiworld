import { driftBoostTier, type DriftBoostTier } from "@taxiworld/shared";
import { MAX_REACH, trailReach } from "./trailReach.ts";

export interface CabFxInput {
  speed: number;
  topSpeed: number;
  drifting: boolean;
  driftCharge?: number;
  handbrake: boolean;
  throttle: number;
  forwardSpeed: number;
  lateralSpeed?: number;
  airborne: boolean;
  airTime: number;
  boosting: boolean;
  overdrive: boolean;
  onGround?: boolean;
}

export interface CabFx {
  smokeRate: number;
  dustRate: number;
  sparkRate: number;
  driftTier: DriftBoostTier;
  lateralSpeed?: number;
  skidding: boolean;
  marking: boolean;
  markStrength: number;
  ignited: boolean;
  onset: boolean;
  landedAfter: number;
  boost: boolean;
  trailReach: number;
  airborne: boolean;
  airTime?: number;
  speedLines: number;
}

const SKID_MIN_SPEED = 8;
const BRAKE_MARK_THROTTLE = -0.5;
const BRAKE_MARK_FORWARD = 10;
const LAUNCH_MARK_THROTTLE = 0.8;
const LAUNCH_MARK_SPEED = 8;
const SMOKE_BASE = 12;
const SMOKE_PER_SPEED = 22;
const DUST_BASE = 16;
const DUST_PER_SPEED = 30;
const BRAKE_MARK_STRENGTH = 0.45;
const LAUNCH_MARK_STRENGTH = 0.3;
const SPARK_MIN_SPEED = 14;
const SPARK_BASE = 220;
const SPARK_PER_SPEED = 200;
const AFTERGLOW_SECONDS = 0.3;
const LANDING_MIN_AIR = 0.35;
const LINES_FROM = 0.86;
const LINES_FULL = 1.05;

function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

export class CabFxTracker {
  private wasBoosting = false;
  private wasAirborne = false;
  private airTime = 0;
  private afterglow = 0;
  private wasOverdrive = false;

  update(input: CabFxInput, dt: number): CabFx {
    const ignited = input.boosting && !this.wasBoosting && this.afterglow === 0;
    this.wasBoosting = input.boosting;
    this.afterglow = input.boosting ? 1 : Math.max(0, this.afterglow - dt / AFTERGLOW_SECONDS);

    const landed = !input.airborne && this.wasAirborne;
    const landedAfter = landed && this.airTime >= LANDING_MIN_AIR ? this.airTime : 0;
    this.airTime = input.airborne ? input.airTime : 0;
    this.wasAirborne = input.airborne;

    const speed = Math.abs(input.speed);
    const ratio = input.topSpeed > 0 ? speed / input.topSpeed : 0;
    const skidding =
      !input.airborne && (input.drifting || input.handbrake) && speed > SKID_MIN_SPEED;
    const hardBraking =
      input.throttle <= BRAKE_MARK_THROTTLE && input.forwardSpeed >= BRAKE_MARK_FORWARD;
    const launching =
      (input.throttle >= LAUNCH_MARK_THROTTLE || input.boosting) &&
      speed < LAUNCH_MARK_SPEED &&
      input.forwardSpeed >= -0.5;
    const marking = !input.airborne && (skidding || hardBraking || launching);
    const driftTier: DriftBoostTier =
      !input.airborne && input.drifting ? driftBoostTier(input.driftCharge ?? 0) : 0;
    const baseSparks = SPARK_BASE + SPARK_PER_SPEED * Math.min(1, ratio);
    const sparkRate =
      driftTier > 0
        ? baseSparks * (driftTier === 2 ? 1.25 : 1)
        : skidding && speed > SPARK_MIN_SPEED
          ? baseSparks
          : 0;
    const boost = input.overdrive || input.boosting;
    const onset = ignited || (input.overdrive && !this.wasOverdrive);
    this.wasOverdrive = input.overdrive;
    const tierBoost = driftTier === 2 ? 1.7 : driftTier === 1 ? 1.3 : 1;
    const dustRate =
      skidding && input.onGround
        ? (DUST_BASE + DUST_PER_SPEED * Math.min(1, ratio)) * tierBoost
        : 0;
    const markStrength = !marking
      ? 0
      : skidding
        ? Math.min(1, (0.7 + 0.3 * Math.min(1, ratio)) * tierBoost)
        : hardBraking
          ? BRAKE_MARK_STRENGTH
          : LAUNCH_MARK_STRENGTH;
    return {
      smokeRate: skidding ? SMOKE_BASE + SMOKE_PER_SPEED * Math.min(1, ratio) : 0,
      dustRate,
      sparkRate,
      driftTier,
      lateralSpeed: input.lateralSpeed ?? 0,
      skidding,
      marking,
      markStrength,
      ignited,
      onset,
      landedAfter,
      boost,
      trailReach: Math.max(
        trailReach(ratio, input.overdrive, this.airTime),
        this.afterglow * MAX_REACH,
      ),
      airborne: input.airborne,
      airTime: this.airTime,
      speedLines: input.overdrive
        ? 1
        : Math.max(ramp(ratio, LINES_FROM, LINES_FULL), this.afterglow * 0.7),
    };
  }

  reset(): void {
    this.wasBoosting = false;
    this.wasAirborne = false;
    this.airTime = 0;
    this.afterglow = 0;
    this.wasOverdrive = false;
  }
}
