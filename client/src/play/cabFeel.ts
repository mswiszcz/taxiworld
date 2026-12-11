import type { CarState, StepResult } from "@taxiworld/shared";
import type { MusicPlayer } from "../audio/musicPlayer.ts";
import type { ImpactKind, Sound } from "../audio/sound.ts";
import { NEAR_CUTOFF, spatialCue } from "../audio/spatial.ts";
import type { Pose } from "../net/interpolation.ts";
import type { PunchKind } from "../render/suspension.ts";
import { CabFxTracker, type CabFx, type CabFxInput } from "../render/vfx/cabFx.ts";
import { speedLineLevel } from "../ui/boostTint.ts";
import { WallWatch, type Bump } from "../render/vfx/comicWords.ts";
import { SplashWatch } from "../render/vfx/splashWatch.ts";
import { Hitstop, IMPACT_SHAKE, ImpactCooldown, impactJolt, impactStrength } from "./impact.ts";
import type { LevelScene } from "./levelScene.ts";

const TELEPORT_METRES = 12;
const BOOST_KICK: [number, number] = [1, 0.35];
const DRIFT_TURBO_KICK: [number, number] = [0.65, 0.22];
const WALL_WORD_AHEAD = 2;
const BIG_LANDING = 0.8;
const TAKEOFF_MIN_SPEED = 12;
const CLOSE_SHAVE_BOOST_QUIET_SECONDS = 0.6;

export interface VehiclePoint {
  x: number;
  y: number;
  z?: number;
}

export function nearestGrazedVehicle(
  own: { x: number; y: number },
  traffic: Iterable<VehiclePoint>,
  remotes: Iterable<VehiclePoint>,
  maxDistance = 12,
): { x: number; y: number; z: number } | undefined {
  let best: { x: number; y: number; z: number } | undefined;
  let bestDist = maxDistance;
  for (const list of [traffic, remotes]) {
    for (const v of list) {
      const dist = Math.hypot(v.x - own.x, v.y - own.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: v.x, y: v.y, z: v.z ?? 0 };
      }
    }
  }
  return best;
}

export interface BoostCues {
  grade: number;
  speedLines: number;
  hudBoost: boolean;
}

export class CabFeel {
  private readonly tracker = new CabFxTracker();
  private readonly wallWatch = new WallWatch();
  private readonly splashWatch = new SplashWatch();
  private readonly cooldown = new ImpactCooldown();
  private readonly hitstop = new Hitstop();
  private lastPose: Pose | undefined;
  private frozenPose: Pose | undefined;
  private lastVelocity: { vx: number; vy: number } | undefined;
  private wasAirborne = false;
  private wasBoosting = false;
  private wasBoostHeld = false;
  private wasOverdrive = false;
  private quietNitroKickUntil = -Infinity;
  private airTime = 0;
  onPunch?: (kind: PunchKind, strength?: number) => void;

  constructor(
    private readonly scene: LevelScene,
    private readonly sound: Sound,
    private readonly music: Pick<MusicPlayer, "impact">,
  ) {}

  get lastAirTime(): number {
    return this.airTime;
  }

  stepHitstop(dt: number): boolean {
    return this.hitstop.step(dt);
  }

  triggerHitstop(seconds: number, time: number): boolean {
    return this.hitstop.trigger(seconds, time, Boolean(this.scene.reducedMotion));
  }

  punch(kind: PunchKind, strength = 1): void {
    if (!this.scene.reducedMotion) this.onPunch?.(kind, strength);
  }

  placePose(pose: Pose, dt: number): { pose: Pose; dt: number } {
    if (this.hitstop.step(dt) && this.frozenPose) {
      return { pose: this.frozenPose, dt: 0 };
    }
    this.frozenPose = { ...pose };
    return { pose, dt };
  }

  smashHit(heavy: boolean, time: number): void {
    if (!this.scene.reducedMotion) this.onPunch?.("impact", heavy ? 0.55 : 0.3);
    if (heavy) this.triggerHitstop(0.026, time);
  }

  closeShave(
    pose: Pose,
    grazed: { x: number; y: number; z: number } | undefined,
    time?: number,
  ): void {
    this.scene.effects.closeShave?.(pose, grazed);
    const pan = grazed
      ? spatialCue(
          grazed.x - pose.x,
          grazed.y - pose.y,
          Math.cos(pose.heading),
          Math.sin(pose.heading),
        )
      : undefined;
    this.sound.closeShave?.(pan ? { ...pan, gain: 1, cutoff: NEAR_CUTOFF } : undefined);
    if (time !== undefined) {
      this.quietNitroKickUntil = Math.max(
        this.quietNitroKickUntil,
        time + CLOSE_SHAVE_BOOST_QUIET_SECONDS,
      );
    }
  }

  boostCues(fx: CabFx, speedShare: number, dt: number): BoostCues {
    const grade = this.scene.stage.driveSpeedFeel(
      speedShare,
      fx.boost,
      dt,
      this.scene.reducedMotion,
    );
    return {
      grade,
      speedLines: speedLineLevel(fx.speedLines, grade),
      hudBoost: fx.boost || grade > 0,
    };
  }

  update(pose: Pose, input: CabFxInput, dt: number, time: number, source: number): CabFx {
    const last = this.lastPose;
    if (last && Math.hypot(pose.x - last.x, pose.y - last.y) > TELEPORT_METRES) {
      this.scene.effects.teleported();
      this.hitstop.reset();
      this.frozenPose = undefined;
      this.wasBoosting = false;
      this.wasBoostHeld = false;
      this.wasOverdrive = false;
      this.quietNitroKickUntil = -Infinity;
    }
    this.lastPose = pose;
    if (input.onGround === undefined) {
      input = {
        ...input,
        onGround: this.scene.cityView?.onOpenGround?.(pose.x, pose.y) ?? false,
      };
    }
    const fx = this.tracker.update(input, dt);
    if (fx.driftTierUp === 1 || fx.driftTierUp === 2) {
      this.sound.driftTier?.(fx.driftTierUp);
    }
    const overdriveOnset = input.overdrive && !this.wasOverdrive;
    const midHoldRefill = this.wasBoostHeld && !this.wasBoosting && Boolean(input.boostHeld);
    const tappedEmptyBoost = Boolean(input.boostHeld) && !this.wasBoostHeld && !input.boosting;
    this.wasOverdrive = input.overdrive;
    this.wasBoostHeld = Boolean(input.boostHeld);
    this.wasBoosting = input.boosting;
    if (tappedEmptyBoost) this.sound.nitroEmpty?.();
    if (input.airborne && !this.wasAirborne && Math.abs(input.speed) > TAKEOFF_MIN_SPEED) {
      if (!this.scene.reducedMotion) this.onPunch?.("jump", 0.7);
    }
    this.wasAirborne = input.airborne;
    if (fx.landedAfter > 0) {
      this.airTime = fx.landedAfter;
      if (!this.scene.reducedMotion) {
        this.onPunch?.("land", Math.min(1, fx.landedAfter / 1.2));
      }
      if (fx.landedAfter >= BIG_LANDING) {
        this.wordsHit(pose, source, time);
        this.triggerHitstop(0.032, time);
        this.scene.effects.impactFlash?.(pose.x, pose.y, pose.z, "#ffe066", 1.15);
      }
      this.sound.thud(fx.landedAfter / 1.5);
      this.scene.camera.kick(
        Math.min(0.6, fx.landedAfter * 0.3),
        Math.min(1, fx.landedAfter * 0.6),
      );
    }
    const suppressNitroKick =
      fx.ignited && !overdriveOnset && (midHoldRefill || time < this.quietNitroKickUntil);
    if (fx.onset && !suppressNitroKick) {
      this.scene.camera.kick(...BOOST_KICK);
      if (!this.scene.reducedMotion) this.onPunch?.("boost", 1);
    }
    if (fx.ignited) this.sound.cue("whoosh");
    return fx;
  }

  private wordsHit(pose: Pose, source: number, time: number): void {
    this.scene.words.hit({ kind: "landing", seed: 0, source, own: true, ...pose }, time);
  }

  stuntStart(car: Pick<CarState, "x" | "y" | "z">): void {
    this.sound.stuntFlip?.();
    if (!this.scene.reducedMotion) this.onPunch?.("jump", 0.55);
    this.scene.effects.impactFlash?.(car.x, car.y, car.z + 0.4, "#38f2ff", 0.9);
  }

  stuntComplete(car: Pick<CarState, "x" | "y" | "z">, count = 1): void {
    this.sound.stuntLock?.(count);
    this.scene.effects.impactFlash?.(
      car.x,
      car.y,
      car.z + 0.5,
      count >= 2 ? "#ffd83d" : "#38f2ff",
      count >= 2 ? 1.25 : 0.95,
    );
  }

  stuntLand(
    car: Pick<CarState, "x" | "y" | "z" | "heading" | "vx" | "vy">,
    tier: 1 | 2,
    time: number,
    source: number,
  ): void {
    this.sound.driftTurbo(tier);
    this.scene.effects.driftBurst(car, tier);
    if (!this.scene.reducedMotion) this.onPunch?.("boost", tier === 2 ? 1 : 0.8);
    this.scene.camera.kick(...(tier === 2 ? BOOST_KICK : DRIFT_TURBO_KICK));
    if (tier === 2) this.triggerHitstop(0.028, time);
    this.scene.words.hit(
      {
        kind: tier === 2 ? "stuntDouble" : "stunt",
        seed: Math.floor(car.x) * 3571 + Math.floor(car.y),
        source,
        own: true,
        x: car.x,
        y: car.y,
        z: car.z + 1.2,
      },
      time,
    );
  }

  stuntSloppyLand(): void {
    this.sound.thud(0.85);
    if (!this.scene.reducedMotion) this.onPunch?.("impact", 0.55);
    this.scene.camera.kick(0.28, 0.35);
  }

  step(
    result: Pick<StepResult, "hitWall" | "splashed"> &
      Partial<
        Pick<
          StepResult,
          "driftBoost" | "stuntStarted" | "stuntCompleted" | "stuntLanding" | "stuntSloppy"
        >
      >,
    speedBefore: number,
    car: Pick<CarState, "x" | "y" | "z" | "heading" | "vx" | "vy" | "stuntCount">,
    time: number,
    source: number,
  ): void {
    if (result.stuntStarted) this.stuntStart(car);
    if (result.stuntCompleted && !result.stuntLanding) {
      this.stuntComplete(car, car.stuntCount ?? 1);
    }
    if (result.stuntLanding === 1 || result.stuntLanding === 2) {
      this.stuntLand(car, result.stuntLanding, time, source);
    } else if (result.stuntSloppy) {
      this.stuntSloppyLand();
    }
    if (result.driftBoost === 1 || result.driftBoost === 2) {
      this.sound.driftTurbo(result.driftBoost);
      this.scene.effects.driftBurst(car, result.driftBoost);
      if (!this.scene.reducedMotion) {
        this.onPunch?.("boost", result.driftBoost === 2 ? 1 : 0.65);
      }
      if (result.driftBoost === 2) this.scene.camera.kick(...DRIFT_TURBO_KICK);
    }
    const before = this.lastVelocity;
    this.lastVelocity = { vx: car.vx, vy: car.vy };
    if (this.splashWatch.update(result.splashed)) {
      this.scene.effects.splash({ ...car, z: this.scene.waterSurface(car.x, car.y) });
      const strength = impactStrength("splash", speedBefore);
      this.sound.impact("splash", strength);
      this.music.impact(strength);
    }
    if (!this.wallWatch.update(result.hitWall, speedBefore)) return;
    const bounceX = before ? car.vx - before.vx : -Math.cos(car.heading) * speedBefore;
    const bounceY = before ? car.vy - before.vy : -Math.sin(car.heading) * speedBefore;
    const strength = impactStrength("wall", Math.min(speedBefore, Math.hypot(bounceX, bounceY)));
    if (this.impact("wall", strength, bounceX, bounceY, time)) {
      if (!this.scene.reducedMotion) this.onPunch?.("impact", strength);
      if (strength >= 0.6) this.triggerHitstop(0.032, time);
    }
    this.scene.effects.scrape(car, speedBefore, { x: bounceX, y: bounceY });
    this.scene.words.hit(
      {
        kind: "wall",
        seed: Math.floor(car.x) * 7919 + Math.floor(car.y),
        source,
        own: true,
        x: car.x + Math.cos(car.heading) * WALL_WORD_AHEAD,
        y: car.y + Math.sin(car.heading) * WALL_WORD_AHEAD,
        z: car.z,
      },
      time,
    );
  }

  bump(bump: Bump, own: Pick<Pose, "x" | "y">, time: number): void {
    const strength = impactStrength("bump", bump.closing);
    if (this.impact("bump", strength, own.x - bump.x, own.y - bump.y, time)) {
      this.scene.effects.clash(bump, bump.closing);
      if (!this.scene.reducedMotion) this.onPunch?.("impact", strength);
      if (strength >= 0.55) this.triggerHitstop(0.036, time);
    }
  }

  private impact(
    kind: ImpactKind,
    strength: number,
    awayX: number,
    awayY: number,
    time: number,
  ): boolean {
    if (!this.cooldown.ready(time)) return false;
    this.sound.impact(kind, strength);
    this.music.impact(strength);
    this.scene.camera.kick(0, strength * IMPACT_SHAKE);
    this.scene.camera.jolt(...impactJolt(awayX, awayY, strength));
    return true;
  }
}
