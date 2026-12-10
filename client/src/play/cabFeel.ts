import type { CarState, StepResult } from "@taxiworld/shared";
import type { MusicPlayer } from "../audio/musicPlayer.ts";
import type { ImpactKind, Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import { CabFxTracker, type CabFx, type CabFxInput } from "../render/vfx/cabFx.ts";
import { speedLineLevel } from "../ui/boostTint.ts";
import { WallWatch, type Bump } from "../render/vfx/comicWords.ts";
import { SplashWatch } from "../render/vfx/splashWatch.ts";
import { IMPACT_SHAKE, ImpactCooldown, impactJolt, impactStrength } from "./impact.ts";
import type { LevelScene } from "./levelScene.ts";

const TELEPORT_METRES = 12;
const BOOST_KICK: [number, number] = [1, 0.35];
const DRIFT_TURBO_KICK: [number, number] = [0.65, 0.22];
const WALL_WORD_AHEAD = 2;
const BIG_LANDING = 0.8;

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
  private lastPose: Pose | undefined;
  private lastVelocity: { vx: number; vy: number } | undefined;
  private airTime = 0;

  constructor(
    private readonly scene: LevelScene,
    private readonly sound: Sound,
    private readonly music: Pick<MusicPlayer, "impact">,
  ) {}

  get lastAirTime(): number {
    return this.airTime;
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
    }
    this.lastPose = pose;
    if (input.onGround === undefined) {
      input = {
        ...input,
        onGround: this.scene.cityView?.onOpenGround?.(pose.x, pose.y) ?? false,
      };
    }
    const fx = this.tracker.update(input, dt);
    if (fx.landedAfter > 0) {
      this.airTime = fx.landedAfter;
      if (fx.landedAfter >= BIG_LANDING) {
        this.scene.words.hit({ kind: "landing", seed: 0, source, own: true, ...pose }, time);
      }
      this.sound.thud(fx.landedAfter / 1.5);
      this.scene.camera.kick(
        Math.min(0.6, fx.landedAfter * 0.3),
        Math.min(1, fx.landedAfter * 0.6),
      );
    }
    if (fx.onset) this.scene.camera.kick(...BOOST_KICK);
    if (fx.ignited) this.sound.cue("whoosh");
    return fx;
  }

  step(
    result: Pick<StepResult, "hitWall" | "splashed"> & Partial<Pick<StepResult, "driftBoost">>,
    speedBefore: number,
    car: Pick<CarState, "x" | "y" | "z" | "heading" | "vx" | "vy">,
    time: number,
    source: number,
  ): void {
    if (result.driftBoost === 1 || result.driftBoost === 2) {
      this.sound.driftTurbo(result.driftBoost);
      this.scene.effects.driftBurst(car, result.driftBoost);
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
    this.impact("wall", strength, bounceX, bounceY, time);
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
