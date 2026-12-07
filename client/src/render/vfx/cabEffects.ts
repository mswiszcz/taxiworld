import { Group, Vector3, type PerspectiveCamera, type Texture } from "three";
import { ChunkPool } from "../chunks.ts";
import type { Particles } from "../particles.ts";
import type { QualityProfile } from "../quality.ts";
import type { Chunk } from "../shatter.ts";
import type { CabFx } from "./cabFx.ts";
import { BoostFlame } from "./boostFlame.ts";
import { SkidMarks } from "./skidMarks.ts";
import { SoftPoints } from "./softPoints.ts";
import { SparkStreaks } from "./sparkStreaks.ts";
import { RemoteTrails, REMOTE_RIBBONS, type RemoteSource } from "./remoteTrails.ts";
import { SpeedTrails, trailGradient } from "./speedTrails.ts";
import { coinTexture, confettiTexture } from "./sprites.ts";

const REAR_AXLE = 1.25;
const TRACK_HALF = 0.78;
const TAIL_BACK = 2.25;
const TAIL_HALF = 0.62;
const TAIL_HEIGHT = 0.7;
const EXHAUST_HALF = 0.34;
const EXHAUST_HEIGHT = 0.45;
const DROPOFF_SPARKS = ["#fff3b0", "#ffc21a", "#ff8a00", "#ff3d00"];
const SPARKLE = ["#ffffff", "#3be37a", "#fff27a", "#9ef7ff"];
const LOCAL_RIBBONS = 2;
const DUST = "#f3efe6";
const SMOKE = "#f1eff6";
const PICKUP_PUFF = "#c9e8d4";
const SMOKE_CAPACITY = 200;
const CALM_SMOKE = 0.5;
const CALM_SPARKS = 0.4;
const SPARK_CAPACITY = 120;
const SPARK_DENSITY_FLOOR = 0.6;
const SPARK_LIFE = [0.14, 0.14] as const;
const SCRAPE_SPARKS = 28;
const SPARK_SIZE = [0.6, 0.9] as const;
const SCRAPE_AHEAD = 1.8;
const SCRAPE_CONE = 0.9;
const SCRAPE_PACE = [0.05, 0.5] as const;
const SMOKE_DENSITY_FLOOR = 0.6;
const LANDING_MIN_CLUMPS = 24;
const LANDING_ALONG = 2.7;
const LANDING_ACROSS = 1.6;
const LANDING_FLATTEN = [1.3, 0.6, 1.3] as const;
const PUFF_SIZE = { desktop: 1, phone: 1.3, low: 1 } as const;
const SMOKE_CLUMP = 5;
const COIN_SPARKS = ["#fff3b0", "#ffd23f", "#ffffff", "#ffb000"];
const CONFETTI = ["#ffc21a", "#ff5a3c", "#3be37a", "#2fd0ff", "#b98cff", "#ffffff"];

export interface CabPoseFx {
  x: number;
  y: number;
  z: number;
  heading: number;
}

function tailPoint(pose: CabPoseFx, back: number, left: number, up: number, out: Vector3): Vector3 {
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  return out.set(
    pose.x - cos * back - sin * left,
    pose.z + up,
    -(pose.y - sin * back + cos * left),
  );
}

export class CabEffects {
  readonly root = new Group();
  private readonly smoke: ChunkPool;
  private readonly streaks: SparkStreaks;
  private readonly flame: BoostFlame;
  private readonly exhausts = [new Vector3(), new Vector3()];
  private readonly sparkScale: number;
  private readonly coins: SoftPoints;
  private readonly confettiBits: SoftPoints;
  private readonly skids = new SkidMarks();
  private readonly trails: SpeedTrails;
  private readonly remoteTrails: RemoteTrails;
  private readonly textures: Texture[];
  private readonly anchors = [new Vector3(), new Vector3()];
  private readonly tail = new Vector3();
  private readonly scale: number;
  private readonly puffSize: number;
  private readonly smokeScale: number;
  private readonly smokeMotion: number;
  private trailColor: string | undefined;
  private watched: Iterable<RemoteSource> = [];
  private watchedGround: (x: number, y: number, z: number) => number = (_x, _y, z) => z;
  private smokeDebt = 0;
  private sparkDebt = 0;

  constructor(
    quality: QualityProfile,
    private readonly sparks: Particles,
    private readonly random: () => number = Math.random,
    readonly reducedMotion = false,
  ) {
    this.scale = quality.vfx;
    const smokeDensity = Math.max(quality.vfx, SMOKE_DENSITY_FLOOR);
    this.smokeScale = smokeDensity * (reducedMotion ? CALM_SMOKE : 1);
    this.sparkScale =
      Math.max(quality.vfx, SPARK_DENSITY_FLOOR) * (reducedMotion ? CALM_SPARKS : 1);
    this.streaks = new SparkStreaks(
      Math.ceil(SPARK_CAPACITY * Math.max(quality.vfx, SPARK_DENSITY_FLOOR)),
    );
    this.flame = new BoostFlame(random, reducedMotion);
    this.trails = new SpeedTrails(LOCAL_RIBBONS + REMOTE_RIBBONS, reducedMotion);
    this.remoteTrails = new RemoteTrails({
      isLive: (slot) => this.trails.isLive(LOCAL_RIBBONS + slot),
      drop: (slot) => this.trails.release(LOCAL_RIBBONS + slot),
      feed: (slot, cab, reach, airborne) =>
        this.trails.feed(
          LOCAL_RIBBONS + slot,
          tailPoint(cab, TAIL_BACK, 0, 0, this.tail),
          TAIL_HEIGHT,
          airborne,
          reach,
          trailGradient(cab.trail, cab.boost),
        ),
    });
    this.smokeMotion = reducedMotion ? CALM_SMOKE : 1;
    this.puffSize = PUFF_SIZE[quality.name];
    const coin = coinTexture();
    const confetti = confettiTexture();
    this.textures = [coin, confetti];
    this.smoke = new ChunkPool(smokeDensity, random, "puff", SMOKE_CAPACITY, reducedMotion);
    this.coins = new SoftPoints({ map: coin, capacity: 64, gravity: 16, drag: 0.4 });
    this.confettiBits = new SoftPoints({
      map: confetti,
      capacity: Math.ceil(160 * quality.vfx),
      gravity: 5,
      drag: 1.6,
    });
    this.root.add(
      this.skids.mesh,
      this.smoke.mesh,
      this.streaks.mesh,
      this.flame.root,
      this.coins.points,
      this.confettiBits.points,
      this.trails.mesh,
    );
  }

  get count(): number {
    return this.smoke.count + this.streaks.count + this.coins.count + this.confettiBits.count;
  }

  update(pose: CabPoseFx, fx: CabFx, dt: number, camera: PerspectiveCamera, height: number): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const at = (back: number, left: number, up: number, out: Vector3) =>
      tailPoint(pose, back, left, up, out);

    for (const [wheel, side] of [
      [0, TRACK_HALF],
      [1, -TRACK_HALF],
    ] as const) {
      const point = at(REAR_AXLE, side, 0, this.anchors[wheel]!);
      if (fx.skidding) this.skids.mark(wheel, point.x, point.y, point.z);
      else this.skids.lift(wheel);
    }

    this.smokeDebt += fx.smokeRate * this.smokeScale * dt;
    while (this.smokeDebt >= 1) {
      this.smokeDebt -= 1;
      const wheel = this.random() < 0.5 ? TRACK_HALF : -TRACK_HALF;
      const point = at(REAR_AXLE, wheel, 0.2, this.anchors[0]!);
      for (let clump = 0; clump < SMOKE_CLUMP; clump++) {
        this.puff(
          point.x + (this.random() - 0.5) * 0.6,
          point.y + this.random() * 0.1,
          point.z + (this.random() - 0.5) * 0.6,
          (this.random() - 0.5) * 2 - cos * 1.5,
          0.6 + this.random() * 0.8,
          (this.random() - 0.5) * 2 + sin * 1.5,
          SMOKE,
          0.6 + this.random() * 0.3,
          0.7,
        );
      }
    }

    this.emitSparks(fx.sparkRate, pose.heading, dt, at);
    at(TAIL_BACK, EXHAUST_HALF, EXHAUST_HEIGHT, this.exhausts[0]!);
    at(TAIL_BACK, -EXHAUST_HALF, EXHAUST_HEIGHT, this.exhausts[1]!);
    this.flame.update(this.exhausts, pose.heading, dt, fx.boost, fx.dashed);
    if (fx.landedAfter > 0) this.dust(pose, Math.min(1, fx.landedAfter / 1.5));

    const gradient = trailGradient(this.trailColor, fx.boost);
    for (let ribbon = 0; ribbon < LOCAL_RIBBONS; ribbon++) {
      const left = ribbon === 0 ? TAIL_HALF : -TAIL_HALF;
      this.trails.feed(
        ribbon,
        at(TAIL_BACK, left, 0, this.tail),
        TAIL_HEIGHT,
        fx.airborne,
        fx.trailReach,
        gradient,
      );
    }
    this.remoteTrails.update(this.watched, camera.position, dt, this.watchedGround);
    this.watched = [];
    this.trails.update(camera.position, dt);

    this.coins.setViewport(height, camera.fov);
    this.confettiBits.setViewport(height, camera.fov);
    this.smoke.fadeNearEye(camera.position);
    this.smoke.update(dt);
    this.streaks.update(dt);
    this.coins.update(dt, camera.position);
    this.confettiBits.update(dt, camera.position);
  }

  get boostOnset(): boolean {
    return this.flame.onset;
  }

  scrape(pose: CabPoseFx, speed: number): void {
    const count = Math.ceil(SCRAPE_SPARKS * this.sparkScale);
    for (let i = 0; i < count; i++) {
      const heading = pose.heading + (this.random() - 0.5) * 2 * SCRAPE_CONE;
      const pace = speed * (SCRAPE_PACE[0] + this.random() * (SCRAPE_PACE[1] - SCRAPE_PACE[0]));
      this.streaks.emit(
        pose.x + Math.cos(pose.heading) * SCRAPE_AHEAD,
        pose.z + 0.4 + this.random() * 0.4,
        -(pose.y + Math.sin(pose.heading) * SCRAPE_AHEAD),
        Math.cos(heading) * pace,
        1 + this.random() * 3,
        -Math.sin(heading) * pace,
        SPARK_LIFE[0] + this.random() * SPARK_LIFE[1],
        pose.z,
        SPARK_SIZE[0] + this.random() * SPARK_SIZE[1],
      );
    }
  }

  watchRemotes(
    cabs: Iterable<RemoteSource>,
    groundHeight: (x: number, y: number, z: number) => number,
  ): void {
    this.watched = cabs;
    this.watchedGround = groundHeight;
  }

  setTrailColor(color: string | undefined): void {
    this.trailColor = color;
  }

  teleported(): void {
    for (let ribbon = 0; ribbon < LOCAL_RIBBONS; ribbon++) this.trails.release(ribbon);
    this.skids.lift(0);
    this.skids.lift(1);
  }

  expire(): void {
    this.smoke.expire();
    this.streaks.expire();
    this.coins.expire();
    this.confettiBits.expire();
    this.skids.clear();
    this.teleported();
  }

  pickupBurst(x: number, y: number, z: number): void {
    this.sparks.burst(x, y + 1, z, Math.ceil(40 * this.scale), SPARKLE, 8, 1.1, 0.6);
    for (let i = 0; i < 10 * this.smokeScale; i++) {
      const angle = (i / 10) * Math.PI * 2;
      this.puff(
        x + Math.cos(angle) * 2,
        y + 0.2,
        z + Math.sin(angle) * 2,
        Math.cos(angle) * 2,
        1.2,
        Math.sin(angle) * 2,
        PICKUP_PUFF,
        0.7,
        0.7,
      );
    }
  }

  dropoffBurst(x: number, y: number, z: number): void {
    const count = Math.max(8, Math.ceil(24 * this.scale));
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const pace = 2 + this.random() * 3;
      this.coins.emit({
        x,
        y: y + 1.4,
        z,
        vx: Math.cos(angle) * pace,
        vy: 7 + this.random() * 4,
        vz: Math.sin(angle) * pace,
        color: "#ffffff",
        life: 1.1 + this.random() * 0.4,
        size: 0.5,
        grow: 0,
      });
    }
    this.sparks.burst(x, y + 1.2, z, Math.ceil(30 * this.scale), DROPOFF_SPARKS, 6, 0.8, 0.4);
  }

  confetti(x: number, y: number, z: number, strength: number): void {
    const count = Math.ceil(90 * strength * this.scale);
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const pace = 2 + this.random() * 5;
      this.confettiBits.emit({
        x,
        y: y + 1.6,
        z,
        vx: Math.cos(angle) * pace,
        vy: 6 + this.random() * 6,
        vz: Math.sin(angle) * pace,
        color: CONFETTI[i % CONFETTI.length]!,
        life: 1.4 + this.random() * 0.8,
        size: 0.32 + this.random() * 0.12,
        grow: 0,
      });
    }
  }

  coinPop(x: number, y: number, z: number): void {
    this.coins.emit({
      x,
      y,
      z,
      vx: 0,
      vy: 6.5,
      vz: 0,
      color: "#ffffff",
      life: 0.45,
      size: 0.9,
      grow: -0.6,
    });
    this.sparks.burst(x, y, z, Math.ceil(9 * this.scale), COIN_SPARKS, 6, 0.45, 0.3);
  }

  debrisPuff(x: number, y: number, z: number): void {
    for (let i = 0; i < 6 * this.smokeScale; i++) {
      this.puff(
        x + (this.random() - 0.5),
        y,
        z + (this.random() - 0.5),
        (this.random() - 0.5) * 3,
        1 + this.random(),
        (this.random() - 0.5) * 3,
        DUST,
        0.8,
        0.9,
      );
    }
  }

  dispose(): void {
    this.smoke.dispose();
    this.streaks.dispose();
    this.flame.dispose();
    this.coins.dispose();
    this.confettiBits.dispose();
    this.skids.dispose();
    this.trails.dispose();
    for (const texture of this.textures) texture.dispose();
    this.root.clear();
  }

  private emitSparks(
    rate: number,
    heading: number,
    dt: number,
    at: (back: number, left: number, up: number, out: Vector3) => Vector3,
  ): void {
    this.sparkDebt += rate * this.sparkScale * dt;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    while (this.sparkDebt >= 1) {
      this.sparkDebt -= 1;
      const side = this.random() < 0.5 ? 1 : -1;
      const point = at(REAR_AXLE, side * TRACK_HALF, 0.1, this.anchors[0]!);
      const back = 2 + this.random() * 4;
      const out = this.random() * 3 * side;
      this.streaks.emit(
        point.x,
        point.y,
        point.z,
        -cos * back - sin * out,
        2 + this.random() * 4,
        sin * back - cos * out,
        SPARK_LIFE[0] + this.random() * SPARK_LIFE[1],
        point.y - 0.1,
        SPARK_SIZE[0] + this.random() * SPARK_SIZE[1],
      );
    }
  }

  private puff(
    x: number,
    height: number,
    z: number,
    vx: number,
    vHeight: number,
    vz: number,
    color: string,
    life: number,
    size: number,
    dims?: Chunk["dims"],
  ): void {
    const motion = this.smokeMotion;
    this.smoke.emit(
      [
        {
          x,
          y: -z,
          z: height,
          vx: vx * motion,
          vy: -vz * motion,
          vz: vHeight * motion,
          color,
          life,
          size: size * this.puffSize,
          dims,
        },
      ],
      0,
    );
  }

  private dust(pose: CabPoseFx, strength: number): void {
    const count = Math.max(LANDING_MIN_CLUMPS, Math.ceil((22 + 18 * strength) * this.smokeScale));
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.random() * 0.2;
      const along = Math.cos(angle) * LANDING_ALONG;
      const across = Math.sin(angle) * LANDING_ACROSS;
      const outX = cos * along - sin * across;
      const outY = sin * along + cos * across;
      const pace = (2.5 + strength * 2) / Math.hypot(outX, outY);
      this.puff(
        pose.x + outX,
        pose.z + 0.15,
        -(pose.y + outY),
        outX * pace,
        0.1 + this.random() * 0.2,
        -outY * pace,
        DUST,
        0.6 + this.random() * 0.3,
        0.5 + strength * 0.2,
        LANDING_FLATTEN,
      );
    }
  }
}
