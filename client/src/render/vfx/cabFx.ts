import { MAX_REACH, trailReach } from "./trailReach.ts";

export interface CabFxInput {
  speed: number;
  topSpeed: number;
  drifting: boolean;
  handbrake: boolean;
  airborne: boolean;
  airTime: number;
  boosting: boolean;
  turbo: boolean;
}

export interface CabFx {
  smokeRate: number;
  sparkRate: number;
  skidding: boolean;
  ignited: boolean;
  onset: boolean;
  landedAfter: number;
  boost: boolean;
  trailReach: number;
  airborne: boolean;
  speedLines: number;
}

const SKID_MIN_SPEED = 8;
const SMOKE_BASE = 12;
const SMOKE_PER_SPEED = 22;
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
  private wasTurbo = false;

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
    const boost = input.turbo || input.boosting;
    const onset = ignited || (input.turbo && !this.wasTurbo);
    this.wasTurbo = input.turbo;
    return {
      smokeRate: skidding ? SMOKE_BASE + SMOKE_PER_SPEED * Math.min(1, ratio) : 0,
      sparkRate:
        skidding && speed > SPARK_MIN_SPEED ? SPARK_BASE + SPARK_PER_SPEED * Math.min(1, ratio) : 0,
      skidding,
      ignited,
      onset,
      landedAfter,
      boost,
      trailReach: Math.max(
        trailReach(ratio, input.turbo, this.airTime),
        this.afterglow * MAX_REACH,
      ),
      airborne: input.airborne,
      speedLines: input.turbo
        ? 1
        : Math.max(ramp(ratio, LINES_FROM, LINES_FULL), this.afterglow * 0.7),
    };
  }

  reset(): void {
    this.wasBoosting = false;
    this.wasAirborne = false;
    this.airTime = 0;
    this.afterglow = 0;
    this.wasTurbo = false;
  }
}
