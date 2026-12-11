import type { CarId, DriftBoostTier, Ground } from "@taxiworld/shared";
import { Color, Group, Vector3, type PerspectiveCamera, type Texture } from "three";
import {
  cabAnchors,
  DOUBLE_DECKER_ANCHORS,
  singleExhaust,
  type CabAnchors,
} from "../cabAnchors.ts";
import { ChunkPool } from "../chunks.ts";
import type { MoodVisual } from "../moods.ts";
import type { Particles } from "../particles.ts";
import type { QualityProfile } from "../quality.ts";
import type { Chunk } from "../shatter.ts";
import type { CabFx } from "./cabFx.ts";
import { ActionFlashes } from "./actionFlashes.ts";
import { AirStripes } from "./airStripes.ts";
import { BoostFlame } from "./boostFlame.ts";
import { CheerPops } from "./cheerPops.ts";
import { FxDirector, type FxPool } from "./fxDirector.ts";
import { GroundGlow } from "./groundGlow.ts";
import { SkidMarks } from "./skidMarks.ts";
import { ShockRings } from "./shockRings.ts";
import { SoftPoints } from "./softPoints.ts";
import { SparkStreaks } from "./sparkStreaks.ts";
import { RemoteTrails, REMOTE_RIBBONS, type RemoteSource } from "./remoteTrails.ts";
import { CYAN_TRAIL_STOPS, GOLD_TRAIL_STOPS, SpeedTrails, trailGradient } from "./speedTrails.ts";
import { SlipstreamCone } from "./slipstreamCone.ts";
import { coinTexture, confettiTexture, starTexture } from "./sprites.ts";
import { MAX_REACH } from "./trailReach.ts";

const SMOKE_LIFT = 0.2;
const SPARK_LIFT = 0.1;
const LEFT = 0;
const RIGHT = 1;
const DROPOFF_SPARKS = ["#fff3b0", "#ffc21a", "#ff8a00", "#ff3d00"];
const SPARKLE = ["#ffffff", "#3be37a", "#fff27a", "#9ef7ff"];
const LOCAL_RIBBONS = 2;
const DUST = new Color("#f3efe6");
const SMOKE = new Color("#f1eff6");
const PICKUP_PUFF = new Color("#c9e8d4");
const CALM_SMOKE = 0.5;
const CALM_SPARKS = 0.4;
const SPARK_DENSITY_FLOOR = 0.6;
const SPARK_LIFE = [0.14, 0.14] as const;
const SCRAPE_LIFE = [0.6, 0.3] as const;
const SCRAPE_RISE = [4, 4] as const;
const CLASH_RISE = [1, 3] as const;
const SCRAPE_SIDE = 0.9;
const SCRAPE_THICKNESS = 3;
const SCRAPE_STRETCH = 1.5;
const SCRAPE_SPARKS = 28;
const CLASH_SPARKS = 18;
const CLASH_PACE_FLOOR = 10;
const SPARK_SIZE = [0.6, 0.9] as const;
const SCRAPE_AHEAD = 1.8;
const STOCK_REAR = 2.285;
const STOCK_TRACK = 0.78;
const SCRAPE_CONE = 0.9;
const SCRAPE_PACE = [0.05, 0.5] as const;
const SMOKE_DENSITY_FLOOR = 0.6;
const LANDING_MIN_CLUMPS = 24;
const LANDING_ALONG = 2.7;
const LANDING_ACROSS = 1.6;
const LANDING_FLATTEN = [1.3, 0.6, 1.3] as const;
const LEAN_PUFF = { desktop: false, phone: false, low: true } as const;
const PUFF_SIZE = { desktop: 1, phone: 1.05, low: 1 } as const;
const SMOKE_CLUMP = 5;
const SMOKE_STEADY_LIFE = 0.86;
const SMOKE_LIFE_FALLOFF = 1.3;
const DUST_FLAT = [1.3, 0.55, 1.3] as const;
const DUST_PER_DEBT = 2;
const DUST_GRAVITY = 16;
const DRIFT_DUST = new Color("#a89a80");
const DRIFT_DUST_HOT = new Color("#cbb489");
const WET_SPRAY = new Color("#d8efff");
const WET_DROPLET = new Color("#eef8ff");
const WET_ROOSTERTAIL_RATE = 10;
const WET_ROOSTERTAIL_MIN_SPEED = 12;
const ROAD_CHUNK = "#7d8088";
const CHUNK_MIN = 4;
const CHUNK_BASE = 6;
const CHUNK_EXTRA = 4;
const CHUNK_SIZE = [0.22, 0.2] as const;
const CHUNK_LIFE = [0.7, 0.4] as const;
const CHUNK_SPEED = [2.5, 3] as const;
const CHUNK_LIFT = [3, 3.5] as const;
const CHUNK_FLATTEN = [1.3, 0.7, 1] as const;
const LANDING_RING = [2.8, 2.2] as const;
const LANDING_RING_COLOR = "#f3efe6";
const SPLASH_COLOR = "#DFF3FF";
const SPLASH_PUFF = new Color(SPLASH_COLOR);
const SPLASH_RING = 3.6;
const SPLASH_PUFFS = 12;
const SPLASH_SPEED = [2, 3] as const;
const SPLASH_LIFT = [3, 2.5] as const;
const SPLASH_SIZE = [0.8, 0.5] as const;
const SPLASH_LIFE = [0.6, 0.3] as const;
const SOAP_PUFFS = [new Color("#eefbff"), new Color("#d8f3ff"), new Color("#f7e8ff")] as const;
const SOAP_BUBBLE_RATE = 18;
const QUAKE_RING_COLOR = "#d97706";
const QUAKE_DUST = new Color("#b89c78");
const COIN_SPARKS = ["#fff3b0", "#ffd23f", "#ffffff", "#ffb000"];
const CONFETTI = ["#ffc21a", "#ff5a3c", "#3be37a", "#2fd0ff", "#b98cff", "#ffffff"];
const MONEY_BILLS = ["#22c55e", "#16a34a", "#4ade80", "#facc15", "#fde047"];
const MAGNET_SPARKS = ["#22d3ee", "#67e8f9", "#ffd23f", "#ffffff"];
const AIR_CAPACITY = { desktop: 56, phone: 34, low: 22 } as const;
const SHAVE_TRAIL_SECONDS = 0.95;
const SHAVE_CALM_SECONDS = 0.5;
const SHAVE_SPARK_RATE = 45;
const DRIFT_BURST_SECONDS = { 1: 0.38, 2: 0.55 } as const;

export function landingChunkCount(strength: number, vfx: number): number {
  return Math.max(CHUNK_MIN, Math.round((CHUNK_BASE + CHUNK_EXTRA * strength) * vfx));
}

export type GroundAt = (x: number, y: number, z: number, out: Ground) => Ground;

const LEVEL: GroundAt = (_x, _y, _z, out) => {
  out.gx = 0;
  out.gy = 0;
  return out;
};

export interface CabPoseFx {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface Momentum {
  vx: number;
  vy: number;
}

const STILL: Momentum = { vx: 0, vy: 0 };

type SparkPoint = Pick<CabPoseFx, "x" | "y" | "z"> & Momentum;

export interface Direction {
  x: number;
  y: number;
}

interface SparkSpray {
  aim: number;
  cone: number;
  pace: number;
  count: number;
  life: readonly [number, number];
  rise: readonly [number, number];
  thickness: number;
  stretch: number;
  wall?: Direction;
}

function anchorPoint(
  pose: CabPoseFx,
  anchor: Vector3,
  scale: number,
  up: number,
  out: Vector3,
): Vector3 {
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  return out.set(
    pose.x + (cos * anchor.x + sin * anchor.z) * scale,
    pose.z + up,
    -(pose.y + (sin * anchor.x - cos * anchor.z) * scale),
  );
}

export class CabEffects {
  readonly root = new Group();
  readonly rings: ShockRings;
  readonly debris: ChunkPool;
  readonly pops: CheerPops;
  readonly director: FxDirector;
  private readonly smoke: ChunkPool;
  private readonly streaks: SparkStreaks;
  private readonly air: AirStripes;
  private readonly flame: BoostFlame;
  private readonly glow: GroundGlow;
  private readonly flashes: ActionFlashes;
  private readonly slipstream: SlipstreamCone;
  private readonly exhausts = [new Vector3(), new Vector3()];
  private readonly sparkScale: number;
  private readonly coins: SoftPoints;
  private readonly confettiBits: SoftPoints;
  private readonly skids: SkidMarks;
  private readonly trails: SpeedTrails;
  private readonly remoteTrails: RemoteTrails;
  private readonly textures: Texture[];
  private readonly wheels = [new Vector3(), new Vector3()];
  private cab: CabAnchors = cabAnchors("cabbie", 0);
  private flameTips: readonly Vector3[] = this.exhausts;
  private readonly emit = new Vector3();
  doubleDecker = false;
  bodyScale = 1;
  private readonly ground: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };
  private readonly tail = new Vector3();
  private readonly middle = new Vector3();
  private readonly eyeView = { tanHalfFov: 1, aspect: 1 };
  private readonly puffChunk: Chunk = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    color: SMOKE,
    size: 0,
    life: 0,
  };
  private readonly puffBatch = [this.puffChunk];
  private readonly reach = { along: 1, across: 1 };
  private readonly particlePool: FxPool;
  private readonly coinPool: FxPool;
  private readonly confettiPool: FxPool;
  private readonly flamePool: FxPool;
  private readonly trailPool: FxPool;
  private readonly smokePool: FxPool;
  private readonly sparkPool: FxPool;
  private readonly ringPool: FxPool;
  private readonly debrisPool: FxPool;
  private readonly popPool: FxPool;
  private readonly airPool: FxPool;
  private readonly glowPool: FxPool;
  private readonly flashPool: FxPool;
  private readonly slipstreamPool: FxPool;
  private readonly scale: number;
  private readonly puffSize: number;
  private readonly smokeScale: number;
  private readonly smokeMotion: number;
  private readonly smokeCeiling: number;
  private trailColor: string | undefined;
  private watched: Iterable<RemoteSource> = [];
  private watchedGround: (x: number, y: number, z: number) => number = (_x, _y, z) => z;
  private smokeDebt = 0;
  private dustDebt = 0;
  private sparkDebt = 0;
  private soapDebt = 0;
  private sprayDebt = 0;
  private wetness = 0;
  private shaveTrail = 0;
  private shaveSide: 1 | -1 = 1;
  private shaveSparkDebt = 0;
  private driftBurstTrail = 0;
  private driftBurstTier: 1 | 2 = 1;
  private slingshotTrail = 0;
  private draftCharge = 0;
  private draftLeader: CabPoseFx | undefined;
  private slingshotRemaining = 0;

  constructor(
    quality: QualityProfile,
    private readonly sparks: Particles,
    private readonly random: () => number = Math.random,
    readonly reducedMotion = false,
    private readonly groundAt: GroundAt = LEVEL,
  ) {
    this.scale = quality.vfx;
    const smokeDensity = Math.max(quality.vfx, SMOKE_DENSITY_FLOOR);
    this.smokeScale = smokeDensity * (reducedMotion ? CALM_SMOKE : 1);
    this.sparkScale =
      Math.max(quality.vfx, SPARK_DENSITY_FLOOR) * (reducedMotion ? CALM_SPARKS : 1);
    this.streaks = new SparkStreaks(quality.fxPools.sparks);
    this.air = new AirStripes(AIR_CAPACITY[quality.name], quality.vfx, random, reducedMotion);
    this.skids = new SkidMarks(quality.fxPools.skids);
    this.flame = new BoostFlame(random, reducedMotion);
    this.glow = new GroundGlow(reducedMotion);
    this.flashes = new ActionFlashes(random, reducedMotion);
    this.slipstream = new SlipstreamCone(reducedMotion);
    this.trails = new SpeedTrails(LOCAL_RIBBONS + REMOTE_RIBBONS, reducedMotion);
    this.remoteTrails = new RemoteTrails({
      isLive: (slot) => this.trails.isLive(LOCAL_RIBBONS + slot),
      drop: (slot) => this.trails.release(LOCAL_RIBBONS + slot),
      feed: (slot, cab, reach, airborne) => {
        const { tail } = cab.bus ? DOUBLE_DECKER_ANCHORS : cabAnchors(cab.car, 0);
        this.middle.lerpVectors(tail[LEFT], tail[RIGHT], 0.5);
        this.trails.feed(
          LOCAL_RIBBONS + slot,
          anchorPoint(cab, this.middle, cab.scale, 0, this.tail),
          this.middle.y * cab.scale,
          airborne,
          this.trailing(reach),
          trailGradient(cab.trail, cab.boost),
          cab.boost,
        );
      },
    });
    this.smokeMotion = reducedMotion ? CALM_SMOKE : 1;
    this.smokeCeiling = quality.fxPools.smoke / (SMOKE_CLUMP * SMOKE_STEADY_LIFE);
    this.puffSize = PUFF_SIZE[quality.name];
    const coin = coinTexture();
    const confetti = confettiTexture();
    const star = starTexture();
    this.textures = [coin, confetti, star];
    this.rings = new ShockRings(reducedMotion);
    this.debris = new ChunkPool(1, random, "rock", quality.fxPools.debris);
    this.debris.mesh.visible = false;
    this.pops = new CheerPops(star, reducedMotion);
    this.smoke = new ChunkPool(
      1,
      random,
      "puff",
      quality.fxPools.smoke,
      reducedMotion,
      LEAN_PUFF[quality.name],
    );
    this.coins = new SoftPoints({ map: coin, capacity: 64, gravity: 16, drag: 0.4 });
    this.confettiBits = new SoftPoints({
      map: confetti,
      capacity: Math.ceil(160 * quality.vfx),
      gravity: 5,
      drag: 1.6,
    });
    const director = new FxDirector(quality.fxBudget, quality.shadowMapSize > 0);
    this.director = director;
    this.coinPool = director.pool("delivery", this.coins.points, "coins", { rank: 0 });
    this.confettiPool = director.pool("delivery", this.confettiBits.points, "confetti", {
      rank: 1,
    });
    this.particlePool = director.pool("pickup", sparks.points, "particles");
    this.flamePool = director.pool("boost", this.flame.root, "flame", { rank: 0 });
    this.trailPool = director.pool("boost", this.trails.mesh, "trails", { rank: 1 });
    this.slipstreamPool = director.pool("boost", this.slipstream.group, "slipstream", { rank: 2 });
    this.smokePool = director.pool("drift", this.smoke.mesh, "smoke", { rank: 0 });
    this.sparkPool = director.pool("drift", this.streaks.mesh, "sparks", { rank: 1 });
    this.ringPool = director.pool("ambient", this.rings.mesh, "rings", { rank: 0 });
    this.debrisPool = director.pool("ambient", this.debris.mesh, "debris", { rank: 1 });
    this.popPool = director.pool("ambient", this.pops.points, "pops", { rank: 2 });
    this.airPool = director.pool("ambient", this.air.mesh, "air", { rank: 3 });
    this.glowPool = director.pool("ambient", this.glow.mesh, "glow", { rank: 4 });
    this.flashPool = director.pool("ambient", this.flashes.mesh, "flashes", { rank: 5 });
    director.measure(this.skids.mesh, "skids");
    this.pops.admit = () => director.ask(this.popPool);
    this.root.add(
      this.skids.mesh,
      this.smoke.mesh,
      this.streaks.mesh,
      this.air.mesh,
      this.flame.root,
      this.glow.mesh,
      this.flashes.mesh,
      this.coins.points,
      this.confettiBits.points,
      this.trails.mesh,
      this.slipstream.group,
      this.rings.mesh,
      this.debris.mesh,
      this.pops.points,
    );
  }

  setCab(car: CarId, exhaustVariant: number): void {
    this.cab = cabAnchors(car, exhaustVariant);
    this.flameTips = singleExhaust(this.cab) ? this.exhausts.slice(0, 1) : this.exhausts;
  }

  setMood(visual: Pick<MoodVisual, "wetness" | "underglowScale">): void {
    this.wetness = visual.wetness;
    this.glow.setMoodBoost(visual.underglowScale);
  }

  get flamePop(): number {
    return this.flame.pop;
  }

  get count(): number {
    return (
      this.smoke.count +
      this.streaks.count +
      this.air.count +
      this.flashes.count +
      this.coins.count +
      this.confettiBits.count +
      this.rings.count +
      this.debris.count +
      this.pops.count
    );
  }

  update(pose: CabPoseFx, fx: CabFx, dt: number, camera: PerspectiveCamera, height: number): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const { exhaust, tail, wheel } = this.activeAnchors();
    const scale = this.bodyScale;
    const reach = this.bodyReach();
    this.shaveTrail = Math.max(0, this.shaveTrail - dt);
    this.driftBurstTrail = Math.max(0, this.driftBurstTrail - dt);
    this.slingshotTrail = Math.max(0, this.slingshotTrail - dt);
    for (let side = LEFT; side <= RIGHT; side++) {
      anchorPoint(pose, exhaust[side]!, scale, exhaust[side]!.y * scale, this.exhausts[side]!);
      const point = anchorPoint(
        pose,
        wheel[side]!,
        scale,
        wheel[side]!.y * scale,
        this.wheels[side]!,
      );
      if (fx.marking) this.skids.mark(side, point.x, point.y, point.z, fx.markStrength);
      else this.skids.lift(side);
    }
    if (fx.backfire) {
      if (this.director.ask(this.flamePool)) this.flame.backfire(1);
      if (this.director.ask(this.sparkPool)) this.emitExhaustSparks(pose, 4, 0);
      if (this.director.ask(this.smokePool)) {
        const tip = this.flameTips[0]!;
        this.puff(
          tip.x,
          tip.y + 0.08,
          tip.z,
          -cos * 4 + (this.random() - 0.5) * 1.4,
          0.7 + this.random() * 0.6,
          sin * 4 + (this.random() - 0.5) * 1.4,
          SMOKE,
          0.35,
          0.42,
        );
      }
      this.glow.flash("#ff7a18", 0.95, -0.45);
    }
    if (fx.driftTierUp === 1 || fx.driftTierUp === 2) {
      this.driftTierPop(pose, fx.driftTierUp);
    }
    if (this.shaveTrail > 0.6 && !this.reducedMotion && this.director.ask(this.sparkPool)) {
      this.shaveSparkDebt += SHAVE_SPARK_RATE * this.sparkScale * dt;
      while (this.shaveSparkDebt >= 1) {
        this.shaveSparkDebt -= 1;
        this.emitShaveSpark(pose, reach, this.shaveSide);
      }
    } else {
      this.shaveSparkDebt = 0;
    }
    const burning = fx.boost && this.director.ask(this.flamePool);
    const smoking = (fx.smokeRate > 0 || fx.dustRate > 0) && this.director.ask(this.smokePool);
    const sparking = fx.sparkRate > 0 && this.director.ask(this.sparkPool);

    const smokeRate = fx.smokeRate * this.smokeScale;
    const dustRate = fx.dustRate * this.smokeScale;
    const load = smokeRate + (dustRate * DUST_PER_DEBT) / SMOKE_CLUMP;
    const life = Math.min(1, this.smokeCeiling / load) ** SMOKE_LIFE_FALLOFF;
    const wet = this.wetness >= 0.5;
    const smokeTone = wet ? WET_SPRAY : SMOKE;
    const gritTone = wet ? WET_DROPLET : fx.driftTier === 2 ? DRIFT_DUST_HOT : DRIFT_DUST;
    this.smokeDebt = smoking ? this.smokeDebt + smokeRate * dt : 0;
    while (this.smokeDebt >= 1) {
      this.smokeDebt -= 1;
      const side = this.random() < 0.5 ? LEFT : RIGHT;
      const point = anchorPoint(
        pose,
        wheel[side]!,
        scale,
        wheel[side]!.y * scale + SMOKE_LIFT,
        this.emit,
      );
      for (let clump = 0; clump < SMOKE_CLUMP; clump++) {
        this.puff(
          point.x + (this.random() - 0.5) * 0.6,
          point.y + this.random() * 0.1,
          point.z + (this.random() - 0.5) * 0.6,
          (this.random() - 0.5) * (wet ? 2.8 : 2) - cos * (wet ? 2.8 : 1.5),
          (wet ? 1.1 : 0.6) + this.random() * (wet ? 1.3 : 0.8),
          (this.random() - 0.5) * (wet ? 2.8 : 2) + sin * (wet ? 2.8 : 1.5),
          smokeTone,
          (wet ? 0.42 + this.random() * 0.25 : 0.6 + this.random() * 0.3) * life,
          wet ? 0.58 : 0.7,
        );
      }
    }

    const speed = fx.speed ?? 0;
    const spraying =
      this.wetness >= 0.85 &&
      !fx.airborne &&
      speed >= WET_ROOSTERTAIL_MIN_SPEED &&
      this.director.ask(this.smokePool);
    if (spraying) {
      const speedScale = Math.min(1.6, speed / 24);
      this.sprayDebt += WET_ROOSTERTAIL_RATE * speedScale * this.smokeScale * dt;
      while (this.sprayDebt >= 1) {
        this.sprayDebt -= 1;
        const side = this.random() < 0.5 ? LEFT : RIGHT;
        const point = this.wheels[side]!;
        this.puff(
          point.x + (this.random() - 0.5) * 0.35,
          point.y + 0.12,
          point.z + (this.random() - 0.5) * 0.35,
          -cos * (3.2 + this.random() * 2.4) + (this.random() - 0.5) * 1.4,
          1.2 + this.random() * 1.4,
          sin * (3.2 + this.random() * 2.4) + (this.random() - 0.5) * 1.4,
          WET_SPRAY,
          0.32 + this.random() * 0.2,
          0.42 + this.random() * 0.2,
        );
      }
    } else {
      this.sprayDebt = 0;
    }

    const lateral = fx.lateralSpeed ?? 0;
    this.dustDebt = smoking ? this.dustDebt + dustRate * dt : 0;
    while (this.dustDebt >= 1) {
      this.dustDebt -= 1;
      for (let grit = 0; grit < DUST_PER_DEBT; grit++) {
        const side = this.random() < 0.5 ? LEFT : RIGHT;
        const point = this.wheels[side]!;
        const outSign = Math.abs(lateral) > 0.5 ? Math.sign(lateral) : side === RIGHT ? -1 : 1;
        const out = 3.5 + this.random() * 3.5;
        const back = 1.5 + this.random() * 2.0;
        const jitter = (this.random() - 0.5) * 1.4;
        this.puff(
          point.x + (this.random() - 0.5) * 0.3,
          point.y + 0.05,
          point.z + (this.random() - 0.5) * 0.3,
          -cos * back - sin * (outSign * out + jitter),
          2.0 + this.random() * 1.6,
          sin * back - cos * (outSign * out + jitter),
          gritTone,
          0.3 + this.random() * 0.2,
          0.15 + this.random() * 0.15,
          DUST_FLAT,
          DUST_GRAVITY,
          point.y,
        );
      }
    }

    if (sparking) this.emitSparks(fx.sparkRate, pose, dt, fx.driftTier);
    else this.sparkDebt = 0;
    this.flame.update(
      this.doubleDecker ? this.exhausts : this.flameTips,
      pose.heading,
      dt,
      burning,
      fx.onset && burning,
    );
    const glowWanted =
      fx.boost || fx.driftTier > 0 || Boolean(fx.brakingGlow) || this.glow.hasFlash;
    const glowActive = glowWanted && this.director.ask(this.glowPool);
    this.glow.update(
      pose,
      {
        boost: fx.boost,
        driftTier: fx.driftTier,
        braking: Boolean(fx.brakingGlow),
        reachAlong: reach.along,
        reachAcross: reach.across,
        active: glowActive,
      },
      dt,
    );
    if (fx.landedAfter > 0) {
      const strength = Math.min(1, fx.landedAfter / 1.5);
      this.dust(pose, strength);
      this.landing(pose, strength);
    }

    const shaveReach = this.shaveTrail > 0 ? MAX_REACH * Math.min(1, this.shaveTrail * 2.2) : 0;
    const burstReach =
      this.driftBurstTrail > 0 ? MAX_REACH * Math.min(1, this.driftBurstTrail * 2.6) : 0;
    const slingshotReach =
      this.slingshotTrail > 0 ? MAX_REACH * Math.min(1, this.slingshotTrail * 2.2) : 0;
    const trailReach = this.trailing(
      Math.max(fx.trailReach, shaveReach, burstReach, slingshotReach),
    );
    const trailBoost =
      fx.boost || this.shaveTrail > 0 || this.driftBurstTrail > 0 || this.slingshotTrail > 0;
    const gradient =
      this.shaveTrail > 0
        ? GOLD_TRAIL_STOPS
        : this.driftBurstTrail > 0
          ? this.driftBurstTier === 2
            ? GOLD_TRAIL_STOPS
            : CYAN_TRAIL_STOPS
          : this.slingshotTrail > 0 || fx.slingshot
            ? CYAN_TRAIL_STOPS
            : trailGradient(this.trailColor, fx.boost);
    for (let ribbon = 0; ribbon < LOCAL_RIBBONS; ribbon++) {
      this.trails.feed(
        ribbon,
        anchorPoint(pose, tail[ribbon]!, scale, 0, this.tail),
        tail[ribbon]!.y * scale,
        fx.airborne,
        trailReach,
        gradient,
        trailBoost,
      );
    }
    this.remoteTrails.update(this.watched, camera.position, dt, this.watchedGround);
    this.watched = [];
    this.trails.update(camera.position, dt);

    this.coins.setViewport(height, camera.fov);
    this.confettiBits.setViewport(height, camera.fov);
    this.pops.setViewport(height, camera.fov);
    this.eyeView.tanHalfFov = Math.tan((camera.fov * Math.PI) / 360);
    this.eyeView.aspect = camera.aspect;
    this.smoke.fadeNearEye(camera.position, this.eyeView);
    this.smoke.update(dt);
    this.streaks.update(dt);
    this.coins.update(dt, camera.position);
    this.confettiBits.update(dt, camera.position);
    this.rings.update(dt);
    this.debris.update(dt);
    this.debris.mesh.visible = this.debris.count > 0;
    this.pops.update(dt, camera.position);
    this.flashes.update(dt);
    const airing = fx.airborne && this.director.ask(this.airPool);
    this.ground.height = 0;
    if (airing) this.groundAt(pose.x, pose.y, pose.z, this.ground);
    this.air.update(
      pose,
      {
        active: airing,
        airTime: fx.airTime ?? -1,
        boost: fx.boost,
        groundHeight: this.ground.height,
        reachAlong: reach.along,
        reachAcross: reach.across,
        bodyScale: this.bodyScale,
        doubleDecker: this.doubleDecker,
      },
      dt,
      camera.position,
    );
    const slipWanted =
      (this.draftCharge > 0.01 && this.draftLeader !== undefined) || this.slingshotRemaining > 0.01;
    if (slipWanted && this.director.ask(this.slipstreamPool)) {
      this.slipstream.update(pose, this.draftLeader, this.draftCharge, this.slingshotRemaining, dt);
    } else {
      this.slipstream.expire();
    }
    this.director.resolve(dt);
  }

  scrape(pose: CabPoseFx & Momentum, speed: number, away: Direction): void {
    const reach = this.bodyReach();
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const length = Math.hypot(away.x, away.y);
    const nx = length > 0 ? away.x / length : -cos;
    const ny = length > 0 ? away.y / length : -sin;
    const side = (nx * sin - ny * cos >= 0 ? 1 : -1) * SCRAPE_SIDE * reach.across;
    const ahead = SCRAPE_AHEAD * reach.along;
    const into = pose.vx * nx + pose.vy * ny;
    const vx = pose.vx - into * nx;
    const vy = pose.vy - into * ny;
    const hitX = pose.x + cos * ahead - sin * side;
    const hitY = pose.y + sin * ahead + cos * side;
    this.sparkBurst(
      {
        x: hitX,
        y: hitY,
        z: pose.z,
        vx,
        vy,
      },
      {
        aim: Math.hypot(vx, vy) > 0 ? Math.atan2(vy, vx) : pose.heading,
        cone: SCRAPE_CONE,
        pace: speed,
        count: SCRAPE_SPARKS,
        life: SCRAPE_LIFE,
        rise: SCRAPE_RISE,
        thickness: SCRAPE_THICKNESS,
        stretch: SCRAPE_STRETCH,
        wall: { x: nx, y: ny },
      },
    );
    this.impactFlash(hitX, hitY, pose.z, "#ffe49e", Math.min(1.2, 0.7 + speed / 35));
  }

  clash(at: SparkPoint, closing: number): void {
    this.sparkBurst(at, {
      aim: 0,
      cone: Math.PI,
      pace: Math.max(closing, CLASH_PACE_FLOOR),
      count: CLASH_SPARKS,
      life: SPARK_LIFE,
      rise: CLASH_RISE,
      thickness: 1,
      stretch: 1,
    });
    this.impactFlash(at.x, at.y, at.z, "#fff2b3", Math.min(1.25, 0.65 + closing / 25));
  }

  /** Emits directional lunge streaks, warm flash, and tight ground ring for a Bash lunge. */
  bashLunge(pose: CabPoseFx, dx: number, dy: number): void {
    const aim = Math.atan2(-dy, -dx);
    this.sparkBurst(
      { x: pose.x, y: pose.y, z: pose.z, vx: dx * 12, vy: dy * 12 },
      {
        aim,
        cone: 0.55,
        pace: 18,
        count: 14,
        life: [0.16, 0.14],
        rise: [0.8, 1.8],
        thickness: 1.8,
        stretch: 1.4,
      },
    );
    if (this.director.ask(this.ringPool)) {
      this.groundAt(pose.x, pose.y, pose.z, this.ground);
      this.rings.emit(pose.x, pose.y, pose.z, 2.6, "#ff8a00", this.ground.gx, this.ground.gy);
    }
    this.glow.flash("#ff8a00", 0.9, 0.08);
  }

  /** Emits heavy crash sparks, impact star/halo, and ground shock ring on a Yoink/Bash hit. */
  bashImpact(
    at: { x: number; y: number; z: number; vx?: number; vy?: number },
    closing: number,
    isPoach: boolean,
  ): void {
    const point: SparkPoint = { x: at.x, y: at.y, z: at.z, vx: at.vx ?? 0, vy: at.vy ?? 0 };
    const color = isPoach ? "#ffd60a" : "#ff8a00";
    this.sparkBurst(point, {
      aim: 0,
      cone: Math.PI,
      pace: Math.max(closing, 22),
      count: isPoach ? 26 : 20,
      life: [0.22, 0.22],
      rise: [1.5, 3.8],
      thickness: 2,
      stretch: 1.3,
    });
    this.impactFlash(at.x, at.y, at.z, color, isPoach ? 1.5 : 1.25);
    if (this.director.ask(this.ringPool)) {
      this.groundAt(at.x, at.y, at.z, this.ground);
      this.rings.emit(
        at.x,
        at.y,
        at.z,
        isPoach ? 5.5 : 4.2,
        isPoach ? "#ffd60a" : "#ff4d5e",
        this.ground.gx,
        this.ground.gy,
      );
    }
  }

  /** Emits a twin-tone electric spark explosion & ring when two Bash lunges collide in a Clash. */
  bashClash(at: { x: number; y: number; z: number }): void {
    const point: SparkPoint = { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0 };
    this.sparkBurst(point, {
      aim: 0,
      cone: Math.PI,
      pace: 30,
      count: 32,
      life: [0.24, 0.24],
      rise: [2, 4.5],
      thickness: 2.2,
      stretch: 1.4,
    });
    this.impactFlash(at.x, at.y, at.z, "#38bdf8", 1.65);
    if (this.director.ask(this.ringPool)) {
      this.groundAt(at.x, at.y, at.z, this.ground);
      this.rings.emit(at.x, at.y, at.z, 6.5, "#38bdf8", this.ground.gx, this.ground.gy);
    }
  }

  /** Emits cyan-gold shock ring, star flash, and trail flare on Slingshot launch. */
  slingshotBurst(pose: CabPoseFx): void {
    this.slingshotTrail = this.reducedMotion ? 0.35 : 0.65;
    if (this.director.ask(this.flashPool)) {
      this.flashes.emitStar(pose.x, pose.y, pose.z + 0.75, "#fde047", 2.3, 0.2);
      this.flashes.emitHalo(pose.x, pose.y, pose.z + 0.65, "#38bdf8", 2.1, 0.18);
    }
    if (this.director.ask(this.ringPool)) {
      this.groundAt(pose.x, pose.y, pose.z, this.ground);
      this.rings.emit(pose.x, pose.y, pose.z, 4.8, "#38bdf8", this.ground.gx, this.ground.gy);
    }
    this.glow.flash("#38bdf8", 1.0, 0.08);
  }

  setSlipstream(charge: number, leader: CabPoseFx | undefined, slingshotRemaining: number): void {
    this.draftCharge = charge;
    this.draftLeader = leader;
    this.slingshotRemaining = slingshotRemaining;
  }

  closeShave(pose: CabPoseFx, grazed?: { x: number; y: number; z: number }): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const rightX = sin;
    const rightY = -cos;
    const reach = this.bodyReach();
    if (grazed) {
      const sideDot = (grazed.x - pose.x) * rightX + (grazed.y - pose.y) * rightY;
      this.shaveSide = sideDot >= 0 ? 1 : -1;
    } else {
      this.shaveSide = 1;
    }
    this.shaveTrail = this.reducedMotion ? SHAVE_CALM_SECONDS : SHAVE_TRAIL_SECONDS;
    const fenderX = pose.x - cos * 0.6 + rightX * this.shaveSide * 1.05 * reach.across;
    const fenderY = pose.y - sin * 0.6 + rightY * this.shaveSide * 1.05 * reach.across;
    if (this.director.ask(this.flashPool)) {
      this.flashes.emitStar(fenderX, fenderY, pose.z + 0.75, "#ffe46b", 1.85, 0.18);
    }
    if (this.director.ask(this.sparkPool)) {
      const count = Math.max(4, Math.ceil(10 * this.sparkScale));
      for (let i = 0; i < count; i++) {
        this.emitShaveSpark(pose, reach, this.shaveSide);
      }
    }
    this.glow.flash("#ffd83d", 0.95, 0);
  }

  impactFlash(x: number, y: number, z: number, color = "#fff4cc", scale = 1): void {
    if (this.director.ask(this.flashPool)) {
      this.flashes.emitStar(x, y, z + 0.7, color, 2.2 * scale, 0.16);
      this.flashes.emitHalo(x, y, z + 0.6, color, 1.8 * scale, 0.14);
    }
    this.glow.flash(color, 0.9 * Math.min(1.2, scale), 0.1);
  }

  private sparkBurst(at: SparkPoint, spray: SparkSpray): void {
    if (!this.director.ask(this.sparkPool)) return;
    const { aim, cone, pace, life, rise, thickness, stretch, wall } = spray;
    const count = Math.ceil(spray.count * this.sparkScale);
    for (let i = 0; i < count; i++) {
      const heading = aim + (this.random() - 0.5) * 2 * cone;
      const speed = pace * (SCRAPE_PACE[0] + this.random() * (SCRAPE_PACE[1] - SCRAPE_PACE[0]));
      let dx = Math.cos(heading) * speed;
      let dy = Math.sin(heading) * speed;
      if (wall) {
        const inward = Math.min(0, dx * wall.x + dy * wall.y);
        dx -= 2 * inward * wall.x;
        dy -= 2 * inward * wall.y;
      }
      this.streaks.emit(
        at.x,
        at.z + 0.4 + this.random() * 0.4,
        -at.y,
        at.vx + dx,
        rise[0] + this.random() * rise[1],
        -at.vy - dy,
        life[0] + this.random() * life[1],
        at.z,
        (SPARK_SIZE[0] + this.random() * SPARK_SIZE[1]) * thickness,
        stretch,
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
    this.shaveTrail = 0;
    this.shaveSparkDebt = 0;
    this.driftBurstTrail = 0;
    this.slingshotTrail = 0;
    this.draftCharge = 0;
    this.draftLeader = undefined;
    this.slingshotRemaining = 0;
    this.slipstream.expire();
    this.air.teleported();
    this.skids.lift(0);
    this.skids.lift(1);
  }

  expire(): void {
    this.smoke.expire();
    this.streaks.expire();
    this.air.expire();
    this.flame.expire();
    this.glow.expire();
    this.flashes.expire();
    this.coins.expire();
    this.confettiBits.expire();
    this.debris.expire();
    this.rings.expire();
    this.pops.expire();
    this.skids.clear();
    this.teleported();
    this.director.reset();
  }

  shockwave(x: number, y: number, z: number, radius: number): void {
    this.director.ask(this.ringPool);
    this.rings.emit(x, y, z, radius, "#facc15");
    this.director.ask(this.particlePool);
    this.sparks.burst(x, y + 1, z, Math.ceil(40 * this.scale), ["#facc15"], 14, 1.4, 0.7);
  }

  pickupBurst(x: number, y: number, z: number): void {
    this.director.ask(this.particlePool);
    this.sparks.burst(x, y + 1, z, Math.ceil(40 * this.scale), SPARKLE, 8, 1.1, 0.6);
    this.director.ask(this.smokePool, "pickup");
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
    this.director.ask(this.coinPool);
    this.director.ask(this.particlePool);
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
    this.director.ask(this.confettiPool);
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
    this.director.ask(this.coinPool);
    this.director.ask(this.particlePool);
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

  debrisPuff(x: number, y: number, z: number, carry: Momentum = STILL): void {
    if (!this.director.ask(this.smokePool)) return;
    for (let i = 0; i < 6 * this.smokeScale; i++) {
      this.puff(
        x + (this.random() - 0.5),
        y,
        z + (this.random() - 0.5),
        carry.vx + (this.random() - 0.5) * 3,
        1 + this.random(),
        -carry.vy + (this.random() - 0.5) * 3,
        DUST,
        0.8,
        0.9,
      );
    }
  }

  /** Blasts flying banknotes and gold coins when Midas Smash shatters a street prop. */
  moneyBurst(x: number, y: number, z: number, carry: Momentum = STILL): void {
    const bills = Math.max(6, Math.ceil(16 * this.scale));
    this.director.ask(this.confettiPool);
    for (let i = 0; i < bills; i++) {
      const angle = this.random() * Math.PI * 2;
      const pace = 2.5 + this.random() * 5.5;
      this.confettiBits.emit({
        x: x + (this.random() - 0.5) * 0.8,
        y: y + 0.5 + this.random() * 0.6,
        z: z + (this.random() - 0.5) * 0.8,
        vx: carry.vx * 0.35 + Math.cos(angle) * pace,
        vy: 5.5 + this.random() * 5.5,
        vz: -carry.vy * 0.35 + Math.sin(angle) * pace,
        color: MONEY_BILLS[i % MONEY_BILLS.length]!,
        life: 0.95 + this.random() * 0.55,
        size: 0.34 + this.random() * 0.14,
        grow: 0,
      });
    }
    const coinCount = Math.max(3, Math.ceil(6 * this.scale));
    this.director.ask(this.coinPool);
    for (let i = 0; i < coinCount; i++) {
      const angle = this.random() * Math.PI * 2;
      const pace = 2 + this.random() * 4;
      this.coins.emit({
        x,
        y: y + 0.6,
        z,
        vx: carry.vx * 0.3 + Math.cos(angle) * pace,
        vy: 6.5 + this.random() * 4,
        vz: -carry.vy * 0.3 + Math.sin(angle) * pace,
        color: "#ffffff",
        life: 0.7 + this.random() * 0.3,
        size: 0.6,
        grow: 0,
      });
    }
    this.director.ask(this.particlePool);
    this.sparks.burst(x, y + 0.6, z, Math.ceil(14 * this.scale), COIN_SPARKS, 7, 0.55, 0.3);
  }

  /** Emits inward-pulling magnetic sparks around the cab while Fare & Coin Magnet is active. */
  magnetAura(x: number, y: number, z: number): void {
    this.director.ask(this.particlePool);
    const count = Math.max(2, Math.ceil(5 * this.sparkScale));
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const radius = 5 + this.random() * 5;
      const sx = x + Math.cos(angle) * radius;
      const sy = y + 0.3 + this.random() * 1.4;
      const sz = z + Math.sin(angle) * radius;
      const pull = 14 + this.random() * 8;
      this.sparks.emit(
        sx,
        sy,
        sz,
        -Math.cos(angle) * pull,
        (y + 0.8 - sy) * 2.5,
        -Math.sin(angle) * pull,
        MAGNET_SPARKS[i % MAGNET_SPARKS.length]!,
        0.34,
        0,
      );
    }
  }

  /** Emits a short magnetic particle stream from a pulled coin toward the cab. */
  magnetPull(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number,
  ): void {
    this.director.ask(this.particlePool);
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dz = toZ - fromZ;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const speed = Math.min(45, dist / 0.25);
    const count = Math.max(3, Math.ceil(7 * this.sparkScale));
    for (let i = 0; i < count; i++) {
      const t = (i / count) * 0.35;
      this.sparks.emit(
        fromX + dx * t + (this.random() - 0.5) * 0.5,
        fromY + dy * t + (this.random() - 0.5) * 0.4,
        fromZ + dz * t + (this.random() - 0.5) * 0.5,
        (dx / dist) * speed + (this.random() - 0.5) * 3,
        (dy / dist) * speed + 2 + this.random() * 2,
        (dz / dist) * speed + (this.random() - 0.5) * 3,
        MAGNET_SPARKS[i % MAGNET_SPARKS.length]!,
        0.28,
        0,
      );
    }
  }

  splash(pose: CabPoseFx): void {
    const puffing = this.director.ask(this.smokePool);
    if (this.director.ask(this.ringPool))
      this.rings.emit(pose.x, pose.y, pose.z, SPLASH_RING, SPLASH_COLOR, 0, 0);
    if (!puffing) return;
    const count = Math.ceil(SPLASH_PUFFS * this.smokeScale);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.random() * 0.4;
      const out = SPLASH_SPEED[0] + this.random() * SPLASH_SPEED[1];
      this.puff(
        pose.x + Math.cos(angle) * 0.8,
        pose.z + 0.1,
        -(pose.y + Math.sin(angle) * 0.8),
        Math.cos(angle) * out,
        SPLASH_LIFT[0] + this.random() * SPLASH_LIFT[1],
        -Math.sin(angle) * out,
        SPLASH_PUFF,
        SPLASH_LIFE[0] + this.random() * SPLASH_LIFE[1],
        SPLASH_SIZE[0] + this.random() * SPLASH_SIZE[1],
      );
    }
  }

  soapBubbles(x: number, y: number, z: number, vx: number, vy: number, dt: number): void {
    this.soapDebt += SOAP_BUBBLE_RATE * this.smokeScale * dt;
    if (this.soapDebt < 1) return;
    if (!this.director.ask(this.smokePool)) {
      this.soapDebt = Math.min(this.soapDebt, 1);
      return;
    }
    while (this.soapDebt >= 1) {
      this.soapDebt -= 1;
      const spread = 2 + this.random() * 14;
      const angle = this.random() * Math.PI * 2;
      const bx = x + Math.cos(angle) * spread;
      const by = y + Math.sin(angle) * spread;
      const tone = SOAP_PUFFS[Math.floor(this.random() * SOAP_PUFFS.length)]!;
      this.puff(
        bx,
        z + 0.25 + this.random() * 0.5,
        -by,
        vx * 0.15 + (this.random() - 0.5) * 2.4,
        1.2 + this.random() * 1.8,
        -vy * 0.15 + (this.random() - 0.5) * 2.4,
        tone,
        0.55 + this.random() * 0.45,
        0.38 + this.random() * 0.34,
      );
    }
  }

  quakeTremor(x: number, y: number, z: number): void {
    if (this.director.ask(this.ringPool)) {
      this.rings.emit(x, y, z, 9.5, QUAKE_RING_COLOR, 0, 0);
    }
    if (this.director.ask(this.smokePool)) {
      const count = Math.max(3, Math.ceil(10 * this.smokeScale));
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + this.random() * 0.35;
        const dist = 2.5 + this.random() * 8;
        const out = 2.2 + this.random() * 3.5;
        this.puff(
          x + Math.cos(angle) * dist,
          z + 0.15,
          -(y + Math.sin(angle) * dist),
          Math.cos(angle) * out,
          1.4 + this.random() * 2.2,
          -Math.sin(angle) * out,
          QUAKE_DUST,
          0.65 + this.random() * 0.35,
          0.75 + this.random() * 0.45,
        );
      }
    }
    if (!this.reducedMotion && this.director.ask(this.debrisPool)) {
      const count = Math.max(2, Math.ceil(6 * this.scale));
      const chunks: Chunk[] = [];
      for (let i = 0; i < count; i++) {
        const angle = this.random() * Math.PI * 2;
        const dist = 1.5 + this.random() * 7;
        const out = 1.5 + this.random() * 3.5;
        chunks.push({
          x: x + Math.cos(angle) * dist,
          y: y + Math.sin(angle) * dist,
          z: z + 0.15,
          vx: Math.cos(angle) * out,
          vy: Math.sin(angle) * out,
          vz: 4 + this.random() * 4.5,
          color: ROAD_CHUNK,
          size: 0.22 + this.random() * 0.16,
          life: 0.55 + this.random() * 0.35,
          dims: CHUNK_FLATTEN,
        });
      }
      this.debris.emit(chunks, z);
    }
  }

  dispose(): void {
    this.smoke.dispose();
    this.streaks.dispose();
    this.air.dispose();
    this.flame.dispose();
    this.glow.dispose();
    this.flashes.dispose();
    this.coins.dispose();
    this.confettiBits.dispose();
    this.rings.dispose();
    this.debris.dispose();
    this.pops.dispose();
    this.skids.dispose();
    this.trails.dispose();
    this.slipstream.dispose();
    for (const texture of this.textures) texture.dispose();
    this.root.clear();
  }

  private trailing(reach: number): number {
    return reach > 0 && this.director.ask(this.trailPool) ? reach : 0;
  }

  /** Emits a rearward burst of sparks when releasing a charged drift mini-turbo. */
  driftBurst(pose: CabPoseFx, tier: 1 | 2): void {
    const color = tier === 2 ? "#ffd83d" : "#38f2ff";
    this.driftBurstTier = tier;
    this.driftBurstTrail = DRIFT_BURST_SECONDS[tier];
    if (this.director.ask(this.sparkPool)) {
      const count = Math.ceil((tier === 2 ? 22 : 12) * this.sparkScale);
      const sizeScale = tier === 2 ? 1.4 : 1.15;
      const stretch = tier === 2 ? 1.5 : 1.2;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        this.emitWheelSpark(
          pose,
          side,
          6 + this.random() * 6,
          (this.random() - 0.25) * 4 * side,
          sizeScale,
          stretch,
          tier,
        );
      }
    }
    if (this.director.ask(this.flamePool)) {
      this.flame.backfire(tier === 2 ? 1.35 : 1.0);
    }
    if (this.director.ask(this.flashPool)) {
      const { wheel } = this.activeAnchors();
      for (let side = LEFT; side <= RIGHT; side++) {
        const point = anchorPoint(
          pose,
          wheel[side]!,
          this.bodyScale,
          wheel[side]!.y * this.bodyScale,
          this.emit,
        );
        this.flashes.emitStar(
          point.x,
          -point.z,
          point.y + 0.35,
          color,
          tier === 2 ? 2.1 : 1.6,
          0.18,
        );
      }
    }
    this.glow.flash(color, 1.15, -0.45);
  }

  private driftTierPop(pose: CabPoseFx, tier: 1 | 2): void {
    const color = tier === 2 ? "#ffd83d" : "#38f2ff";
    if (this.director.ask(this.flashPool)) {
      for (let side = LEFT; side <= RIGHT; side++) {
        const point = this.wheels[side]!;
        this.flashes.emitStar(
          point.x,
          -point.z,
          point.y + 0.35,
          color,
          tier === 2 ? 1.95 : 1.35,
          0.16,
        );
      }
    }
    if (this.director.ask(this.sparkPool)) {
      const count = Math.ceil((tier === 2 ? 22 : 14) * this.sparkScale);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        this.emitWheelSpark(
          pose,
          side,
          5 + this.random() * 6,
          (this.random() - 0.2) * 5 * side,
          tier === 2 ? 1.35 : 1.1,
          1.65,
          tier,
        );
      }
    }
    if (tier === 2 && this.director.ask(this.flamePool)) {
      this.flame.backfire(0.85);
    }
    this.glow.flash(color, 1.0, -0.25);
  }

  private emitShaveSpark(
    pose: CabPoseFx,
    reach: { along: number; across: number },
    side: 1 | -1,
  ): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const rightX = sin;
    const rightY = -cos;
    const along = (this.random() * 1.4 - 1.1) * reach.along;
    const lateral = side * (0.9 + this.random() * 0.3) * reach.across;
    const wx = pose.x + cos * along + rightX * lateral;
    const wy = pose.y + sin * along + rightY * lateral;
    const wz = pose.z + 0.35 + this.random() * 0.45;
    const back = 7 + this.random() * 6;
    const out = 0.5 + this.random() * 1.6;
    this.streaks.emit(
      wx,
      wz,
      -wy,
      -cos * back + rightX * side * out,
      1.2 + this.random() * 2.2,
      sin * back - rightY * side * out,
      0.16 + this.random() * 0.1,
      pose.z,
      0.95,
      1.45,
      2,
    );
  }

  private emitExhaustSparks(pose: CabPoseFx, count: number, tone: 0 | 1 | 2): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const scaled = Math.max(1, Math.ceil(count * this.sparkScale));
    for (let i = 0; i < scaled; i++) {
      const tip = this.flameTips[i % this.flameTips.length]!;
      const back = 5 + this.random() * 6;
      const spread = (this.random() - 0.5) * 3;
      this.streaks.emit(
        tip.x,
        tip.y,
        tip.z,
        -cos * back - sin * spread,
        1 + this.random() * 2.5,
        sin * back - cos * spread,
        0.11 + this.random() * 0.09,
        pose.z,
        0.85,
        1.35,
        tone,
      );
    }
  }

  private emitSparks(
    rate: number,
    pose: CabPoseFx,
    dt: number,
    driftTier: DriftBoostTier = 0,
  ): void {
    this.sparkDebt += rate * this.sparkScale * dt;
    const tierScale = driftTier === 2 ? 1.25 : 1;
    while (this.sparkDebt >= 1) {
      this.sparkDebt -= 1;
      const side = this.random() < 0.5 ? 1 : -1;
      this.emitWheelSpark(
        pose,
        side,
        2 + this.random() * 4,
        this.random() * 3 * side,
        tierScale,
        tierScale,
        driftTier,
      );
    }
  }

  private emitWheelSpark(
    pose: CabPoseFx,
    side: 1 | -1,
    back: number,
    out: number,
    sizeScale: number,
    stretch: number,
    tone: DriftBoostTier,
  ): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const tyre = this.activeAnchors().wheel[side === 1 ? LEFT : RIGHT]!;
    const point = anchorPoint(
      pose,
      tyre,
      this.bodyScale,
      tyre.y * this.bodyScale + SPARK_LIFT,
      this.emit,
    );
    this.streaks.emit(
      point.x,
      point.y,
      point.z,
      -cos * back - sin * out,
      2 + this.random() * 4,
      sin * back - cos * out,
      SPARK_LIFE[0] + this.random() * SPARK_LIFE[1],
      point.y - 0.1,
      (SPARK_SIZE[0] + this.random() * SPARK_SIZE[1]) * sizeScale,
      stretch,
      tone,
    );
  }

  private puff(
    x: number,
    height: number,
    z: number,
    vx: number,
    vHeight: number,
    vz: number,
    color: Color,
    life: number,
    size: number,
    dims?: Chunk["dims"],
    gravity?: number,
    floor = 0,
  ): void {
    const motion = this.smokeMotion;
    const chunk = this.puffChunk;
    chunk.x = x;
    chunk.y = -z;
    chunk.z = height;
    chunk.vx = vx * motion;
    chunk.vy = -vz * motion;
    chunk.vz = vHeight * motion;
    chunk.color = color;
    chunk.life = life;
    chunk.size = size * this.puffSize;
    chunk.dims = dims;
    chunk.gravity = gravity;
    this.smoke.emit(this.puffBatch, floor);
  }

  private activeAnchors(): CabAnchors {
    return this.doubleDecker ? DOUBLE_DECKER_ANCHORS : this.cab;
  }

  private bodyReach(): { along: number; across: number } {
    const { tail, wheel } = this.activeAnchors();
    this.reach.along = (-tail[0].x / STOCK_REAR) * this.bodyScale;
    this.reach.across = (Math.abs(wheel[0].z) / STOCK_TRACK) * this.bodyScale;
    return this.reach;
  }

  private landing(pose: CabPoseFx, strength: number): void {
    if (this.director.ask(this.ringPool)) {
      this.groundAt(pose.x, pose.y, pose.z, this.ground);
      this.rings.emit(
        pose.x,
        pose.y,
        pose.z,
        LANDING_RING[0] + LANDING_RING[1] * strength,
        LANDING_RING_COLOR,
        this.ground.gx,
        this.ground.gy,
      );
    }
    if (this.reducedMotion || !this.director.ask(this.debrisPool)) return;
    const count = landingChunkCount(strength, this.scale);
    const reach = this.bodyReach();
    const chunks: Chunk[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.random() * 0.6;
      const out = CHUNK_SPEED[0] + this.random() * CHUNK_SPEED[1] * (0.5 + strength);
      chunks.push({
        x: pose.x + Math.cos(angle) * LANDING_ALONG * 0.7 * reach.along,
        y: pose.y + Math.sin(angle) * LANDING_ACROSS * reach.across,
        z: pose.z + 0.2,
        vx: Math.cos(angle) * out,
        vy: Math.sin(angle) * out,
        vz: CHUNK_LIFT[0] + this.random() * CHUNK_LIFT[1] * strength,
        color: ROAD_CHUNK,
        size: CHUNK_SIZE[0] + this.random() * CHUNK_SIZE[1],
        life: CHUNK_LIFE[0] + this.random() * CHUNK_LIFE[1],
        dims: CHUNK_FLATTEN,
      });
    }
    this.debris.emit(chunks, pose.z);
  }

  private dust(pose: CabPoseFx, strength: number): void {
    if (!this.director.ask(this.smokePool)) return;
    const count = Math.max(LANDING_MIN_CLUMPS, Math.ceil((22 + 18 * strength) * this.smokeScale));
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const reach = this.bodyReach();
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.random() * 0.2;
      const along = Math.cos(angle) * LANDING_ALONG * reach.along;
      const across = Math.sin(angle) * LANDING_ACROSS * reach.across;
      const outX = cos * along - sin * across;
      const outY = sin * along + cos * across;
      const pace = (2.5 + strength * 2) / Math.sqrt(outX * outX + outY * outY);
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
