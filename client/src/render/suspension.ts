import { wrapAngle } from "@taxiworld/shared";

export interface SpringSettings {
  stiffness: number;
  damping: number;
}

const MAX_STEP = 1 / 120;

export class Spring {
  value = 0;
  velocity = 0;

  constructor(private readonly settings: SpringSettings) {}

  step(target: number, dt: number): number {
    if (!(dt > 0)) return this.value;
    const steps = Math.ceil(dt / MAX_STEP);
    const h = dt / steps;
    const { stiffness, damping } = this.settings;
    for (let i = 0; i < steps; i++) {
      this.velocity += (-stiffness * (this.value - target) - damping * this.velocity) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  impulse(velocity: number): void {
    this.velocity += velocity;
  }

  reset(): void {
    this.value = 0;
    this.velocity = 0;
  }
}

export interface BodyInput {
  forward: number;
  heading: number;
  z: number;
  airborne: boolean;
  drifting: boolean;
  boosting?: boolean;
}

export type PunchKind = "boost" | "jump" | "land" | "pickup" | "impact";

export interface BodyPose {
  roll: number;
  pitch: number;
  heave: number;
  squash: number;
  stretchX: number;
  stretchY: number;
  wheelie: number;
}

export interface BodyTuning {
  rollPerAccel: number;
  pitchPerAccel: number;
  driftRoll: number;
  maxRoll: number;
  maxPitch: number;
}

export const CAB_BODY: BodyTuning = {
  rollPerAccel: 0.0095,
  pitchPerAccel: 0.0085,
  driftRoll: 0.07,
  maxRoll: 0.21,
  maxPitch: 0.14,
};

const ROLL_SPRING: SpringSettings = { stiffness: 58, damping: 6.2 };
const PITCH_SPRING: SpringSettings = { stiffness: 68, damping: 6.5 };
const HEAVE_SPRING: SpringSettings = { stiffness: 105, damping: 6.4 };
const STRETCH_X_SPRING: SpringSettings = { stiffness: 170, damping: 10.5 };
const STRETCH_Y_SPRING: SpringSettings = { stiffness: 190, damping: 11 };
const MAX_STRETCH_X = 0.12;
const MAX_STRETCH_Y_UP = 0.14;
const MAX_STRETCH_Y_DOWN = 0.16;
const MAX_ACCEL = 30;
const MAX_VERTICAL_ACCEL = 40;
const HEAVE_PER_ACCEL = 0.005;
const MAX_HEAVE = 0.18;
const LANDING_GAIN = 0.2;
const MAX_LANDING_KICK = 1.6;
const SQUASH_PER_METRE = 1.05;
const MAX_SQUASH = 0.18;
const BOOST_SQUAT_PITCH = 0.055;
const WHEELIE_IMPULSE = 1.69;
const WHEELIE_GRAVITY = 10.5;
const MAX_WHEELIE = 0.2;
const WHEELIE_AIR_DECAY = 10;
const TELEPORT_METRES = 3;
const TELEPORT_YAW = 1.2;
const STALE_SECONDS = 0.25;
const HOLD_SECONDS = 0.08;
const ACCEL_SMOOTHING = 14;

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

export class BodyDynamics {
  private readonly roll = new Spring(ROLL_SPRING);
  private readonly pitch = new Spring(PITCH_SPRING);
  private readonly heave = new Spring(HEAVE_SPRING);
  private readonly stretchX = new Spring(STRETCH_X_SPRING);
  private readonly stretchY = new Spring(STRETCH_Y_SPRING);
  private last: BodyInput | undefined;
  private pending = 0;
  private verticalSpeed = 0;
  private lateral = 0;
  private longitudinal = 0;
  private vertical = 0;
  private wheelieAngle = 0;
  private wheelieVelocity = 0;

  constructor(private readonly tuning: BodyTuning = CAB_BODY) {}

  update(input: BodyInput, dt: number): BodyPose {
    if (dt > 0) this.sample(input, dt);
    const { tuning } = this;
    const lean = input.drifting && !input.airborne ? Math.sign(this.lateral) * tuning.driftRoll : 0;
    const rollTarget = input.airborne
      ? 0
      : clamp(this.lateral * tuning.rollPerAccel + lean, tuning.maxRoll);
    const boostSquat = input.boosting && !input.airborne ? BOOST_SQUAT_PITCH : 0;
    const pitchTarget = input.airborne
      ? 0
      : clamp(this.longitudinal * tuning.pitchPerAccel + boostSquat, tuning.maxPitch);
    const heaveTarget = input.airborne ? 0 : clamp(-this.vertical * HEAVE_PER_ACCEL, MAX_HEAVE);
    this.stepWheelie(input.airborne, dt);
    const roll = this.roll.step(rollTarget, dt);
    const pitch = this.pitch.step(pitchTarget, dt);
    const heave = clamp(this.heave.step(heaveTarget, dt), MAX_HEAVE * 1.5);
    const stretchX = clamp(this.stretchX.step(0, dt), MAX_STRETCH_X);
    const stretchY = Math.min(
      MAX_STRETCH_Y_UP,
      Math.max(-MAX_STRETCH_Y_DOWN, this.stretchY.step(0, dt)),
    );
    return {
      roll: clamp(roll, tuning.maxRoll * 1.4),
      pitch: clamp(pitch, tuning.maxPitch * 1.4),
      heave,
      squash: clamp(-heave * SQUASH_PER_METRE, MAX_SQUASH),
      stretchX,
      stretchY,
      wheelie: this.wheelieAngle,
    };
  }

  punch(kind: PunchKind, strength = 1): void {
    const s = Math.max(0, strength);
    if (s === 0) return;
    switch (kind) {
      case "boost":
        this.stretchX.impulse(1.4 * s);
        this.stretchY.impulse(-0.9 * s);
        this.pitch.impulse(0.85 * s);
        this.wheelieVelocity = Math.max(this.wheelieVelocity, WHEELIE_IMPULSE * s);
        return;
      case "jump":
        this.stretchY.impulse(1.2 * s);
        this.stretchX.impulse(-0.5 * s);
        return;
      case "land":
        this.stretchY.impulse(-2.1 * s);
        this.stretchX.impulse(1.1 * s);
        return;
      case "pickup":
        this.stretchY.impulse(1.3 * s);
        this.stretchX.impulse(-0.5 * s);
        return;
      case "impact":
        this.stretchX.impulse(-1.7 * s);
        this.stretchY.impulse(1.0 * s);
        return;
    }
  }

  get lateralAccel(): number {
    return this.lateral;
  }

  reset(): void {
    this.roll.reset();
    this.pitch.reset();
    this.heave.reset();
    this.stretchX.reset();
    this.stretchY.reset();
    this.last = undefined;
    this.pending = 0;
    this.verticalSpeed = 0;
    this.lateral = 0;
    this.longitudinal = 0;
    this.vertical = 0;
    this.wheelieAngle = 0;
    this.wheelieVelocity = 0;
  }

  private stepWheelie(airborne: boolean, dt: number): void {
    if (!(dt > 0)) return;
    if (airborne) {
      this.wheelieAngle *= Math.exp(-WHEELIE_AIR_DECAY * dt);
      this.wheelieVelocity = 0;
      return;
    }
    if (this.wheelieAngle <= 0 && this.wheelieVelocity <= 0) return;
    const steps = Math.ceil(dt / MAX_STEP);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.wheelieVelocity -= WHEELIE_GRAVITY * h;
      this.wheelieAngle += this.wheelieVelocity * h;
      if (this.wheelieAngle > MAX_WHEELIE) {
        this.wheelieAngle = MAX_WHEELIE;
        this.wheelieVelocity = Math.min(0, this.wheelieVelocity);
      }
      if (this.wheelieAngle <= 0) {
        const impact = Math.min(1.2, Math.abs(this.wheelieVelocity) / WHEELIE_IMPULSE);
        this.wheelieAngle = 0;
        this.wheelieVelocity = 0;
        if (impact > 0.15) {
          this.heave.impulse(-0.65 * impact);
          this.pitch.impulse(-0.55 * impact);
          this.stretchY.impulse(-0.85 * impact);
        }
        break;
      }
    }
  }

  private sample(input: BodyInput, dt: number): void {
    const last = this.last;
    this.pending += dt;
    const blend = 1 - Math.exp(-ACCEL_SMOOTHING * dt);
    if (!last || this.pending > STALE_SECONDS) {
      this.last = { ...input };
      this.pending = 0;
      this.verticalSpeed = 0;
      this.relax(1);
      return;
    }
    const moved =
      input.forward !== last.forward || input.heading !== last.heading || input.z !== last.z;
    if (!moved) {
      if (this.pending > HOLD_SECONDS) this.relax(blend);
      return;
    }
    const span = this.pending;
    this.pending = 0;
    const yaw = wrapAngle(input.heading - last.heading);
    const dz = input.z - last.z;
    if (Math.abs(dz) > TELEPORT_METRES || Math.abs(yaw) > TELEPORT_YAW) {
      this.last = { ...input };
      this.verticalSpeed = 0;
      return;
    }
    const verticalSpeed = dz / span;
    const lateral = clamp(input.forward * (yaw / span), MAX_ACCEL);
    const longitudinal = clamp((input.forward - last.forward) / span, MAX_ACCEL);
    const vertical = last.airborne
      ? 0
      : clamp((verticalSpeed - this.verticalSpeed) / span, MAX_VERTICAL_ACCEL);
    if (last.airborne && !input.airborne) {
      const fall = Math.min(0, this.verticalSpeed);
      this.heave.impulse(Math.max(-MAX_LANDING_KICK, fall * LANDING_GAIN));
    }
    this.lateral += (lateral - this.lateral) * blend;
    this.longitudinal += (longitudinal - this.longitudinal) * blend;
    this.vertical += (vertical - this.vertical) * blend;
    this.verticalSpeed = verticalSpeed;
    this.last = { ...input };
  }

  private relax(blend: number): void {
    this.lateral -= this.lateral * blend;
    this.longitudinal -= this.longitudinal * blend;
    this.vertical -= this.vertical * blend;
  }
}
