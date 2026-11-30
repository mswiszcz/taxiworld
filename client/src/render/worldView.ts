import {
  AdditiveBlending,
  BoxGeometry,
  DoubleSide,
  Group,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import {
  ITEMS,
  type CabTier,
  type CarId,
  type CollisionWorld,
  type CustomerView,
  type DriverId,
  type EffectKind,
  type ParcelView,
  type PigeonView,
  type Road,
  type SlickView,
} from "@taxiworld/shared";
import { bodyLookKey, type CabLook } from "../game/cabLook.ts";
import type { Pose } from "../net/interpolation.ts";
import { ContactShadows, footprintOf, type Footprint } from "./contactShadows.ts";
import { CrowdSpots, crowdLod } from "./crowd.ts";
import { Reactions, facesCab, figurePose, type Mood } from "./crowdMood.ts";
import { Figures } from "./figures.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { buildCar } from "./models/car.ts";
import {
  birdGeometry,
  busGeometry,
  cloudGeometry,
  glowGeometry,
  puddleGeometry,
  umbrellaGeometry,
} from "./models/effects.ts";
import { bakeGeometry, bakedMaterial } from "./models/parts.ts";
import { CUSTOMER_HEX, customerMarkerGeometry, customerRingGeometry } from "./models/people.ts";
import { tintMaterial } from "./models/tint.ts";
import {
  TRAFFIC_VARIANTS,
  trafficGeometry,
  trafficLook,
  type TrafficVariant,
} from "./models/traffic.ts";
import { Particles } from "./particles.ts";
import {
  DEFAULT_AXLES,
  TiltFollower,
  applyTilt,
  wheelGround,
  type Axles,
  type HeightAt,
} from "./groundTilt.ts";
import { BodyDynamics } from "./suspension.ts";
import { parcelTexture, radialTexture } from "./textures.ts";

export interface CabPose {
  net: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  tier: CabTier;
  effects: readonly EffectKind[];
  car: CarId;
  driver: DriverId;
  look: CabLook;
}

export interface Jumper {
  id: number;
  x: number;
  y: number;
  lift: number;
  yaw: number;
  mood: Extract<Mood, "leap" | "cheer">;
  tint: string;
}

export interface WorldViewFrame {
  time: number;
  dt: number;
  own: CabPose | undefined;
  remotes: readonly CabPose[];
  traffic: ReadonlyMap<number, Pose>;
  customers: readonly CustomerView[];
  hiddenCustomers: ReadonlySet<number>;
  jumpers: readonly Jumper[];
  parcels: readonly ParcelView[];
  slicks: readonly SlickView[];
  pigeons: readonly PigeonView[];
}

const SPIN_RATE = 14;
const DOUBLE_DECKER_SCALE = 1.2;
const FLOCK = 7;
const PIGEON_HEIGHT = 4;
const PIGEON_SMOOTHING = 12;
const PARCEL_HEIGHT = 1.4;
const SLICK_FADE = 2;
const TRAIL_RATE: Record<CabTier, number> = { plain: 0, chrome: 0, gold: 22, royal: 50 };
const TRAIL_COLORS: Record<CabTier, string[]> = {
  plain: [],
  chrome: [],
  gold: ["#ffd86b", "#ffb42e"],
  royal: ["#c39bff", "#ffd86b", "#ff7bd5"],
};
const LOOK_TRAIL_RATE = 26;
const LOOK_TRAIL_FROM = 10;
const LOOK_TRAIL_FULL = 22;
const EXHAUST_COLORS = ["#ffcf3f", "#ff7a1a", "#ff3d00"];
const CAB_FOOTPRINT: Footprint = { length: 4.4, width: 2.1 };
const PERSON_FOOTPRINT: Footprint = { length: 0.8, width: 0.8 };
const CROWD_RADIUS = 100;
const CROWD_LIMIT = 160;
const CHEER_SECONDS = 2.2;
const BODY_PIVOT = 0.55;
const AIR_GAP = 0.3;
const SHIRTS = [
  "#ff8a00",
  "#3ba3ff",
  "#f29bb4",
  "#3be37a",
  "#ffd23f",
  "#9b6bff",
  "#ff4d4d",
  "#f5f5f5",
  "#19b5a5",
];

function tintedMaterial(options: ConstructorParameters<typeof MeshStandardMaterial>[0]) {
  return new MeshStandardMaterial({ vertexColors: true, ...options });
}

export class WorldView {
  readonly root = new Group();
  readonly particles = new Particles();
  private readonly cabBatches = new Map<string, InstanceLayer>();
  private readonly cabGeometries = new Map<string, BufferGeometry>();
  private readonly layers: InstanceLayer[] = [];
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
  private readonly traffic: Map<TrafficVariant, InstanceLayer>;
  private readonly trafficFootprints = new Map<TrafficVariant, Footprint>();
  private readonly shadows: ContactShadows;
  private readonly figures: Figures;
  private readonly crowd: CrowdSpots;
  private readonly reactions = new Reactions();
  private cheerUntil = 0;
  private readonly customerRings: InstanceLayer;
  private readonly customerMarkers: InstanceLayer;
  private readonly parcels: InstanceLayer;
  private readonly slicks: InstanceLayer;
  private readonly birds: InstanceLayer;
  private readonly buses: InstanceLayer;
  private readonly shields: InstanceLayer;
  private readonly clouds: InstanceLayer;
  private readonly glows: InstanceLayer;
  private readonly trafficHeights = new Map<number, number>();
  private readonly pigeonPositions = new Map<number, [number, number]>();
  private readonly trailDebt = new Map<number, number>();
  private readonly bodies = new Map<number, BodyDynamics>();
  private readonly tilts = new Map<number, TiltFollower>();
  private sampleAbove = 0;
  private readonly groundBelow: HeightAt = (x, y) =>
    this.world.groundHeight(x, y, this.sampleAbove);
  private readonly cabAxles = new Map<CarId, Axles>();
  private readonly cabMatrix = new Matrix4();
  private readonly step = new Matrix4();

  constructor(
    private readonly world: CollisionWorld,
    roads: readonly Road[],
  ) {
    this.root.add(this.particles.points);
    this.shadows = new ContactShadows(this.root, world);
    this.traffic = new Map(
      TRAFFIC_VARIANTS.map((variant) => {
        const geometry = trafficGeometry(variant);
        this.trafficFootprints.set(variant, footprintOf(geometry));
        return [variant, this.layer(geometry, tintMaterial, { castShadow: true, colored: true })];
      }),
    );
    this.figures = new Figures(this.root);
    this.crowd = new CrowdSpots(roads, {
      isFree: (x, y) => !world.isBlocked(x, y, 0.5) && !world.isInWater(x, y),
      heightAt: (x, y) => world.groundHeight(x, y),
    });
    this.customerRings = this.layer(
      customerRingGeometry(),
      this.own(new MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false })),
      { colored: true },
    );
    this.customerMarkers = this.layer(customerMarkerGeometry(), this.own(new MeshBasicMaterial()), {
      colored: true,
    });
    const parcelMap = parcelTexture();
    this.owned.push(parcelMap);
    this.parcels = this.layer(
      new BoxGeometry(1.1, 1.1, 1.1),
      this.own(
        new MeshStandardMaterial({
          map: parcelMap,
          emissive: "#ff5a3c",
          emissiveIntensity: 0.25,
          roughness: 0.5,
        }),
      ),
      { castShadow: true },
    );
    this.slicks = this.layer(
      puddleGeometry(),
      this.own(
        new MeshStandardMaterial({
          color: "#0c0b0a",
          roughness: 0.08,
          metalness: 0.6,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -8,
        }),
      ),
      { receiveShadow: true },
    );
    this.birds = this.layer(
      birdGeometry(),
      this.own(tintedMaterial({ side: DoubleSide, roughness: 0.8 })),
      {},
    );
    this.buses = this.layer(busGeometry(), bakedMaterial, { castShadow: true });
    this.shields = this.layer(
      umbrellaGeometry(),
      this.own(
        tintedMaterial({
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          side: DoubleSide,
          emissive: "#3aa8ff",
          emissiveIntensity: 0.35,
        }),
      ),
      {},
    );
    this.clouds = this.layer(
      cloudGeometry(),
      this.own(
        tintedMaterial({ transparent: true, opacity: 0.82, depthWrite: false, roughness: 1 }),
      ),
      {},
    );
    const glowMap = radialTexture("rgba(190,140,255,0.95)", "rgba(120,60,255,0)");
    this.owned.push(glowMap);
    this.glows = this.layer(
      glowGeometry(),
      this.own(
        new MeshBasicMaterial({
          map: glowMap,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      ),
      {},
    );
  }

  update(frame: WorldViewFrame): void {
    for (const layer of this.layers) layer.begin();
    for (const batch of this.cabBatches.values()) batch.begin();
    this.figures.begin();
    this.shadows.begin();

    for (const cab of frame.remotes) this.drawCab(cab, frame, false);
    this.pruneBodies(frame.remotes);
    if (frame.own) this.drawCab(frame.own, frame, true);
    this.drawTraffic(frame.traffic);
    this.drawCustomers(frame);
    this.drawCrowd(frame);
    this.drawParcels(frame);
    this.drawSlicks(frame.slicks);
    this.drawPigeons(frame);

    for (const layer of this.layers) layer.end();
    for (const batch of this.cabBatches.values()) batch.end();
    this.figures.end();
    this.shadows.end();
  }

  cheer(time: number): void {
    this.cheerUntil = time + CHEER_SECONDS;
  }

  spinAngle(effects: readonly EffectKind[], time: number): number {
    return effects.includes("spin") ? time * SPIN_RATE : 0;
  }

  dispose(): void {
    for (const layer of this.layers) layer.dispose();
    for (const batch of this.cabBatches.values()) batch.dispose();
    for (const geometry of this.cabGeometries.values()) geometry.dispose();
    for (const resource of this.owned) resource.dispose();
    this.figures.dispose();
    this.shadows.dispose();
    this.particles.dispose();
    this.root.clear();
  }

  get drawnPeople(): number {
    return this.figures.drawn;
  }

  get drawnCabs(): number {
    let total = 0;
    for (const batch of this.cabBatches.values()) total += batch.drawn;
    return total;
  }

  private drawCab(cab: CabPose, frame: WorldViewFrame, own: boolean): void {
    const yaw = cab.heading + this.spinAngle(cab.effects, frame.time);
    const decker = cab.effects.includes("doubleDecker");
    this.shadows.push(cab.x, cab.y, cab.z, yaw, CAB_FOOTPRINT);
    if (!own) {
      this.cabBatch(cab.car, cab.driver, cab.tier, cab.look).pushMatrix(
        this.leaning(cab, yaw, decker ? DOUBLE_DECKER_SCALE : 1, frame.dt),
      );
    }
    if (decker) this.buses.push(cab.x, cab.z, -cab.y, yaw);
    if (cab.effects.includes("shield")) this.shields.push(cab.x, cab.z, -cab.y, frame.time * 0.8);
    if (!own && cab.effects.includes("fog")) {
      this.clouds.push(cab.x, cab.z, -cab.y, frame.time * 0.3);
    }
    if (cab.tier === "royal") {
      const pulse = 1 + Math.sin(frame.time * 5 + cab.net) * 0.12;
      this.glows.push(cab.x, cab.z + 0.08, -cab.y, 0, pulse);
    }
    this.emitTrail(cab, frame.dt);
  }

  private leaning(cab: CabPose, yaw: number, scale: number, dt: number): Matrix4 {
    let body = this.bodies.get(cab.net);
    let tilt = this.tilts.get(cab.net);
    if (!body || !tilt) {
      body = new BodyDynamics();
      tilt = new TiltFollower();
      this.bodies.set(cab.net, body);
      this.tilts.set(cab.net, tilt);
    }
    this.sampleAbove = cab.z;
    const airborne = cab.z - this.groundBelow(cab.x, cab.y) > AIR_GAP;
    const pose = body.update(
      {
        forward: cab.vx * Math.cos(cab.heading) + cab.vy * Math.sin(cab.heading),
        heading: cab.heading,
        z: cab.z,
        airborne,
        drifting: false,
      },
      dt,
    );
    const ground = wheelGround(
      this.groundBelow,
      cab.x,
      cab.y,
      cab.z,
      yaw,
      this.cabAxles.get(cab.car) ?? DEFAULT_AXLES,
      tilt.ground,
    );
    const pivot = BODY_PIVOT * scale;
    const { cabMatrix: matrix, step } = this;
    matrix.makeTranslation(cab.x, cab.z, -cab.y);
    matrix.multiply(step.makeRotationY(yaw));
    applyTilt(matrix, tilt.step(ground, airborne, dt), step);
    matrix.multiply(step.makeTranslation(0, pivot + pose.heave, 0));
    matrix.multiply(step.makeRotationX(pose.roll));
    matrix.multiply(step.makeRotationZ(pose.pitch));
    matrix.multiply(
      step.makeScale(
        scale * (1 + pose.squash * 0.5),
        scale * (1 - pose.squash),
        scale * (1 + pose.squash * 0.5),
      ),
    );
    return matrix.multiply(step.makeTranslation(0, -BODY_PIVOT, 0));
  }

  private pruneBodies(remotes: readonly CabPose[]): void {
    if (this.bodies.size <= remotes.length) return;
    const live = new Set(remotes.map((cab) => cab.net));
    for (const net of this.bodies.keys()) {
      if (live.has(net)) continue;
      this.bodies.delete(net);
      this.tilts.delete(net);
    }
  }

  private emitTrail(cab: CabPose, dt: number): void {
    const turbo = cab.effects.includes("turbo");
    const trail = cab.look.trail;
    const speed = Math.hypot(cab.vx, cab.vy);
    const lookRate = trail
      ? LOOK_TRAIL_RATE *
        Math.min(1, Math.max(0, (speed - LOOK_TRAIL_FROM) / (LOOK_TRAIL_FULL - LOOK_TRAIL_FROM)))
      : 0;
    const baseRate = Math.max(TRAIL_RATE[cab.tier], lookRate);
    const rate = baseRate + (turbo ? 70 : 0);
    if (rate === 0) return;
    const debt = (this.trailDebt.get(cab.net) ?? 0) + rate * dt;
    const count = Math.floor(debt);
    this.trailDebt.set(cab.net, debt - count);
    const cos = Math.cos(cab.heading);
    const sin = Math.sin(cab.heading);
    for (let i = 0; i < count; i++) {
      const exhaust = turbo && (baseRate === 0 || i % 2 === 0);
      const back = 2.4 + Math.random() * 0.3;
      const side = (Math.random() - 0.5) * (exhaust ? 0.4 : 1.6);
      const x = cab.x - cos * back - sin * side;
      const y = cab.y - sin * back + cos * side;
      const palette = exhaust ? EXHAUST_COLORS : trail ? [trail] : TRAIL_COLORS[cab.tier];
      const color = palette[i % palette.length]!;
      const push = exhaust ? 6 : 0.6;
      this.particles.emit(
        x,
        cab.z + (exhaust ? 0.5 : 0.7 + Math.random() * 0.5),
        -y,
        -cos * push + (Math.random() - 0.5),
        exhaust ? 0.4 : 0.6 + Math.random() * 0.4,
        sin * push + (Math.random() - 0.5),
        color,
        exhaust ? 0.35 : cab.tier === "royal" ? 1.1 : 0.7,
      );
    }
  }

  private cabBatch(car: CarId, driver: DriverId, tier: CabTier, look: CabLook): InstanceLayer {
    const key = `${car}:${driver}:${tier}:${bodyLookKey(look)}`;
    let batch = this.cabBatches.get(key);
    if (batch) return batch;
    let geometry = this.cabGeometries.get(key);
    if (!geometry) {
      const rig = buildCar(car, driver, tier, look);
      geometry = bakeGeometry(rig.root);
      this.cabAxles.set(car, rig.axles);
      rig.dispose();
      this.cabGeometries.set(key, geometry);
    }
    batch = new InstanceLayer(this.root, geometry, bakedMaterial, { castShadow: true });
    batch.begin();
    this.cabBatches.set(key, batch);
    return batch;
  }

  private drawTraffic(traffic: ReadonlyMap<number, Pose>): void {
    for (const id of this.trafficHeights.keys()) {
      if (!traffic.has(id)) this.trafficHeights.delete(id);
    }
    for (const [id, pose] of traffic) {
      const previous = this.trafficHeights.get(id) ?? Infinity;
      const z = this.world.groundHeight(pose.x, pose.y, previous);
      this.trafficHeights.set(id, z);
      const look = trafficLook(id);
      this.traffic.get(look.variant)!.push(pose.x, z, -pose.y, pose.heading, 1, look.color);
      this.shadows.push(pose.x, pose.y, z, pose.heading, this.trafficFootprints.get(look.variant)!);
    }
  }

  private drawCustomers(frame: WorldViewFrame): void {
    const cab = frame.own;
    for (const customer of frame.customers) {
      if (frame.hiddenCustomers.has(customer.id)) continue;
      const z = this.world.groundHeight(customer.x, customer.y);
      const tint = CUSTOMER_HEX[customer.color];
      const bob = Math.sin(frame.time * 3 + customer.x) * 0.25;
      const yaw = cab ? Math.atan2(cab.y - customer.y, cab.x - customer.x) : customer.id;
      this.figures.push({
        variant: customer.id,
        x: customer.x,
        y: customer.y,
        z,
        yaw,
        tint,
        ...figurePose("hail", frame.time, customer.id),
      });
      this.shadows.push(customer.x, customer.y, z, 0, PERSON_FOOTPRINT);
      this.customerRings.push(customer.x, z + 0.18, -customer.y, 0, 1, tint);
      this.customerMarkers.push(customer.x, z + 3 + bob, -customer.y, frame.time * 2, 1, tint);
    }
    for (const jumper of frame.jumpers) {
      const pose = figurePose(jumper.mood, frame.time, jumper.id);
      const ground = this.world.groundHeight(jumper.x, jumper.y);
      this.shadows.push(jumper.x, jumper.y, ground + jumper.lift, 0, PERSON_FOOTPRINT);
      this.figures.push({
        variant: jumper.id,
        x: jumper.x,
        y: jumper.y,
        z: ground,
        yaw: jumper.yaw,
        tint: jumper.tint,
        ...pose,
        lift: pose.lift + jumper.lift,
      });
    }
  }

  private drawCrowd(frame: WorldViewFrame): void {
    const cab = frame.own;
    if (!cab) return;
    this.reactions.prune(frame.time);
    const cheering = this.cheerUntil > frame.time;
    for (const spot of this.crowd.near(cab.x, cab.y, CROWD_RADIUS, CROWD_LIMIT)) {
      const tint = SHIRTS[spot.look % SHIRTS.length]!;
      const distance = Math.hypot(spot.x - cab.x, spot.y - cab.y);
      if (crowdLod(distance) === "far") {
        this.figures.pushStill({ ...spot, tint });
        continue;
      }
      const reaction = this.reactions.react(spot.id, spot.x, spot.y, cab, frame.time, cheering);
      this.shadows.push(spot.x + reaction.dx, spot.y + reaction.dy, spot.z, 0, PERSON_FOOTPRINT);
      const facing = facesCab(reaction.mood);
      this.figures.push({
        variant: spot.variant,
        x: spot.x + reaction.dx,
        y: spot.y + reaction.dy,
        z: spot.z,
        yaw: facing ? Math.atan2(cab.y - spot.y, cab.x - spot.x) : spot.yaw,
        tint,
        ...figurePose(reaction.mood, frame.time, spot.phase, reaction.age),
      });
    }
  }

  private drawParcels(frame: WorldViewFrame): void {
    for (const parcel of frame.parcels) {
      const z = this.world.groundHeight(parcel.x, parcel.y);
      const bob = Math.sin(frame.time * 2.5 + parcel.id) * 0.25;
      this.parcels.push(parcel.x, z + PARCEL_HEIGHT + bob, -parcel.y, frame.time * 1.6 + parcel.id);
    }
  }

  private drawSlicks(slicks: readonly SlickView[]): void {
    for (const slick of slicks) {
      const z = this.world.groundHeight(slick.x, slick.y);
      const radius = ITEMS.oilSlick.radius * Math.min(1, slick.remaining / SLICK_FADE + 0.15);
      this.slicks.push(slick.x, z + 0.16, -slick.y, slick.id, [radius, 1, radius]);
    }
  }

  private drawPigeons(frame: WorldViewFrame): void {
    const blend = 1 - Math.exp(-PIGEON_SMOOTHING * frame.dt);
    const seen = new Set<number>();
    for (const pigeon of frame.pigeons) {
      seen.add(pigeon.id);
      const current = this.pigeonPositions.get(pigeon.id) ?? [pigeon.x, pigeon.y];
      const dx = pigeon.x - current[0];
      const dy = pigeon.y - current[1];
      current[0] += dx * blend;
      current[1] += dy * blend;
      this.pigeonPositions.set(pigeon.id, current);
      const heading = Math.atan2(dy, dx);
      const base = this.world.groundHeight(current[0], current[1]) + PIGEON_HEIGHT;
      for (let i = 0; i < FLOCK; i++) {
        const angle = (i / FLOCK) * Math.PI * 2 + frame.time * 2;
        const spread = 0.6 + (i % 3) * 0.5;
        const flap = 0.4 + Math.abs(Math.sin(frame.time * 18 + i * 1.7));
        this.birds.push(
          current[0] + Math.cos(angle) * spread,
          base + Math.sin(frame.time * 4 + i) * 0.4,
          -(current[1] + Math.sin(angle) * spread),
          heading,
          [1.4, flap * 1.4, 1.4],
        );
      }
    }
    for (const id of this.pigeonPositions.keys()) {
      if (!seen.has(id)) this.pigeonPositions.delete(id);
    }
  }

  private layer(
    geometry: BufferGeometry,
    material: Material,
    options: ConstructorParameters<typeof InstanceLayer>[3],
  ): InstanceLayer {
    this.owned.push(geometry);
    const layer = new InstanceLayer(this.root, geometry, material, options);
    this.layers.push(layer);
    return layer;
  }

  private own<T extends Material>(material: T): T {
    this.owned.push(material);
    return material;
  }
}
