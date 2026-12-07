import type { StepResult } from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import { CabFxTracker, type CabFx, type CabFxInput } from "../render/vfx/cabFx.ts";
import { speedLineLevel } from "../ui/boostTint.ts";
import { WallWatch } from "../render/vfx/comicWords.ts";
import { SplashWatch } from "../render/vfx/splashWatch.ts";
import type { LevelScene } from "./levelScene.ts";

const TELEPORT_METRES = 12;
const BOOST_KICK: [number, number] = [1, 0.35];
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
  private lastPose: Pose | undefined;
  private airTime = 0;
  private lines = 0;

  constructor(
    private readonly scene: LevelScene,
    private readonly sound: Sound,
  ) {}

  get lastAirTime(): number {
    return this.airTime;
  }

  boostCues(fx: CabFx, speedShare: number, dt: number): BoostCues {
    const pending = this.scene.effects.boostPending;
    const boost = fx.boost && !pending;
    const grade = this.scene.stage.driveSpeedFeel(speedShare, boost, dt, this.scene.reducedMotion);
    if (!pending) this.lines = speedLineLevel(fx.speedLines, grade);
    return { grade, speedLines: this.lines, hudBoost: boost || grade > 0 };
  }

  update(pose: Pose, input: CabFxInput, dt: number, time: number, source: number): CabFx {
    const last = this.lastPose;
    if (last && Math.hypot(pose.x - last.x, pose.y - last.y) > TELEPORT_METRES) {
      this.scene.effects.teleported();
    }
    this.lastPose = pose;
    const fx = this.tracker.update(input, dt);
    this.scene.effects.ignite(fx, dt);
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
    if (this.scene.effects.boostOnset && !this.scene.reducedMotion) {
      this.scene.camera.kick(...BOOST_KICK);
    }
    if (fx.dashed) this.sound.cue("whoosh");
    return fx;
  }

  step(
    result: Pick<StepResult, "hitWall" | "splashed">,
    speedBefore: number,
    car: Pose,
    time: number,
    source: number,
  ): void {
    if (this.splashWatch.update(result.splashed)) {
      this.scene.effects.splash({ ...car, z: this.scene.waterSurface(car.x, car.y) });
    }
    if (!this.wallWatch.update(result.hitWall, speedBefore)) return;
    this.scene.effects.scrape(car, speedBefore);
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
}
