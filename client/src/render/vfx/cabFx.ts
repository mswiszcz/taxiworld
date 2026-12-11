import { driftBoostTier, type CarId, type DriftBoostTier } from "@taxiworld/shared";
import { Gearbox } from "../../audio/gearbox.ts";
import { MAX_REACH, trailReach } from "./trailReach.ts";

const ELECTRIC_CARS: ReadonlySet<CarId> = new Set(["float", "cart", "ecar"]);

export function isElectricCar(car: CarId): boolean {
  return ELECTRIC_CARS.has(car);
}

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
  boostHeld?: boolean;
  overdrive: boolean;
  slingshot?: boolean;
  onGround?: boolean;
  braking?: boolean;
  electric?: boolean;
}

export interface CabFx {
  smokeRate: number;
  dustRate: number;
  sparkRate: number;
  driftTier: DriftBoostTier;
  driftTierUp?: DriftBoostTier;
  lateralSpeed?: number;
  skidding: boolean;
  marking: boolean;
  markStrength: number;
  ignited: boolean;
  onset: boolean;
  backfire?: boolean;
  brakingGlow?: boolean;
  landedAfter: number;
  boost: boolean;
  slingshot?: boolean;
  trailReach: number;
  airborne: boolean;
  airTime?: number;
  speed?: number;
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
const BURBLE_COOLDOWN_S = 0.65;
const BRAKE_GLOW_SPEED = 6;

function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

export class CabFxTracker {
  private readonly gearbox = new Gearbox();
  private wasBoosting = false;
  private wasAirborne = false;
  private wasLaunching = false;
  private lastDriftTier: DriftBoostTier = 0;
  private lastThrottle = 0;
  private burbleCooldown = 0;
  private airTime = 0;
  private afterglow = 0;
  private wasOverdrive = false;

  update(input: CabFxInput, dt: number): CabFx {
    this.burbleCooldown = Math.max(0, this.burbleCooldown - dt);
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
    const driftTierUp: DriftBoostTier =
      !input.airborne && input.drifting && driftTier > this.lastDriftTier ? driftTier : 0;
    this.lastDriftTier = !input.airborne && input.drifting ? driftTier : 0;

    const note = this.gearbox.update(ratio, input.airborne ? 1 : input.throttle);
    const upshiftPop = note.shifted === 1 && input.throttle > 0.25 && input.forwardSpeed > 2;
    const launchPop = launching && !this.wasLaunching;
    const lifted = this.lastThrottle > 0.45 && input.throttle <= 0.05 && note.rpm > 0.52;
    const downshiftPop = note.shifted === -1 && input.throttle <= 0.1;
    let burblePop = false;
    if (
      (lifted || downshiftPop) &&
      this.burbleCooldown <= 0 &&
      !input.airborne &&
      !input.electric &&
      speed > 4
    ) {
      burblePop = true;
      this.burbleCooldown = BURBLE_COOLDOWN_S;
    }
    this.wasLaunching = launching;
    this.lastThrottle = input.throttle;
    const backfire = !input.electric && !input.airborne && (upshiftPop || launchPop || burblePop);
    const brakingGlow =
      Boolean(input.braking) && !input.airborne && input.forwardSpeed > BRAKE_GLOW_SPEED;

    const baseSparks = SPARK_BASE + SPARK_PER_SPEED * Math.min(1, ratio);
    const sparkRate =
      driftTier > 0
        ? baseSparks * (driftTier === 2 ? 1.25 : 1)
        : skidding && speed > SPARK_MIN_SPEED
          ? baseSparks
          : 0;
    const boost = input.overdrive || input.boosting || Boolean(input.slingshot);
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
      driftTierUp,
      lateralSpeed: input.lateralSpeed ?? 0,
      skidding,
      marking,
      markStrength,
      ignited,
      onset,
      backfire,
      brakingGlow,
      landedAfter,
      boost,
      slingshot: Boolean(input.slingshot),
      trailReach: Math.max(
        input.slingshot ? MAX_REACH : trailReach(ratio, input.overdrive, this.airTime),
        this.afterglow * MAX_REACH,
      ),
      airborne: input.airborne,
      airTime: this.airTime,
      speed,
      speedLines: input.overdrive
        ? 1
        : Math.max(
            ramp(ratio, LINES_FROM, LINES_FULL),
            this.afterglow * 0.7,
            input.slingshot ? 0.68 : 0,
          ),
    };
  }

  reset(): void {
    this.gearbox.reset();
    this.wasBoosting = false;
    this.wasAirborne = false;
    this.wasLaunching = false;
    this.lastDriftTier = 0;
    this.lastThrottle = 0;
    this.burbleCooldown = 0;
    this.airTime = 0;
    this.afterglow = 0;
    this.wasOverdrive = false;
  }
}
