import { trailReach } from "./trailReach.ts";

export interface CabFxInput {
  speed: number;
  topSpeed: number;
  drifting: boolean;
  handbrake: boolean;
  airborne: boolean;
  airTime: number;
  dashCooldown: number;
  turbo: boolean;
}

export interface CabFx {
  smokeRate: number;
  sparkRate: number;
  skidding: boolean;
  dashed: boolean;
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
const DASH_JUMP = 0.25;
const BOOST_SECONDS = 0.6;
const LANDING_MIN_AIR = 0.35;
const LINES_FROM = 0.86;
const LINES_FULL = 1.05;
export const ONSET_WAIT_SECONDS = 0.2;

function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

export class CabFxTracker {
  private lastDashCooldown = 0;
  private wasAirborne = false;
  private airTime = 0;
  private boostLeft = 0;
  private wasBoosting = false;
  private wasTurbo = false;

  update(input: CabFxInput, dt: number): CabFx {
    const dashed = input.dashCooldown > this.lastDashCooldown + DASH_JUMP;
    this.lastDashCooldown = input.dashCooldown;
    if (dashed) this.boostLeft = BOOST_SECONDS;
    else this.boostLeft = Math.max(0, this.boostLeft - dt);

    const landed = !input.airborne && this.wasAirborne;
    const landedAfter = landed && this.airTime >= LANDING_MIN_AIR ? this.airTime : 0;
    this.airTime = input.airborne ? input.airTime : 0;
    this.wasAirborne = input.airborne;

    const speed = Math.abs(input.speed);
    const ratio = input.topSpeed > 0 ? speed / input.topSpeed : 0;
    const skidding =
      !input.airborne && (input.drifting || input.handbrake) && speed > SKID_MIN_SPEED;
    const boost = input.turbo || this.boostLeft > 0;
    const onset = dashed || (boost && !this.wasBoosting) || (input.turbo && !this.wasTurbo);
    this.wasBoosting = boost;
    this.wasTurbo = input.turbo;
    const dashPush = this.boostLeft / BOOST_SECONDS;
    return {
      smokeRate: skidding ? SMOKE_BASE + SMOKE_PER_SPEED * Math.min(1, ratio) : 0,
      sparkRate:
        skidding && speed > SPARK_MIN_SPEED ? SPARK_BASE + SPARK_PER_SPEED * Math.min(1, ratio) : 0,
      skidding,
      dashed,
      onset,
      landedAfter,
      boost,
      trailReach: trailReach(ratio, boost, this.airTime),
      airborne: input.airborne,
      speedLines: input.turbo ? 1 : Math.max(ramp(ratio, LINES_FROM, LINES_FULL), dashPush * 0.7),
    };
  }

  reset(): void {
    this.lastDashCooldown = 0;
    this.wasAirborne = false;
    this.airTime = 0;
    this.boostLeft = 0;
    this.wasBoosting = false;
    this.wasTurbo = false;
  }
}

export class OnsetGate {
  fired = false;
  private waiting = false;
  private waited = 0;

  get pending(): boolean {
    return this.waiting;
  }

  update(onset: boolean, granted: boolean, dt: number): void {
    if (onset) {
      this.waiting = true;
      this.waited = 0;
    } else if (this.waiting) {
      this.waited += dt;
    }
    this.fired = this.waiting && (granted || this.waited >= ONSET_WAIT_SECONDS);
    if (this.fired) this.waiting = false;
  }

  reset(): void {
    this.fired = false;
    this.waiting = false;
  }
}
