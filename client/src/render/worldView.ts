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
  type Vector3,
} from "three";
import {
  AIR_STUNT,
  ITEM_COLORS,
  forwardSpeedOf,
  stuntRotation,
  type AirStuntKind,
  type Area,
  type BusPortalView,
  type CabTier,
  type CarId,
  type CityEvent,
  type CollisionWorld,
  type CustomerView,
  type EffectKind,
  type FugitiveView,
  type HotPotatoCarrierView,
  type ParcelView,
  type Road,
  type SirenPickupView,
  type TrapView,
  type Vec2,
} from "@taxiworld/shared";
import { bodyLookKey, paintOnlyLook, type CabLook } from "../game/cabLook.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { fullBuilds, staleBuilds } from "./cabBuilds.ts";
import type { Pose } from "../net/interpolation.ts";
import { ContactShadows, footprintOf, type Footprint } from "./contactShadows.ts";
import {
  CROWD_RADIUS,
  CrowdSpots,
  FIGURE_HEIGHT,
  FIGURE_SCALE,
  LANE_CLEARANCE,
  MEMBER_GAP,
  NEAR_DISTANCE,
  PASSENGER_HEIGHT,
  PEOPLE_LIMIT,
  STREET_SHARE,
  crowdLod,
  leashed,
  type CrowdSpot,
} from "./crowd.ts";
import type { CrowdQuality } from "./quality.ts";
import {
  Reactions,
  carsNear,
  customerCue,
  escapeCars,
  facesCab,
  LEAP_SECONDS,
  PERSON_WALL_RADIUS,
  idleReaction,
  separate,
  trackMover,
  type Mood,
  type Mover,
  PUSH_RADIUS,
  type Point,
  type Reaction,
  type Spaced,
} from "./crowdMood.ts";
import {
  benchClap,
  chatClip,
  CLIP_STRIDE,
  ClipFades,
  figureMotion,
  gaitClip,
  idleClip,
  idleMotion,
  parkMotion,
  strollMotion,
  Turns,
  type Motion,
} from "./crowdMotion.ts";
import { Figures, type Figure, type FigureDetail } from "./figures.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import type { MoodVisual } from "./moods.ts";
import { withVertexAo } from "./vertexAo.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { BusAdLayer } from "./busAds.ts";
import { JuggernautMorph, type MorphPose, type ScaleMode } from "./juggernautMorph.ts";
import { TrafficBrakes } from "./trafficBrake.ts";
import { buildCar, glassMaterial, setCabMoodGlow, takeGlass } from "./models/car.ts";
import { isModelLoaded, loadModelFile } from "./models/library.ts";
import { applySharedStaticShadowMaterial } from "./staticShadow.ts";
import { glowGeometry } from "./models/effects.ts";
import {
  IMMUNE_SHIELD_COUNT,
  immuneOrbitRingGeometry,
  immuneOrbitRingMaterial,
  immuneOrbitRingScale,
  immuneShieldGeometry,
  immuneShieldMaterials,
  immuneShieldOrbit,
  writeImmuneShieldMatrix,
} from "./models/immuneShield.ts";
import {
  bakeCabParts,
  bakedMaterial,
  REFLECTION,
  reflectSky,
  withBakedAo,
} from "./models/parts.ts";
import type { CrowdFace } from "./models/library.ts";
import { PASSENGER_FACE, PASSENGER_HEX, customerRingGeometry } from "./models/people.ts";
import { customerMarkerGeometry, customerMarkerMaterial, facingYaw } from "./models/peoplePin.ts";
import { createTintMaterial } from "./models/tint.ts";
import { ShutZones } from "./eventLayout.ts";
import {
  TRAFFIC_VARIANTS,
  trafficGeometry,
  trafficAxles,
  trafficLamps,
  trafficLook,
  trafficFile,
  trafficWheelGeometry,
  trafficWheelSet,
  type TrafficFile,
  type TrafficVariant,
  type WheelSet,
} from "./models/traffic.ts";
import type { DrawnGround } from "./roadSink.ts";
import { TrafficPoses, type TrafficPose } from "./trafficPoses.ts";
import { NearestCars, TrafficWheels } from "./trafficWheels.ts";
import { kerbGroup, kerbside } from "./kerbside.ts";
import { Particles } from "./particles.ts";
import { SeatedPassengers, riderIds, type Seating } from "./passengers.ts";
import { DetailLevels, projectedHeight, SEATED_HEIGHT } from "./persona/detail.ts";
import type { PersonaKit } from "./persona/kit.ts";
import { RivalDrivers } from "./persona/rivals.ts";
import {
  EMBLEM_KINDS,
  cachedEmblemTexture,
  emblemFor,
  emblemGeometry,
  type EmblemKind,
} from "./passengerEmblems.ts";
import {
  DEFAULT_AXLES,
  TiltFollower,
  applyTilt,
  wheelGround,
  type Axles,
  type HeightAt,
} from "./groundTilt.ts";
import { BodyDynamics } from "./suspension.ts";
import type { PropGrid } from "./propHits.ts";
import { cachedParcelTexture, cachedRadialTexture } from "./textures.ts";
import { clearance, type Placed, type Shove } from "./trafficClearance.ts";
import { Walkers, type Placement } from "./walkers.ts";
import type { LeashOwner } from "./fauna/fauna.ts";
import { ParkCrowd, Strays, type ParkActivity } from "./parkCrowd.ts";
import type { ScatterItem } from "./scatter.ts";
import { PowerVfx } from "./vfx/powerVfx.ts";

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
  persona: string;
  look: CabLook;
  passengers?: Seating;
  braking?: boolean;
  reversing?: boolean;
  vip?: boolean;
  immune?: boolean;
  stunt?: AirStuntKind;
  frame?: Matrix4;
  morph?: MorphPose;
}

export interface Jumper {
  id: number;
  x: number;
  y: number;
  lift: number;
  yaw: number;
  mood: Extract<Mood, "leap" | "cheer">;
  progress: number;
  tint: string;
}

export interface Lens {
  fov: number;
  height: number;
}

export interface WorldViewFrame {
  eye?: Vector3;
  lens?: Lens;
  time: number;
  dt: number;
  own: CabPose | undefined;
  remotes: readonly CabPose[];
  traffic: ReadonlyMap<number, TrafficPose>;
  customers: readonly CustomerView[];
  carrying: boolean;
  canBoardEvent?: boolean;
  hiddenCustomers: ReadonlySet<number>;
  jumpers: readonly Jumper[];
  parcels: readonly ParcelView[];
  traps?: readonly TrapView[];
  sirens?: readonly SirenPickupView[];
  fugitives?: readonly FugitiveView[];
  hotPotatoes?: readonly HotPotatoCarrierView[];
  busPortals?: readonly BusPortalView[];
  tourHubs?: readonly Vec2[];
  isTourBus?: boolean;
}

const SPIN_RATE = 14;
const SAME_LEVEL = 1.2;
const PARCEL_HEIGHT = 1.4;
const CAB_FOOTPRINT: Footprint = { length: 4.4, width: 2.1 };
const DOUBLE_DECKER_FOOTPRINT: Footprint = { length: 9.3, width: 2.4 };
const PERSON_FOOTPRINT: Footprint = { length: 0.8 * FIGURE_SCALE, width: 0.8 * FIGURE_SCALE };
const CROWD_CONTACT_RANGE = 40;
const HEAD_RISE = FIGURE_HEIGHT - PASSENGER_HEIGHT;
const MARKER_HEIGHT = 2.7 + HEAD_RISE;
const TYPE_MARKER_HEIGHT = 3.1 + HEAD_RISE;
const CHEER_SECONDS = 2.2;
const PUSH_TOLERANCE = 0.05;
const UNMOVED = idleReaction();

interface CrowdScene {
  cab: Mover;
  time: number;
  cheering: boolean;
  cheerAll: boolean;
}

interface Habit {
  runner: boolean;
  cheer: "stand" | "seated" | "never";
}

const WALKING: Habit = { runner: true, cheer: "stand" };
const STANDING: Habit = { runner: false, cheer: "stand" };
const RESTING: Habit = { runner: false, cheer: "never" };
const PARK_HABITS: Record<ParkActivity, Habit> = {
  bench: { runner: false, cheer: "seated" },
  lawn: RESTING,
  exercise: RESTING,
  dance: RESTING,
  chat: STANDING,
  play: STANDING,
  stroll: WALKING,
  jog: WALKING,
};

interface Standing extends Spaced {
  id: number;
  variant: number;
  look: number;
  yaw: number;
  raised: number;
  detail: FigureDetail;
  mood: Mood;
  motion: Motion;
}
const BODY_PIVOT = 0.55;
const AIR_GAP = 0.3;
const WHEELED_CARS = 24;
const CORNERS_PER_CAR = 4;

interface CabBatch {
  layers: InstanceLayer[];
  resources: { dispose(): void }[];
}

interface LookKeys {
  full: string;
  paint: string;
  paintLook: CabLook;
}

const lookKeys = new WeakMap<CabLook, LookKeys>();

function keysOf(look: CabLook): LookKeys {
  let keys = lookKeys.get(look);
  if (!keys) {
    const paintLook = paintOnlyLook(look);
    keys = { full: bodyLookKey(look), paint: bodyLookKey(paintLook), paintLook };
    lookKeys.set(look, keys);
  }
  return keys;
}

const whenIdle: (task: () => void) => void =
  typeof requestIdleCallback === "function"
    ? (task) => requestIdleCallback(task)
    : (task) => setTimeout(task, 1);

export function crowdFocusPoint(
  cab: { x: number; y: number; heading: number },
  eye: { x: number; z: number } | undefined,
  lead: number,
  out = { x: 0, y: 0 },
): { x: number; y: number } {
  if (lead <= 0) {
    out.x = cab.x;
    out.y = cab.y;
    return out;
  }
  const dx = eye ? cab.x - eye.x : 0;
  const dy = eye ? cab.y + eye.z : 0;
  const length = Math.hypot(dx, dy);
  const ux = length > 1e-3 ? dx / length : Math.cos(cab.heading);
  const uy = length > 1e-3 ? dy / length : Math.sin(cab.heading);
  out.x = cab.x + ux * lead;
  out.y = cab.y + uy * lead;
  return out;
}

interface TrafficTrack {
  motion: Mover;
  shove: Shove;
  threat: Mover;
}

export class WorldView {
  readonly root = new Group();
  readonly particles = new Particles();
  private readonly cabBatches = new Map<string, CabBatch>();
  private readonly batchSeen = new Map<string, number>();
  private readonly idleBakes = new Set<string>();
  private fullBuildKeys: ReadonlySet<string> = new Set();
  private now = 0;
  private disposed = false;
  private readonly cabGlass = new Map<string, InstanceLayer>();
  private readonly glassShapes = new Map<CarId, BufferGeometry>();
  private readonly layers: InstanceLayer[] = [];
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
  private readonly traffic: Map<TrafficVariant, InstanceLayer>;
  private readonly trafficFootprints = new Map<TrafficVariant, Footprint>();
  private readonly trafficAxles = new Map<TrafficVariant, Axles>();
  private readonly trafficLamps = new Map<TrafficVariant, readonly CarLamp[]>();
  private readonly cabLamps = new Map<CarId, readonly CarLamp[]>();
  private readonly halos: LampHalos;
  private readonly trafficPoses: TrafficPoses;
  private readonly trafficMatrix = new Matrix4();
  private readonly trafficShove = new Matrix4();
  private readonly shadows: ContactShadows;
  private readonly crowdLimit: number;
  private readonly crowdNearDistance: number;
  private readonly crowdCastShadow: boolean;
  private readonly crowdRadius: number;
  private readonly crowdFocusLead: number;
  private readonly crowdFocus = { x: 0, y: 0 };
  private readonly figures: Figures;
  private readonly passengers: SeatedPassengers;
  private readonly drivers: RivalDrivers;
  private readonly driverLevels = new DetailLevels<number>();
  private readonly driverMatrix = new Matrix4();
  readonly crowd: CrowdSpots;
  private readonly walkers: Walkers;
  readonly leashOwners: LeashOwner[] = [];
  private readonly ownerPool: LeashOwner[] = [];
  private readonly ownerSlots: number[] = [];
  private readonly parks: ParkCrowd;
  private readonly fades = new ClipFades();
  private readonly customerFades = new ClipFades();
  private readonly turns = new Turns();
  private readonly strays = new Strays();
  private readonly customerTurns = new Turns();
  private readonly reactions = new Reactions(
    (x, y) => this.isFree(x, y),
    (x, y, radius) => !this.world.isBlocked(x, y, radius),
  );
  private readonly customerReactions = new Reactions((x, y) => this.isFree(x, y));
  private readonly reaction: Reaction = idleReaction();
  private readonly motion = idleMotion();
  private readonly placement: Placement = { x: 0, y: 0, yaw: 0 };
  private readonly figure: Figure = {
    variant: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    look: 0,
  };
  private readonly threats: Mover[] = [];
  private readonly nearCars: Mover[] = [];
  private readonly escaped: Point = { x: 0, y: 0 };
  private readonly standing: Standing[] = [];
  private standingCount = 0;
  private readonly trafficTracks = new Map<number, TrafficTrack>();
  private readonly trafficBrakes = new TrafficBrakes();
  private readonly trafficWheelSets = new Map<TrafficVariant, WheelSet>();
  private readonly wheels: Record<TrafficFile, InstanceLayer>;
  private readonly wheelTurns = new TrafficWheels();
  private readonly juggernautWheels = new TrafficWheels();
  private readonly nearTraffic = new NearestCars(WHEELED_CARS);
  private readonly wheelMatrix = new Matrix4();
  private readonly cabPlacement: Placed = { x: 0, y: 0, heading: 0 };
  private readonly cabFootprint: Footprint = { length: 0, width: 0 };
  private readonly shadowFootprint: Footprint = { length: 0, width: 0 };
  private cheerUntil = 0;
  private cheerHold = false;
  onCheer: ((id: number, x: number, y: number, z: number, distance: number) => void) | undefined;
  onCabBatch?: (label: string, ms: number) => void;
  private readonly customerRings: InstanceLayer;
  private readonly customerMarkers: InstanceLayer;
  private readonly emblems = new Map<EmblemKind, InstanceLayer>();
  private readonly parcels: InstanceLayer;
  private readonly parcelRings: InstanceLayer;
  private readonly busAds: BusAdLayer;
  private readonly busAdMatrix = new Matrix4();
  private readonly immuneRings: InstanceLayer;
  private readonly immuneShields: InstanceLayer;
  private readonly immuneShieldMatrix = new Matrix4();
  private readonly glows: InstanceLayer;
  private readonly powers: PowerVfx;
  private readonly kerbPoints = new Map<number, Vec2>();
  private readonly kerbGroups = new Map<number, Vec2[]>();
  private readonly bodies = new Map<number, BodyDynamics>();
  private readonly tilts = new Map<number, TiltFollower>();
  private readonly stunts = new Map<number, { kind: AirStuntKind; progress: number }>();
  private readonly busTilts = new Map<number, TiltFollower>();
  private readonly activeBuses = new Set<number>();
  private readonly morphs = new Map<number, JuggernautMorph>();
  private sampleAbove = 0;
  private readonly groundBelow: HeightAt = (x, y) => this.ground.height(x, y, this.sampleAbove);
  private readonly pendingCars = new Set<CarId>();
  private readonly standInCars = new Set<CarId>();
  private readonly cabAxles = new Map<CarId, Axles>();
  private readonly cabSeats = new Map<CarId, Matrix4[]>();
  private readonly driverSeats = new Map<CarId, Matrix4>();
  private readonly cabMatrix = new Matrix4();
  private readonly step = new Matrix4();

  constructor(
    private readonly world: CollisionWorld,
    private readonly ground: DrawnGround,
    private readonly roads: readonly Road[],
    private readonly leashRate: number,
    private readonly fullBuildLimit: number,
    private readonly wheelRange: number,
    vehicleAtlas: Texture,
    packVehicleAtlas: Texture,
    kit: PersonaKit,
    events: readonly CityEvent[],
    private readonly streetProps: Pick<PropGrid, "blocks">,
    areas: readonly Area[],
    streetItems: readonly ScatterItem[],
    private readonly propBroken: (index: number) => boolean = () => false,
    crowdQuality: CrowdQuality = {
      limit: PEOPLE_LIMIT,
      nearDistance: NEAR_DISTANCE,
      castShadow: true,
    },
    private readonly reducedMotion = false,
  ) {
    this.crowdLimit = crowdQuality.limit;
    this.crowdNearDistance = crowdQuality.nearDistance;
    this.crowdCastShadow = crowdQuality.castShadow;
    this.crowdRadius = crowdQuality.radius ?? CROWD_RADIUS;
    this.crowdFocusLead = crowdQuality.focusLead ?? 0;
    this.root.add(this.particles.points);
    this.shadows = new ContactShadows(this.root, ground);
    this.halos = new LampHalos(this.root, ground);
    const materials: Record<TrafficFile, MeshStandardMaterial> = {
      traffic: this.own(createTintMaterial(vehicleAtlas)),
      traffic_pack: this.own(createTintMaterial(packVehicleAtlas)),
    };
    this.traffic = new Map(
      TRAFFIC_VARIANTS.map((variant) => {
        const geometry = trafficGeometry(variant);
        const footprint = footprintOf(geometry);
        this.trafficFootprints.set(variant, footprint);
        this.trafficAxles.set(variant, trafficAxles(footprint));
        this.trafficLamps.set(variant, trafficLamps(variant));
        this.trafficWheelSets.set(variant, trafficWheelSet(variant));
        return [
          variant,
          this.layer(geometry, materials[trafficFile(variant)], {
            castShadow: crowdQuality.castShadow,
            colored: true,
            braking: true,
            name: `traffic:${variant}`,
          }),
        ];
      }),
    );
    const wheelLayer = (file: TrafficFile) =>
      this.layer(trafficWheelGeometry(file), materials[file], {
        initialCapacity: WHEELED_CARS * CORNERS_PER_CAR,
        name: "trafficWheels",
      });
    this.wheels = { traffic: wheelLayer("traffic"), traffic_pack: wheelLayer("traffic_pack") };
    this.trafficPoses = new TrafficPoses((x, y, fromZ) => ground.height(x, y, fromZ));
    this.figures = new Figures(this.root, crowdQuality.castShadow);
    this.passengers = new SeatedPassengers(this.root);
    this.drivers = new RivalDrivers(this.root, kit);
    const shut = new ShutZones(events);
    const isFree = (x: number, y: number) =>
      !world.isBlocked(x, y, LANE_CLEARANCE) &&
      !world.isInWater(x, y) &&
      !world.insideBuilding(x, y) &&
      !shut.contains(x, y);
    const isObstructed = (x: number, y: number) => this.obstructed(x, y, LANE_CLEARANCE);
    this.crowd = new CrowdSpots(roads, {
      isFree,
      isObstructed,
      onAsphalt: (x, y) => ground.sink.onAsphalt(x, y),
      heightAt: (x, y) => ground.height(x, y),
    });
    this.walkers = new Walkers(
      this.crowd,
      this.crowdRadius,
      Math.round(crowdQuality.limit * STREET_SHARE),
      this.leashRate,
    );
    this.parks = new ParkCrowd(areas, streetItems, {
      isFree,
      isObstructed,
      onRoad: (x, y) => this.crowd.onRoad(x, y),
    });
    this.customerRings = this.layer(
      customerRingGeometry(),
      this.own(new MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false })),
      { colored: true, name: "customerRings" },
    );
    this.customerMarkers = this.layer(
      customerMarkerGeometry(),
      this.own(customerMarkerMaterial()),
      {
        colored: true,
        name: "customerMarkers",
      },
    );
    const parcelMap = cachedParcelTexture();
    this.parcels = this.layer(
      new BoxGeometry(1.1, 1.1, 1.1),
      this.own(
        new MeshBasicMaterial({
          map: parcelMap,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      ),
      { colored: true, name: "parcels" },
    );
    this.parcelRings = this.layer(
      customerRingGeometry(),
      this.own(new MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false })),
      { colored: true, name: "parcelRings" },
    );
    for (const kind of EMBLEM_KINDS) {
      const emblemMap = cachedEmblemTexture(kind);
      const material = this.own(
        new MeshBasicMaterial({
          map: emblemMap,
          transparent: true,
          alphaTest: 0.5,
          side: DoubleSide,
        }),
      );
      this.emblems.set(kind, this.layer(emblemGeometry(), material, { name: `emblem:${kind}` }));
    }
    this.busAds = new BusAdLayer(this.root, { lowQuality: this.fullBuildLimit <= 4 });
    this.immuneRings = this.layer(immuneOrbitRingGeometry(), this.own(immuneOrbitRingMaterial()), {
      name: "immuneRings",
    });
    const [shieldBody, shieldTrim] = immuneShieldMaterials();
    this.immuneShields = this.layer(
      immuneShieldGeometry(),
      [this.own(shieldBody), this.own(shieldTrim)],
      { initialCapacity: IMMUNE_SHIELD_COUNT * 4, name: "immuneShields" },
    );
    const glowMap = cachedRadialTexture("rgba(190,140,255,0.95)", "rgba(120,60,255,0)");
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
    this.powers = new PowerVfx(
      this.root,
      (x, y) => ground.height(x, y),
      this.particles,
      this.reducedMotion,
    );
  }

  get carThreats(): readonly Mover[] {
    return this.threats;
  }

  update(frame: WorldViewFrame): void {
    this.now = frame.time;
    this.evictStaleBuilds();
    this.fullBuildKeys = this.chooseFullBuilds(frame);
    for (const layer of this.layers) layer.begin();
    for (const batch of this.cabBatches.values()) for (const layer of batch.layers) layer.begin();
    for (const glass of this.cabGlass.values()) glass.begin();
    this.figures.begin();
    this.passengers.begin();
    this.drivers.begin();
    this.shadows.begin(frame.eye);
    this.halos.begin(frame.eye);
    this.busAds.begin();
    this.powers.begin();

    this.activeBuses.clear();
    for (const cab of frame.remotes) this.drawCab(cab, frame, false);
    this.pruneBodies(frame.remotes);
    if (frame.own) this.drawCab(frame.own, frame, true);
    this.juggernautWheels.keep(this.activeBuses);
    for (const net of this.busTilts.keys()) {
      if (!this.activeBuses.has(net)) this.busTilts.delete(net);
    }
    if (frame.own) {
      crowdFocusPoint(frame.own, frame.eye, this.crowdFocusLead, this.crowdFocus);
    }
    this.drawTraffic(frame);
    this.collectCars(frame);
    this.drawCustomers(frame);
    this.drawCrowd(frame);
    this.drawParcels(frame);
    this.drawTraps(frame);
    this.drawSirens(frame);
    this.drawBusPortals(frame);
    this.drawTourHubs(frame);

    for (const layer of this.layers) layer.end();
    for (const batch of this.cabBatches.values()) for (const layer of batch.layers) layer.end();
    for (const glass of this.cabGlass.values()) glass.end();
    this.figures.end();
    this.passengers.end();
    this.drivers.end();
    this.shadows.end();
    this.halos.end();
    this.busAds.end();
    this.powers.end();
  }

  cheer(time: number): void {
    this.cheerUntil = time + CHEER_SECONDS;
  }

  holdCheer(on: boolean): void {
    this.cheerHold = on;
  }

  spinAngle(effects: readonly EffectKind[], time: number): number {
    return effects.includes("spin") ? time * SPIN_RATE : 0;
  }

  juggernautTagLift(net: number): number {
    return this.morphs.get(net)?.tagLift ?? 0;
  }

  dispose(): void {
    for (const layer of this.layers) layer.dispose();
    this.pendingCars.clear();
    this.standInCars.clear();
    this.morphs.clear();
    this.stunts.clear();
    this.busTilts.clear();
    this.disposed = true;
    for (const batch of this.cabBatches.values()) disposeBatch(batch);
    this.cabBatches.clear();
    for (const glass of this.cabGlass.values()) glass.dispose();
    for (const geometry of this.glassShapes.values()) geometry.dispose();
    for (const resource of this.owned) resource.dispose();
    this.figures.dispose();
    this.passengers.dispose();
    this.drivers.dispose();
    this.shadows.dispose();
    this.halos.dispose();
    this.busAds.dispose();
    this.powers.dispose();
    this.particles.dispose();
    this.root.clear();
  }

  get drawnPeople(): number {
    return this.figures.drawn;
  }

  get drawnCustomerCues(): { rings: number; markers: number } {
    return { rings: this.customerRings.drawn, markers: this.customerMarkers.drawn };
  }

  get drawnEmblems(): Partial<Record<EmblemKind, number>> {
    return Object.fromEntries(
      [...this.emblems]
        .filter(([, layer]) => layer.drawn > 0)
        .map(([kind, layer]) => [kind, layer.drawn]),
    );
  }

  get drawnCabs(): number {
    let total = 0;
    for (const batch of this.cabBatches.values()) total += batch.layers[0]?.drawn ?? 0;
    return total;
  }

  private drawCab(cab: CabPose, frame: WorldViewFrame, own: boolean): void {
    const yaw = cab.heading + this.spinAngle(cab.effects, frame.time);
    const juggernaut = cab.effects.includes("juggernaut") || cab.effects.includes("tourBus");
    const scaleMode: ScaleMode = cab.effects.includes("kaiju")
      ? "kaiju"
      : cab.effects.includes("rc")
        ? "rc"
        : "normal";
    const morph = cab.morph ?? this.morphFor(cab.net, juggernaut, frame.dt, scaleMode);
    const baseFootprint = morph.busVisible ? this.busFootprint() : CAB_FOOTPRINT;
    this.shadowFootprint.length = baseFootprint.length * morph.scaleXZ;
    this.shadowFootprint.width = baseFootprint.width * morph.scaleXZ;
    this.shadows.push(
      cab.x,
      cab.y,
      cab.z - this.ground.drop(cab.x, cab.y, cab.z),
      yaw,
      this.shadowFootprint,
    );
    const reversing = cab.reversing ?? forwardSpeedOf(cab) < -0.5;
    if (own) {
      if (morph.cabVisible && cab.frame) {
        this.halos.push(cab.frame, this.lampsOf(cab.car), cab.braking, reversing);
      }
    } else if (morph.cabVisible) {
      const batch = this.remoteBatch(cab);
      const body = this.leaning(cab, yaw, morph.scaleXZ, morph.scaleY, frame.dt, frame.time);
      for (const layer of batch.layers) layer.pushMatrix(body);
      this.glassLayer(cab.car, cab.look.windowTint)?.pushMatrix(body);
      const seats = this.cabSeats.get(cab.car) ?? [];
      cab.passengers?.forEach((passenger, index) => {
        const seat = seats[index];
        if (passenger && seat) this.passengers.push(body, seat, passenger);
      });
      this.drawDriver(cab, body, frame);
      this.halos.push(body, this.lampsOf(cab.car), cab.braking, reversing);
    }
    if (morph.busVisible) {
      this.activeBuses.add(cab.net);
      const busMatrix = this.busTransform(cab, yaw, morph, frame.dt, frame.time);
      const wheels = this.trafficWheelSets.get("bus")!;
      const wheeled = wheels.spots.length > 0;
      this.traffic.get("bus")!.pushMatrix(busMatrix, "#ffffff", Boolean(cab.braking), wheeled);
      this.busAds.push(busMatrix, cab.net);
      if (wheeled) {
        this.drawWheels(
          cab.net,
          cab.x,
          cab.y,
          yaw,
          wheels,
          busMatrix,
          frame.dt,
          this.wheels.traffic,
          this.juggernautWheels,
        );
      }
      this.halos.push(busMatrix, this.trafficLamps.get("bus")!, cab.braking, reversing);
    }
    if (!own && morph.swapped) {
      this.particles.burst(
        cab.x,
        cab.z + 1.4,
        -cab.y,
        18,
        ["#ffffff", "#ffc21a", "#ef4444"],
        6,
        0.7,
      );
    }
    if (cab.immune) {
      const orbit = immuneShieldOrbit(baseFootprint, morph);
      this.immuneRings.push(
        cab.x,
        cab.z + orbit.height,
        -cab.y,
        0,
        immuneOrbitRingScale(orbit, frame.time, cab.net, this.reducedMotion),
      );
      for (let i = 0; i < IMMUNE_SHIELD_COUNT; i++) {
        this.immuneShields.pushMatrix(
          writeImmuneShieldMatrix(
            this.immuneShieldMatrix,
            cab.x,
            cab.y,
            cab.z,
            cab.net,
            i,
            orbit,
            frame.time,
            this.reducedMotion,
          ),
        );
      }
    }
    this.powers.drawCab(cab, yaw, morph, frame.time, frame.dt);
    if (cab.effects.includes("policeSiren")) {
      const strobe = Math.floor(frame.time * 10) % 2 === 0 ? "#ef4444" : "#2563eb";
      const pulse = 1 + Math.sin(frame.time * 8 + cab.net) * 0.1;
      this.parcelRings.push(cab.x, cab.z + 2.35, -cab.y, 0, 0.35 * pulse, strobe);
      this.parcelRings.push(
        cab.x,
        this.ground.height(cab.x, cab.y) + 0.16,
        -cab.y,
        0,
        1.25 * pulse,
        strobe,
      );
    }
    if (frame.fugitives?.some((fugitive) => fugitive.net === cab.net)) {
      const wantedColor = Math.floor(frame.time * 8) % 2 === 0 ? "#ef4444" : "#ffd60a";
      const pulse = 1 + Math.sin(frame.time * 10 + cab.net) * 0.14;
      this.parcelRings.push(
        cab.x,
        this.ground.height(cab.x, cab.y) + 0.22,
        -cab.y,
        0,
        1.35 * pulse,
        wantedColor,
      );
      this.parcelRings.push(cab.x, cab.z + 2.5, -cab.y, 0, 0.42 * pulse, wantedColor);
    }
    const hotMatches = frame.hotPotatoes?.filter((hp) => hp.net === cab.net) ?? [];
    if (hotMatches.length > 0) {
      const maxPasses = Math.max(...hotMatches.map((hp) => hp.passes));
      const doubleLoad = hotMatches.length >= 2;
      const speed = 7 + maxPasses * 1.4 + (doubleLoad ? 3 : 0);
      const primary = doubleLoad || hotMatches[0]!.item === "minister" ? "#ff5722" : "#f59e0b";
      const flame = Math.floor(frame.time * speed) % 2 === 0 ? primary : "#ffd60a";
      const pulse = 1 + Math.sin(frame.time * speed) * 0.16;
      const groundZ = this.ground.height(cab.x, cab.y);
      this.parcelRings.push(
        cab.x,
        groundZ + 0.22,
        -cab.y,
        0,
        (doubleLoad ? 1.7 : 1.45) * pulse,
        primary,
      );
      this.parcelRings.push(
        cab.x,
        groundZ + 0.28,
        -cab.y,
        0,
        (doubleLoad ? 1.3 : 1.1) * pulse,
        flame,
      );
      this.parcelRings.push(
        cab.x,
        cab.z + 2.55 + morph.tagLift,
        -cab.y,
        0,
        (doubleLoad ? 0.65 : 0.48) * pulse,
        doubleLoad ? "#ffffff" : flame,
      );
    }
    if (cab.effects.includes("tourBus")) {
      const pulse = 1 + Math.sin(frame.time * 5 + cab.net) * 0.08;
      const groundZ = this.ground.height(cab.x, cab.y);
      this.parcelRings.push(cab.x, groundZ + 0.16, -cab.y, 0, 2.0 * pulse, "#ef4444");
    }
    if (cab.tier === "royal") {
      const pulse = 1 + Math.sin(frame.time * 5 + cab.net) * 0.12;
      this.glows.push(cab.x, cab.z + 0.08, -cab.y, 0, pulse);
    }
    if (!own && cab.vip) {
      this.drawEmblem("vip", frame, cab.x, cab.y, cab.z + 3.4 + morph.tagLift, 1.2);
    }
  }

  private morphFor(
    net: number,
    juggernaut: boolean,
    dt: number,
    scaleMode: ScaleMode = "normal",
  ): MorphPose {
    let morph = this.morphs.get(net);
    if (!morph) {
      morph = new JuggernautMorph(this.reducedMotion, juggernaut);
      this.morphs.set(net, morph);
    }
    return morph.update(juggernaut, dt, scaleMode);
  }

  private drawDriver(cab: CabPose, body: Matrix4, frame: WorldViewFrame): void {
    const seat = this.driverSeats.get(cab.car);
    const { eye, lens } = frame;
    if (!seat || !eye || !lens) return;
    const distance = Math.hypot(cab.x - eye.x, cab.z - eye.y, -cab.y - eye.z);
    const pixels = projectedHeight(distance, lens.fov, lens.height, SEATED_HEIGHT);
    if (this.driverLevels.level(cab.net, pixels) === "none") return;
    this.drivers.add(parsedPersona(cab.persona), this.driverMatrix.multiplyMatrices(body, seat));
  }

  private busFootprint(): Footprint {
    const trafficBus = this.trafficFootprints.get("bus");
    return trafficBus && trafficBus.length > 0 ? trafficBus : DOUBLE_DECKER_FOOTPRINT;
  }

  private busTransform(
    cab: CabPose,
    yaw: number,
    morph: MorphPose,
    dt: number,
    _time: number,
  ): Matrix4 {
    let tilt = this.busTilts.get(cab.net);
    if (!tilt) {
      tilt = new TiltFollower();
      this.busTilts.set(cab.net, tilt);
    }
    this.sampleAbove = cab.z;
    const airborne = cab.z - this.world.groundHeight(cab.x, cab.y, cab.z) > AIR_GAP;
    const ground = wheelGround(
      this.groundBelow,
      cab.x,
      cab.y,
      cab.z,
      yaw,
      this.trafficAxles.get("bus") ?? DEFAULT_AXLES,
      tilt.ground,
    );
    const { busAdMatrix: matrix, step } = this;
    matrix.makeTranslation(cab.x, cab.z, -cab.y);
    matrix.multiply(step.makeRotationY(yaw));
    applyTilt(matrix, tilt.step(ground, airborne, dt), step);
    return matrix.multiply(step.makeScale(morph.scaleXZ, morph.scaleY, morph.scaleXZ));
  }

  private leaning(
    cab: CabPose,
    yaw: number,
    scaleXZ: number,
    scaleY: number,
    dt: number,
    _time: number,
  ): Matrix4 {
    let body = this.bodies.get(cab.net);
    let tilt = this.tilts.get(cab.net);
    if (!body || !tilt) {
      body = new BodyDynamics();
      tilt = new TiltFollower();
      this.bodies.set(cab.net, body);
      this.tilts.set(cab.net, tilt);
    }
    this.sampleAbove = cab.z;
    const airborne = cab.z - this.world.groundHeight(cab.x, cab.y, cab.z) > AIR_GAP;
    const pose = body.update(
      {
        forward: forwardSpeedOf(cab),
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
    let activeStunt = this.stunts.get(cab.net);
    if (!airborne) {
      this.stunts.delete(cab.net);
      activeStunt = undefined;
    } else if (cab.stunt) {
      if (!activeStunt || activeStunt.kind !== cab.stunt) {
        activeStunt = { kind: cab.stunt, progress: 0 };
        this.stunts.set(cab.net, activeStunt);
      }
      activeStunt.progress += dt / AIR_STUNT.durationSeconds;
      if (activeStunt.progress >= 1) activeStunt.progress %= 1;
    } else if (activeStunt) {
      activeStunt.progress += dt / AIR_STUNT.durationSeconds;
      if (activeStunt.progress >= 1) {
        this.stunts.delete(cab.net);
        activeStunt = undefined;
      }
    }
    const stunt = stuntRotation(activeStunt?.kind, activeStunt?.progress ?? 0);
    const pivot = BODY_PIVOT * scaleY;
    const { cabMatrix: matrix, step } = this;
    matrix.makeTranslation(cab.x, cab.z, -cab.y);
    matrix.multiply(step.makeRotationY(yaw));
    applyTilt(matrix, tilt.step(ground, airborne, dt), step);
    matrix.multiply(step.makeTranslation(0, pivot + pose.heave, 0));
    if (stunt.yaw !== 0) matrix.multiply(step.makeRotationY(stunt.yaw));
    matrix.multiply(step.makeRotationX(pose.roll + stunt.roll));
    matrix.multiply(step.makeRotationZ(pose.pitch + stunt.pitch));
    matrix.multiply(
      step.makeScale(
        scaleXZ * (1 + pose.squash * 0.5),
        scaleY * (1 - pose.squash),
        scaleXZ * (1 + pose.squash * 0.5),
      ),
    );
    return matrix.multiply(step.makeTranslation(0, -BODY_PIVOT, 0));
  }

  private pruneBodies(remotes: readonly CabPose[]): void {
    if (this.bodies.size <= remotes.length && this.morphs.size <= remotes.length) return;
    const live = new Set(remotes.map((cab) => cab.net));
    for (const net of this.bodies.keys()) {
      if (live.has(net)) continue;
      this.bodies.delete(net);
      this.tilts.delete(net);
      this.stunts.delete(net);
      this.driverLevels.forget(net);
    }
    for (const net of this.morphs.keys()) {
      if (!live.has(net)) this.morphs.delete(net);
    }
  }

  prepareCab(car: CarId, look: CabLook): void {
    this.bakeWhenIdle(car, "plain", keysOf(look).paintLook);
    this.bakeWhenIdle(car, "plain", look);
  }

  private chooseFullBuilds(frame: WorldViewFrame): ReadonlySet<string> {
    const { eye } = frame;
    return fullBuilds(
      frame.remotes.map((cab) => {
        const { full, paint } = keysOf(cab.look);
        const prefix = batchPrefix(cab.car, cab.tier);
        const distance = eye ? (cab.x - eye.x) ** 2 + (cab.y + eye.z) ** 2 : 0;
        return { full: prefix + full, paint: prefix + paint, distance };
      }),
      this.fullBuildLimit,
    );
  }

  private remoteBatch(cab: CabPose): CabBatch {
    const keys = keysOf(cab.look);
    const prefix = batchPrefix(cab.car, cab.tier);
    const full = prefix + keys.full;
    let look = keys.paintLook;
    if (this.fullBuildKeys.has(full)) {
      if (full === prefix + keys.paint || this.cabBatches.has(full)) look = cab.look;
      else this.bakeWhenIdle(cab.car, cab.tier, cab.look);
    }
    return this.cabBatch(cab.car, cab.tier, look);
  }

  private bakeWhenIdle(car: CarId, tier: CabTier, look: CabLook): void {
    const key = batchPrefix(car, tier) + keysOf(look).full;
    if (this.cabBatches.has(key) || this.idleBakes.has(key)) return;
    this.idleBakes.add(key);
    whenIdle(() => {
      this.idleBakes.delete(key);
      if (!this.disposed) this.cabBatch(car, tier, look);
    });
  }

  private evictStaleBuilds(): void {
    for (const key of staleBuilds(this.batchSeen, this.now)) {
      const batch = this.cabBatches.get(key);
      if (batch) disposeBatch(batch);
      this.cabBatches.delete(key);
      this.batchSeen.delete(key);
    }
  }

  private ensureCarModel(car: CarId): void {
    if (isModelLoaded(car)) return;
    this.standInCars.add(car);
    if (this.pendingCars.has(car)) return;
    this.pendingCars.add(car);
    void loadModelFile(car).then(() => {
      this.pendingCars.delete(car);
      if (this.disposed) return;
      if (isModelLoaded(car) && this.standInCars.delete(car)) this.invalidateCar(car);
    });
  }

  private invalidateCar(car: CarId): void {
    for (const [key, batch] of [...this.cabBatches]) {
      if (!key.startsWith(`${car}:`)) continue;
      disposeBatch(batch);
      this.cabBatches.delete(key);
      this.batchSeen.delete(key);
      this.idleBakes.delete(key);
    }
    for (const [key, layer] of [...this.cabGlass]) {
      if (!key.startsWith(`${car}|`)) continue;
      layer.dispose();
      this.cabGlass.delete(key);
    }
    this.glassShapes.get(car)?.dispose();
    this.glassShapes.delete(car);
    this.cabLamps.delete(car);
    this.cabAxles.delete(car);
    this.cabSeats.delete(car);
    this.driverSeats.delete(car);
  }

  private cabBatch(car: CarId, tier: CabTier, look: CabLook): CabBatch {
    this.ensureCarModel(car);
    const key = batchPrefix(car, tier) + keysOf(look).full;
    this.batchSeen.set(key, this.now);
    let batch = this.cabBatches.get(key);
    if (batch) return batch;
    const start = this.onCabBatch ? performance.now() : 0;
    const rig = buildCar(car, undefined, tier, look, "baked");
    const resources: CabBatch["resources"] = [];
    try {
      if (!this.cabLamps.has(car)) this.cabLamps.set(car, carLamps(rig.root));
      this.keepGlass(car, takeGlass(rig.root));
      this.cabAxles.set(car, rig.axles);
      this.cabSeats.set(car, rig.passengerSeats);
      if (rig.driverSeat) this.driverSeats.set(car, rig.driverSeat);
      const layers = bakeCabParts(rig.root).map(({ geometry, map }) => {
        resources.push(geometry);
        const material = map ? cabMaterial(map, resources) : withBakedAo(bakedMaterial);
        applySharedStaticShadowMaterial(material);
        const layer = new InstanceLayer(this.root, geometry, material, {
          castShadow: true,
        });
        layer.begin();
        return layer;
      });
      batch = { layers, resources };
    } finally {
      rig.dispose();
    }
    this.cabBatches.set(key, batch);
    this.onCabBatch?.(key, performance.now() - start);
    return batch;
  }

  private lampsOf(car: CarId): readonly CarLamp[] {
    this.ensureCarModel(car);
    let lamps = this.cabLamps.get(car);
    if (!lamps) {
      const rig = buildCar(car, undefined);
      lamps = carLamps(rig.root);
      rig.dispose();
      this.cabLamps.set(car, lamps);
    }
    return lamps;
  }

  private keepGlass(car: CarId, geometry: BufferGeometry | undefined): void {
    if (!geometry) return;
    if (this.glassShapes.has(car)) geometry.dispose();
    else this.glassShapes.set(car, geometry);
  }

  private glassLayer(car: CarId, tint: string | undefined): InstanceLayer | undefined {
    const key = `${car}|${tint ?? ""}`;
    let layer = this.cabGlass.get(key);
    const geometry = this.glassShapes.get(car);
    if (!layer && geometry) {
      layer = new InstanceLayer(this.root, geometry, glassMaterial(tint));
      layer.begin();
      this.cabGlass.set(key, layer);
    }
    return layer;
  }

  private drawTraffic(frame: WorldViewFrame): void {
    const { traffic, dt, own } = frame;
    this.trafficPoses.keep(traffic);
    this.trafficBrakes.keep(traffic);
    const near = this.nearTrafficOf(traffic, frame.eye);
    this.wheelTurns.keep(near);
    const matrix = this.trafficMatrix;
    if (own) {
      const bus =
        own.morph?.busVisible ??
        (own.effects.includes("juggernaut") || own.effects.includes("tourBus"));
      const base = bus ? this.busFootprint() : CAB_FOOTPRINT;
      const scale = own.morph?.scaleXZ ?? 1;
      this.cabPlacement.x = own.x;
      this.cabPlacement.y = own.y;
      this.cabPlacement.heading = own.heading + this.spinAngle(own.effects, frame.time);
      this.cabFootprint.length = base.length * scale;
      this.cabFootprint.width = base.width * scale;
    }
    for (const [id, pose] of traffic) {
      const look = trafficLook(id);
      const axles = this.trafficAxles.get(look.variant)!;
      const footprint = this.trafficFootprints.get(look.variant)!;
      const z = this.trafficPoses.place(id, pose, axles, dt, matrix);
      const { shove, motion } = this.trackTraffic(id, pose, dt);
      if (own && Math.abs(z - own.z) <= SAME_LEVEL) {
        clearance(pose, footprint, this.cabPlacement, this.cabFootprint, pose.z, shove);
      } else {
        shove.x = 0;
        shove.y = 0;
      }
      if (shove.x !== 0 || shove.y !== 0)
        matrix.premultiply(this.trafficShove.makeTranslation(shove.x, 0, -shove.y));
      const braking = this.trafficBrakes.update(id, motion.vx, motion.vy, dt);
      const wheels = this.trafficWheelSets.get(look.variant)!;
      const wheeled = near.has(id) && wheels.spots.length > 0;
      this.traffic.get(look.variant)!.pushMatrix(matrix, look.color, braking, wheeled);
      if (look.variant === "bus") this.busAds.push(matrix, id);
      if (wheeled)
        this.drawWheels(
          id,
          pose.x,
          pose.y,
          pose.heading,
          wheels,
          matrix,
          dt,
          this.wheels[trafficFile(look.variant)],
        );
      this.halos.push(matrix, this.trafficLamps.get(look.variant)!, braking);
      this.shadows.push(pose.x + shove.x, pose.y + shove.y, z, pose.heading, footprint);
    }
  }

  private nearTrafficOf(
    traffic: ReadonlyMap<number, Pose>,
    eye: Vector3 | undefined,
  ): ReadonlySet<number> {
    const near = this.nearTraffic;
    near.begin();
    if (eye) {
      for (const [id, pose] of traffic) {
        near.offer(id, Math.hypot(pose.x - eye.x, pose.y + eye.z), this.wheelRange);
      }
    }
    return near.end();
  }

  private drawWheels(
    id: number,
    x: number,
    y: number,
    heading: number,
    wheels: WheelSet,
    body: Matrix4,
    dt: number,
    layer: InstanceLayer,
    turns: TrafficWheels = this.wheelTurns,
  ): void {
    const { spin, steer } = turns.turn(id, x, y, heading, wheels.radius, wheels.wheelbase, dt);
    const { step } = this;
    for (const spot of wheels.spots) {
      const yaw = (spot.front ? steer : 0) + (spot.right ? Math.PI : 0);
      this.wheelMatrix
        .copy(body)
        .multiply(step.makeTranslation(spot.x, spot.y, spot.z))
        .multiply(step.makeRotationY(yaw))
        .multiply(step.makeRotationZ(spot.right ? spin : -spin))
        .multiply(step.makeScale(spot.radius, spot.radius, spot.width));
      layer.pushMatrix(this.wheelMatrix);
    }
  }

  private drawCustomers(frame: WorldViewFrame): void {
    const cab = frame.own;
    const cue = customerCue(frame.carrying);
    const { reaction } = this;
    this.customerReactions.prune(frame.time);
    for (const waiting of frame.customers) {
      if (frame.hiddenCustomers.has(waiting.id)) continue;
      const spots = this.kerbSpots(waiting);
      const [kerbX, kerbY] = spots[0]!;
      const isRobber = waiting.role === "robber";
      const isHotPotato = waiting.role === "hotPotato";
      const isEventVip = waiting.role === "eventVip";
      const isTourist = waiting.role === "tourist";
      const tint = isRobber
        ? "#ef4444"
        : isHotPotato
          ? waiting.hotPotatoItem === "briefcase"
            ? "#f59e0b"
            : "#ff5722"
          : isTourist
            ? "#06b6d4"
            : isEventVip
              ? "#ffd60a"
              : PASSENGER_HEX[waiting.passenger];
      const coatTint = isRobber ? "#1f2937" : tint;
      const bob = Math.sin(frame.time * 3 + kerbX) * 0.25;
      const still = cab ?? { x: kerbX, y: kerbY, vx: 0, vy: 0, heading: 0 };
      this.customerReactions.react(
        waiting.id,
        kerbX,
        kerbY,
        still,
        this.threats,
        frame.time,
        this.cheerHold,
        reaction,
      );
      const mood = reaction.remaining > 0 ? reaction.mood : this.cheerHold ? "cheer" : cue.mood;
      const face: CrowdFace =
        reaction.remaining > 0
          ? "ped_face_surprised"
          : this.cheerHold
            ? "ped_face_laugh"
            : PASSENGER_FACE[waiting.passenger];
      const facing = cue.facesCab || (this.cheerHold && cab) ? cab : undefined;
      const { x, y, z } = riderIds(waiting.id, waiting.stops).map((id, member) =>
        this.drawWaiting(id, spots[member] ?? spots[0]!, coatTint, mood, face, facing, frame.time),
      )[0]!;
      const suppressRegularCue = Boolean(frame.isTourBus && !isTourist);
      const showEventCue = isTourist || Boolean(waiting.role && frame.canBoardEvent);
      if (!suppressRegularCue && (cue.ring || showEventCue)) {
        this.customerRings.push(x, z + 0.18, -y, 0, isTourist && frame.isTourBus ? 1.25 : 1, tint);
      }
      if (!suppressRegularCue && (cue.marker || showEventCue)) {
        const emblem =
          isRobber || isHotPotato || isTourist ? undefined : emblemFor(waiting.passenger);
        if (emblem) {
          this.drawEmblem(emblem, frame, x, y, z + TYPE_MARKER_HEIGHT + bob, 1);
        } else {
          const pinYaw = frame.eye ? facingYaw(frame.eye, x, -y) : frame.time * 2;
          this.customerMarkers.push(x, z + MARKER_HEIGHT + bob, -y, pinYaw, 1, tint);
        }
      }
    }
    this.forgetCustomers(frame);
    this.customerFades.prune(frame.time);
    this.customerTurns.prune(frame.time);
    for (const jumper of frame.jumpers) {
      const ground = this.ground.height(jumper.x, jumper.y);
      this.shadows.push(jumper.x, jumper.y, ground + jumper.lift, 0, PERSON_FOOTPRINT);
      this.figures.push(
        {
          variant: jumper.id,
          look: jumper.id,
          top: jumper.tint,
          face: "ped_face_excited",
          x: jumper.x,
          y: jumper.y,
          z: ground,
          yaw: jumper.yaw,
        },
        this.customerFades.apply(
          jumper.id,
          figureMotion(
            this.figures.table,
            jumper.mood,
            { variant: jumper.id, look: jumper.id },
            frame.time + jumper.id,
            jumper.progress * LEAP_SECONDS,
            0,
            this.motion,
          ),
          frame.time,
        ),
        jumper.lift,
        this.fullBuildLimit <= 4 ? "far" : "near",
      );
    }
  }

  private drawWaiting(
    id: number,
    [spotX, spotY]: Vec2,
    tint: string,
    mood: Mood,
    face: CrowdFace,
    facing: { x: number; y: number } | undefined,
    time: number,
  ): { x: number; y: number; z: number } {
    const { reaction } = this;
    const clear = escapeCars(spotX + reaction.dx, spotY + reaction.dy, this.nearCars, this.escaped);
    this.world.keepOutside(clear.x, clear.y, PERSON_WALL_RADIUS, clear);
    const { x, y } = clear;
    const z = this.ground.height(x, y);
    const yaw = facing ? Math.atan2(facing.y - spotY, facing.x - spotX) : id;
    this.figures.push(
      {
        variant: id,
        look: id,
        top: tint,
        face,
        x,
        y,
        z,
        yaw: this.customerTurns.apply(id, reaction.facing ?? yaw, time),
      },
      this.customerFades.apply(
        id,
        figureMotion(
          this.figures.table,
          mood,
          { variant: id, look: id },
          time + id,
          reaction.age,
          reaction.walked,
          this.motion,
        ),
        time,
      ),
      reaction.lift,
      this.fullBuildLimit <= 4 ? "far" : "near",
    );
    this.shadows.push(x, y, z, 0, PERSON_FOOTPRINT);
    return { x, y, z };
  }

  private obstructed(x: number, y: number, radius: number): boolean {
    return this.world.hitsProp(x, y, radius) || this.streetProps.blocks(x, y, radius);
  }

  private isFree(x: number, y: number): boolean {
    return (
      !this.world.isBlocked(x, y, PERSON_WALL_RADIUS) &&
      !this.world.insideBuilding(x, y) &&
      !this.obstructed(x, y, PERSON_WALL_RADIUS)
    );
  }

  kerbPoint(customer: { id: number; x: number; y: number }): Vec2 {
    let point = this.kerbPoints.get(customer.id);
    if (!point) {
      point = kerbside([customer.x, customer.y], this.roads, this.standable, customer.id);
      this.kerbPoints.set(customer.id, point);
    }
    return point;
  }

  kerbSpots(customer: CustomerView): Vec2[] {
    const count = riderIds(customer.id, customer.stops).length;
    let spots = this.kerbGroups.get(customer.id);
    if (!spots || spots.length !== count) {
      spots = kerbGroup(
        this.kerbPoint(customer),
        count,
        this.roads,
        this.standable,
        customer.id,
        MEMBER_GAP,
      );
      this.kerbGroups.set(customer.id, spots);
    }
    return spots;
  }

  private readonly standable = (x: number, y: number): boolean =>
    !this.world.isBlocked(x, y, PERSON_WALL_RADIUS) &&
    !this.world.isInWater(x, y) &&
    !this.obstructed(x, y, PERSON_WALL_RADIUS);

  private forgetCustomers(frame: WorldViewFrame): void {
    if (this.kerbPoints.size <= frame.customers.length) return;
    const live = new Set<number>();
    for (const customer of frame.customers) live.add(customer.id);
    for (const id of this.kerbPoints.keys()) {
      if (!live.has(id)) this.kerbPoints.delete(id);
    }
    for (const id of this.kerbGroups.keys()) {
      if (!live.has(id)) this.kerbGroups.delete(id);
    }
  }

  private drawCrowd(frame: WorldViewFrame): void {
    this.leashOwners.length = 0;
    this.ownerSlots.length = 0;
    const cab = frame.own;
    if (!cab) return;
    this.walkers.update(
      this.crowdFocus.x,
      this.crowdFocus.y,
      this.cheerHold ? 0 : frame.dt,
      this.threats,
    );
    this.reactions.prune(frame.time);
    this.fades.prune(frame.time);
    this.turns.prune(frame.time);
    const scene: CrowdScene = {
      cab,
      time: frame.time,
      cheering: this.cheerUntil > frame.time || this.cheerHold,
      cheerAll: this.cheerHold,
    };
    const { figure, placement } = this;
    const { table } = this.figures;
    this.standingCount = 0;
    let people = 0;
    for (const walker of this.walkers.active) {
      const members = walker.spot.members;
      const tethered = leashed(walker.spot.id, this.leashRate);
      const chatting = members.length > 1 && walker.phase === "pause";
      people += members.length;
      for (let k = 0; k < members.length; k++) {
        const member = members[k]!;
        this.walkers.place(walker, k, placement);
        figure.variant = member.variant;
        figure.look = member.look;
        const cycles = walker.cycles[k]! + member.phase / (Math.PI * 2);
        const time = frame.time + member.phase;
        const standing = chatting ? chatClip(member.look) : idleClip(member.look);
        const gait = gaitClip(walker.gait, member);
        strollMotion(table, standing, time, gait, cycles, walker.stepping, this.motion);
        const drawn = this.standingCount;
        const held = this.drawPerson(member.id, placement, member.phase, 0, scene, WALKING);
        if (held > 0) this.walkers.hold(walker, held);
        if (tethered && k === 0 && this.standingCount > drawn) this.holdLead(walker.spot, drawn);
      }
    }
    for (const person of this.parks.near(
      this.crowdFocus.x,
      this.crowdFocus.y,
      this.crowdRadius,
      this.crowdLimit - people,
      frame.time,
    )) {
      figure.variant = person.variant;
      figure.look = person.look;
      const stray =
        person.seat === undefined
          ? undefined
          : this.strays.step(person.id, this.propBroken(person.seat), frame.dt);
      if (stray) {
        placement.x = person.x + Math.cos(person.yaw) * stray.away;
        placement.y = person.y + Math.sin(person.yaw) * stray.away;
        placement.yaw = stray.outward ? person.yaw : person.yaw + Math.PI;
        const gait = gaitClip("walk", person);
        const cycles = stray.walked / CLIP_STRIDE[gait];
        const time = frame.time + person.phase;
        strollMotion(table, idleClip(person.look), time, gait, cycles, 1, this.motion);
        this.drawPerson(person.id, placement, person.phase, 0, scene, WALKING);
        continue;
      }
      parkMotion(table, person, frame.time + person.phase, this.motion);
      this.drawPerson(
        person.id,
        person,
        person.phase,
        person.lift,
        scene,
        PARK_HABITS[person.activity],
      );
    }
    separate(this.standing, this.standingCount, (person) => {
      escapeCars(person.x, person.y, this.nearCars, person);
      this.world.keepOutside(person.x, person.y, PERSON_WALL_RADIUS, person);
    });
    for (let i = 0; i < this.standingCount; i++) this.drawStanding(this.standing[i]!, cab);
    this.leashOwners.forEach((owner, i) => {
      const person = this.standing[this.ownerSlots[i]!]!;
      owner.x = person.x;
      owner.y = person.y;
      owner.yaw = person.yaw;
      owner.mood = person.mood;
    });
  }

  private holdLead(spot: CrowdSpot, slot: number): void {
    const index = this.leashOwners.length;
    const owner = (this.ownerPool[index] ??= { id: 0, phase: 0, x: 0, y: 0, yaw: 0, mood: "idle" });
    owner.id = spot.id;
    owner.phase = spot.members[0]!.phase;
    this.leashOwners.push(owner);
    this.ownerSlots.push(slot);
  }

  private drawPerson(
    id: number,
    at: Placement,
    phase: number,
    lift: number,
    { cab, time: now, cheering, cheerAll }: CrowdScene,
    habit: Habit,
  ): number {
    const { figure } = this;
    const time = now + phase;
    const near =
      crowdLod(Math.hypot(at.x - cab.x, at.y - cab.y), this.crowdNearDistance) === "near";
    const reaction = near
      ? this.reactions.react(id, at.x, at.y, cab, this.nearCars, now, cheering, this.reaction)
      : UNMOVED;
    const wantX = at.x + reaction.dx;
    const wantY = at.y + reaction.dy;
    const clear = escapeCars(wantX, wantY, this.nearCars, this.escaped);
    const inside = this.world.insideBuilding(clear.x, clear.y);
    const escapedX = clear.x;
    const escapedY = clear.y;
    this.world.keepOutside(clear.x, clear.y, PERSON_WALL_RADIUS, clear);
    if (inside && Math.hypot(clear.x - escapedX, clear.y - escapedY) > 2 * PERSON_WALL_RADIUS) {
      return 0;
    }
    const pushed = Math.hypot(clear.x - wantX, clear.y - wantY) > PUSH_TOLERANCE;
    let raised = lift;
    const dodging =
      reaction.mood === "scatter" || reaction.mood === "dismiss" || reaction.mood === "leap";
    const mood =
      cheerAll && !dodging
        ? "cheer"
        : reaction.mood === "cheer" && habit.cheer === "never"
          ? "idle"
          : reaction.mood;
    const clapping = mood === "cheer" && habit.cheer === "seated";
    if (clapping) benchClap(this.figures.table, time, this.motion);
    else if (mood !== "idle") {
      const who = { variant: figure.variant, look: figure.look, runner: habit.runner };
      figureMotion(this.figures.table, mood, who, time, reaction.age, reaction.walked, this.motion);
      raised = reaction.lift;
    } else if (habit.cheer !== "stand" && pushed) {
      figureMotion(this.figures.table, "idle", figure, time, 0, 0, this.motion);
      raised = 0;
    }
    const person = this.stand();
    person.id = id;
    person.x = clear.x;
    person.y = clear.y;
    person.moved = reaction.dx !== 0 || reaction.dy !== 0 || pushed;
    person.variant = figure.variant;
    person.look = figure.look;
    person.raised = raised;
    person.detail = near ? "near" : "far";
    person.mood = near || cheerAll ? mood : "idle";
    const facing =
      !near || clapping
        ? at.yaw
        : (reaction.facing ?? (facesCab(mood) ? Math.atan2(cab.y - at.y, cab.x - at.x) : at.yaw));
    person.yaw = near ? this.turns.apply(id, facing, now) : facing;
    if (near) this.fades.apply(id, this.motion, now);
    Object.assign(person.motion, this.motion);
    return near ? reaction.remaining : 0;
  }

  private stand(): Standing {
    const person = this.standing[this.standingCount++];
    if (person) return person;
    const fresh: Standing = {
      id: 0,
      x: 0,
      y: 0,
      moved: false,
      variant: 0,
      look: 0,
      yaw: 0,
      raised: 0,
      detail: "near",
      mood: "idle",
      motion: idleMotion(),
    };
    this.standing.push(fresh);
    return fresh;
  }

  private drawStanding(person: Standing, cab: Mover): void {
    const { figure } = this;
    const z = this.ground.height(person.x, person.y);
    figure.variant = person.variant;
    figure.look = person.look;
    figure.x = person.x;
    figure.y = person.y;
    figure.z = z;
    figure.yaw = person.yaw;
    if (person.mood === "cheer") {
      this.onCheer?.(
        person.id,
        person.x,
        person.y,
        z,
        Math.hypot(person.x - cab.x, person.y - cab.y),
      );
    }
    if (
      person.detail === "near" ||
      (!this.crowdCastShadow &&
        Math.hypot(person.x - cab.x, person.y - cab.y) <= CROWD_CONTACT_RANGE)
    )
      this.shadows.push(
        person.x,
        person.y,
        z + person.raised,
        0,
        PERSON_FOOTPRINT,
        this.crowdCastShadow ? 1 : 1.15,
      );
    this.figures.push(
      figure,
      person.motion,
      person.raised,
      this.fullBuildLimit <= 4 ? "far" : person.detail,
    );
  }

  private collectCars(frame: WorldViewFrame): void {
    const { threats } = this;
    threats.length = 0;
    if (frame.own) threats.push(frame.own);
    for (const cab of frame.remotes) threats.push(cab);
    for (const id of frame.traffic.keys()) threats.push(this.trafficThreat(id));
    if (frame.own) {
      carsNear(
        this.crowdFocus.x,
        this.crowdFocus.y,
        this.crowdRadius + PUSH_RADIUS,
        threats,
        this.nearCars,
      );
    } else this.nearCars.length = 0;
    if (this.trafficTracks.size > frame.traffic.size) {
      for (const id of this.trafficTracks.keys()) {
        if (!frame.traffic.has(id)) this.trafficTracks.delete(id);
      }
    }
  }

  private trackTraffic(id: number, pose: Pose, dt: number): TrafficTrack {
    const existing = this.trafficTracks.get(id);
    if (existing) {
      trackMover(existing.motion, pose.x, pose.y, dt);
      existing.motion.heading = pose.heading;
      return existing;
    }
    const motion: Mover = { x: pose.x, y: pose.y, vx: 0, vy: 0, heading: pose.heading };
    const track: TrafficTrack = { motion, shove: { x: 0, y: 0 }, threat: { ...motion } };
    this.trafficTracks.set(id, track);
    return track;
  }

  private trafficThreat(id: number): Mover {
    const { motion, shove, threat } = this.trafficTracks.get(id)!;
    threat.x = motion.x + shove.x;
    threat.y = motion.y + shove.y;
    threat.vx = motion.vx;
    threat.vy = motion.vy;
    threat.heading = motion.heading;
    return threat;
  }

  private drawParcels(frame: WorldViewFrame): void {
    for (const parcel of frame.parcels) {
      const z = this.ground.height(parcel.x, parcel.y);
      const bob = Math.sin(frame.time * 2.5 + parcel.id) * 0.25;
      const color = ITEM_COLORS[parcel.item];
      this.parcels.push(
        parcel.x,
        z + PARCEL_HEIGHT + bob,
        -parcel.y,
        frame.time * 1.6 + parcel.id,
        1,
        color,
      );
      const pulse = 1 + Math.sin(frame.time * 4 + parcel.id) * 0.15;
      this.parcelRings.push(parcel.x, z + 0.18, -parcel.y, 0, pulse, color);
    }
  }

  private drawTraps(frame: WorldViewFrame): void {
    this.powers.drawTraps(frame.traps, frame.time);
  }

  private drawSirens(frame: WorldViewFrame): void {
    if (!frame.sirens || frame.sirens.length === 0) return;
    for (const siren of frame.sirens) {
      const z = this.ground.height(siren.x, siren.y);
      const flip = Math.floor(frame.time * 8 + siren.id) % 2 === 0;
      const primary = flip ? "#2563eb" : "#ef4444";
      const secondary = flip ? "#ef4444" : "#2563eb";
      const pulse = 1 + Math.sin(frame.time * 6 + siren.id) * 0.14;
      const bob = Math.sin(frame.time * 3 + siren.id) * 0.25;
      this.parcelRings.push(siren.x, z + 0.18, -siren.y, 0, 1.35 * pulse, primary);
      this.parcelRings.push(siren.x, z + 1.35 + bob, -siren.y, 0, 0.55 * pulse, secondary);
    }
  }

  private drawBusPortals(frame: WorldViewFrame): void {
    if (!frame.busPortals || frame.busPortals.length === 0) return;
    for (const portal of frame.busPortals) {
      const z = this.ground.height(portal.x, portal.y);
      const pulse = 1 + Math.sin(frame.time * 5 + portal.id) * 0.12;
      const rise = ((frame.time * 1.4 + portal.id * 0.3) % 1) * 3.2;
      this.parcelRings.push(portal.x, z + 0.2, -portal.y, 0, 1.7 * pulse, "#ef4444");
      this.parcelRings.push(portal.x, z + 0.35 + rise, -portal.y, 0, 1.35 * pulse, "#ffd60a");
      this.parcelRings.push(portal.x, z + 3.4, -portal.y, 0, 1.15 * pulse, "#ffffff");
    }
  }

  private drawTourHubs(frame: WorldViewFrame): void {
    if (!frame.isTourBus || !frame.tourHubs || frame.tourHubs.length === 0) return;
    for (let i = 0; i < frame.tourHubs.length; i++) {
      const [hx, hy] = frame.tourHubs[i]!;
      const z = this.ground.height(hx, hy);
      const pulse = 1 + Math.sin(frame.time * 4 + i) * 0.1;
      this.parcelRings.push(hx, z + 0.22, -hy, 0, 2.8 * pulse, "#ef4444");
      this.parcelRings.push(hx, z + 0.32, -hy, 0, 2.1 * pulse, "#ffd60a");
    }
  }

  private drawEmblem(
    kind: EmblemKind,
    frame: WorldViewFrame,
    x: number,
    y: number,
    height: number,
    scale: number,
  ): void {
    const yaw = frame.eye ? Math.atan2(frame.eye.x - x, frame.eye.z + y) : frame.time * 1.5;
    this.emblems.get(kind)?.push(x, height, -y, yaw, scale);
  }

  private layer(
    geometry: BufferGeometry,
    material: Material | Material[],
    options: ConstructorParameters<typeof InstanceLayer>[3],
  ): InstanceLayer {
    this.owned.push(geometry);
    const layer = new InstanceLayer(this.root, geometry, material, options);
    this.layers.push(layer);
    return layer;
  }

  setMood(visual: Pick<MoodVisual, "lampScale" | "underglowScale">): void {
    this.halos.setMoodScale(visual.lampScale);
    setCabMoodGlow(visual.underglowScale);
  }

  /** Hides diegetic 3D UI overlays (customer pins/rings/emblems, parcels) for clean photo capture. */
  hideUiForCapture(): () => void {
    const uiLayers: InstanceLayer[] = [
      this.customerRings,
      this.customerMarkers,
      ...this.emblems.values(),
      this.parcelRings,
      this.parcels,
    ];
    const saved = uiLayers.map((layer) => layer.visible);
    for (const layer of uiLayers) layer.visible = false;
    return () => {
      for (let i = 0; i < uiLayers.length; i++) {
        uiLayers[i]!.visible = saved[i]!;
      }
    };
  }

  private own<T extends Material>(material: T): T {
    this.owned.push(material);
    return material;
  }
}

function batchPrefix(car: CarId, tier: CabTier): string {
  return `${car}:${tier}:`;
}

function cabMaterial(map: Texture, resources: CabBatch["resources"]): MeshStandardMaterial {
  const material = withVertexAo(reflectSky(bakedMaterial.clone(), REFLECTION.baked));
  material.map = map.channel ? map.clone() : map;
  material.map.channel = 0;
  resources.push(material);
  if (material.map !== map) resources.push(material.map);
  return material;
}

function disposeBatch(batch: CabBatch): void {
  for (const layer of batch.layers) layer.dispose();
  for (const resource of batch.resources) resource.dispose();
}
