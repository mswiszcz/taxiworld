import { KAIJU_VISUAL_SCALE, RC_VISUAL_SCALE } from "@taxiworld/shared";

export const JUGGERNAUT_ARROW_LIFT = 2.65;
export const JUGGERNAUT_TAG_LIFT = 2.3;
export const JUGGERNAUT_CAMERA_HEIGHT = 4.0;
export const SQUASH_OUT_SECONDS = 0.16;

export type MorphForm = "cab" | "bus";
export type ScaleMode = "normal" | "kaiju" | "rc";

export interface MorphPose {
  form: MorphForm;
  cabVisible: boolean;
  busVisible: boolean;
  scaleXZ: number;
  scaleY: number;
  lift: number;
  arrowLift: number;
  tagLift: number;
  swapped: boolean;
}

type MorphPhase = "settled" | "shrinking" | "bouncing";

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function stepSpring(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  h: number,
): [number, number] {
  const force = (target - value) * stiffness - velocity * damping;
  const nextVel = velocity + force * h;
  return [value + nextVel * h, nextVel];
}

/**
 * Coordinates the spongy squash-and-stretch spring transition between cab and Juggernaut bus,
 * keeping only one body visible at a time and lifting arrows/tags smoothly above the bus roof.
 */
export class JuggernautMorph {
  private form: MorphForm;
  private target: MorphForm;
  private phase: MorphPhase = "settled";
  private size = 1;
  private sizeVel = 0;
  private squash = 0;
  private squashVel = 0;
  private lift: number;
  private liftVel = 0;
  private shrinkElapsed = 0;
  private scaleMode: ScaleMode = "normal";
  private bodyScale = 1;
  private bodyScaleVel = 0;
  private scaleSquash = 0;
  private scaleSquashVel = 0;
  private scaleLift = 0;
  private scaleLiftVel = 0;

  constructor(
    private readonly reducedMotion = false,
    initialBus = false,
  ) {
    this.form = initialBus ? "bus" : "cab";
    this.target = this.form;
    this.lift = initialBus ? 1 : 0;
  }

  get tagLift(): number {
    return Math.max(0, this.lift, this.scaleLift) * JUGGERNAUT_TAG_LIFT;
  }

  reset(initialBus = false): void {
    this.form = initialBus ? "bus" : "cab";
    this.target = this.form;
    this.phase = "settled";
    this.size = 1;
    this.sizeVel = 0;
    this.squash = 0;
    this.squashVel = 0;
    this.lift = initialBus ? 1 : 0;
    this.liftVel = 0;
    this.shrinkElapsed = 0;
    this.scaleMode = "normal";
    this.bodyScale = 1;
    this.bodyScaleVel = 0;
    this.scaleSquash = 0;
    this.scaleSquashVel = 0;
    this.scaleLift = 0;
    this.scaleLiftVel = 0;
  }

  update(juggernaut: boolean, dt: number, scaleMode: ScaleMode = "normal"): MorphPose {
    const wanted: MorphForm = juggernaut ? "bus" : "cab";
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const targetBodyScale =
      scaleMode === "kaiju" ? KAIJU_VISUAL_SCALE : scaleMode === "rc" ? RC_VISUAL_SCALE : 1;
    const targetScaleLift = scaleMode === "kaiju" ? 0.72 : 0;

    if (this.reducedMotion) {
      const swapped = this.form !== wanted;
      this.reset(wanted === "bus");
      this.scaleMode = scaleMode;
      this.bodyScale = targetBodyScale;
      this.scaleLift = targetScaleLift;
      const effectiveLift = Math.max(this.lift, this.scaleLift);
      return {
        form: this.form,
        cabVisible: this.form === "cab",
        busVisible: this.form === "bus",
        scaleXZ: targetBodyScale,
        scaleY: targetBodyScale,
        lift: effectiveLift,
        arrowLift: effectiveLift * JUGGERNAUT_ARROW_LIFT,
        tagLift: effectiveLift * JUGGERNAUT_TAG_LIFT,
        swapped,
      };
    }

    if (scaleMode !== this.scaleMode) {
      if (targetBodyScale > this.bodyScale) {
        this.scaleSquashVel -= 5.2;
        this.bodyScaleVel += 3.5;
      } else {
        this.scaleSquashVel += 4.5;
        this.bodyScaleVel -= 3.2;
      }
      this.scaleMode = scaleMode;
    }

    if (wanted !== this.target) {
      this.target = wanted;
      if (this.form === wanted) {
        this.phase = "bouncing";
        this.sizeVel = Math.max(this.sizeVel, 4.5);
        this.squashVel += 1.5;
      } else {
        this.phase = "shrinking";
        this.shrinkElapsed = 0;
      }
    }

    const liftTarget = wanted === "bus" ? 1 : 0;
    const liftSteps = Math.max(1, Math.ceil(clampedDt * 120));
    const liftH = clampedDt / liftSteps;
    for (let i = 0; i < liftSteps; i++) {
      [this.lift, this.liftVel] = stepSpring(this.lift, this.liftVel, liftTarget, 220, 14, liftH);
      this.lift = clamp(this.lift, 0, 1.35);
      [this.scaleLift, this.scaleLiftVel] = stepSpring(
        this.scaleLift,
        this.scaleLiftVel,
        targetScaleLift,
        220,
        14,
        liftH,
      );
      this.scaleLift = clamp(this.scaleLift, 0, 1.1);
      [this.bodyScale, this.bodyScaleVel] = stepSpring(
        this.bodyScale,
        this.bodyScaleVel,
        targetBodyScale,
        220,
        10,
        liftH,
      );
      this.bodyScale = clamp(this.bodyScale, 0.2, 2.5);
      [this.scaleSquash, this.scaleSquashVel] = stepSpring(
        this.scaleSquash,
        this.scaleSquashVel,
        0,
        290,
        8.5,
        liftH,
      );
    }
    if (
      Math.abs(this.bodyScale - targetBodyScale) < 0.002 &&
      Math.abs(this.bodyScaleVel) < 0.01 &&
      Math.abs(this.scaleSquash) < 0.002 &&
      Math.abs(this.scaleSquashVel) < 0.01
    ) {
      this.bodyScale = targetBodyScale;
      this.bodyScaleVel = 0;
      this.scaleSquash = 0;
      this.scaleSquashVel = 0;
    }

    let swapped = false;
    let scaleXZ = 1;
    let scaleY = 1;

    if (this.phase === "shrinking") {
      this.shrinkElapsed += clampedDt;
      if (this.shrinkElapsed >= SQUASH_OUT_SECONDS) {
        this.form = this.target;
        this.phase = "bouncing";
        swapped = true;
        this.size = 0.18;
        this.sizeVel = 7.5;
        this.squash = 0.38;
        this.squashVel = 2.8;
      } else {
        const u = this.shrinkElapsed / SQUASH_OUT_SECONDS;
        if (u < 0.45) {
          const t = u / 0.45;
          const s = Math.sin(t * Math.PI * 0.5);
          scaleY = 1 - 0.42 * s;
          scaleXZ = 1 + 0.3 * s;
        } else {
          const t = (u - 0.45) / 0.55;
          const pop = (1 - t) * (1 - t);
          scaleY = Math.max(0.05, 0.58 * pop + 0.45 * Math.sin(t * Math.PI) * (1 - t));
          scaleXZ = Math.max(0.05, 1.3 * pop);
        }
        this.size = (scaleY + scaleXZ) * 0.5;
      }
    }

    if (this.phase === "bouncing") {
      const steps = Math.max(1, Math.ceil(clampedDt * 120));
      const h = clampedDt / steps;
      for (let i = 0; i < steps; i++) {
        [this.size, this.sizeVel] = stepSpring(this.size, this.sizeVel, 1, 260, 11, h);
        [this.squash, this.squashVel] = stepSpring(this.squash, this.squashVel, 0, 320, 9, h);
      }
      const stretch = clamp(1 + this.squash, 0.55, 1.55);
      scaleY = clamp(this.size * stretch, 0.05, 1.65);
      scaleXZ = clamp(this.size / Math.sqrt(stretch), 0.05, 1.65);

      if (
        Math.abs(this.size - 1) < 0.002 &&
        Math.abs(this.sizeVel) < 0.01 &&
        Math.abs(this.squash) < 0.002 &&
        Math.abs(this.squashVel) < 0.01
      ) {
        this.size = 1;
        this.sizeVel = 0;
        this.squash = 0;
        this.squashVel = 0;
        this.phase = "settled";
        scaleXZ = 1;
        scaleY = 1;
      }
    }

    const scaleStretch = clamp(1 + this.scaleSquash, 0.65, 1.45);
    const modeScaleY = this.bodyScale * scaleStretch;
    const modeScaleXZ = this.bodyScale / Math.sqrt(scaleStretch);
    scaleXZ *= modeScaleXZ;
    scaleY *= modeScaleY;

    const liftFactor = Math.max(0, this.lift, this.scaleLift);
    return {
      form: this.form,
      cabVisible: this.form === "cab",
      busVisible: this.form === "bus",
      scaleXZ,
      scaleY,
      lift: clamp(liftFactor, 0, 1),
      arrowLift: liftFactor * JUGGERNAUT_ARROW_LIFT,
      tagLift: liftFactor * JUGGERNAUT_TAG_LIFT,
      swapped,
    };
  }
}
