import {
  CARS,
  coinSites,
  fullMask,
  mulberry32,
  RoadGraph,
  type CarId,
  type CityData,
  type CollisionWorld,
  type Vec2,
} from "@taxiworld/shared";
import { Group, type Object3D, type PerspectiveCamera } from "three";
import { dropoffLabel, dropoffPlate, pickupPlate, type PlateText } from "../game/objective.ts";
import type { Pose } from "../net/interpolation.ts";
import { hasHoop } from "../render/coinViewLayout.ts";
import type { Eye } from "../render/nearFade.ts";
import { CoinView } from "../render/coinView.ts";
import { DestinationBeacon, PickupRing, type MarkerEffects } from "../render/markers.ts";
import { Particles } from "../render/particles.ts";
import { Plates, type PlateAnchor } from "../render/plates.ts";
import type { QualityProfile } from "../render/quality.ts";
import { RouteRibbon } from "../render/routeRibbon.ts";
import { CabEffects } from "../render/vfx/cabEffects.ts";
import type { PoolReport } from "../render/vfx/fxDirector.ts";
import { CabFxTracker, type CabFxInput } from "../render/vfx/cabFx.ts";
import type { DrawnGround } from "../render/roadSink.ts";
import type { RemoteSource } from "../render/vfx/remoteTrails.ts";
import type { WorldView } from "../render/worldView.ts";
import type { FxStage } from "./cameraParams.ts";

const STEP = 1 / 60;
const SEED = 1;
const DRIFT = { seconds: 1.2, speed: 18 };
const BRAKE = { seconds: 1.2, from: 30, to: 12 };
const LAUNCH = { seconds: 1, speed: 6 };
const BOOST = { seconds: 2, speed: 30 };
const AIR = { seconds: 0.9, speed: 24 };
const ARC = { gravity: 9.8, climb: 6 } as const;
const AIR_GAP = 0.3;
const LANDING = { airSeconds: 0.75, afterSeconds: 0.2 };
const WORST = { seconds: 1.4, speed: 24, burstBefore: 0.35 };
const BURST_SECONDS = {
  pickup: 0.25,
  dropoff: 0.35,
  coins: 0.2,
  route: 0,
  scrape: 0.1,
  clash: 0.1,
  splash: 0.2,
  cheer: 0.3,
  all: 0,
};
const SCRAPE_SPEED = 25;
const CLASH = { closing: 12, side: 1.2 };
const KERB_OFFSET = 3;
const PLATE_HELD = 0.8;
const PLATE_FARE = 14.5;
const ROUTE_AHEAD = 220;
const COIN_AHEAD = 9;
const COIN_HEIGHT = 1.4;

const PARKED: CabFxInput = {
  speed: 0,
  topSpeed: CARS.cabbie.maxSpeed,
  drifting: false,
  handbrake: false,
  throttle: 0,
  forwardSpeed: 0,
  airborne: false,
  airTime: 0,
  boosting: false,
  overdrive: false,
};

interface Beat {
  input: CabFxInput;
  back: number;
}

export interface FxContext {
  quality: QualityProfile;
  world: CollisionWorld;
  ground: DrawnGround;
  city: CityData;
  cab: Pose;
  rival?: Pose | undefined;
  car: CarId;
  exhaust: number;
  cheer: (onCheer: NonNullable<WorldView["onCheer"]>) => void;
  water: (x: number, y: number) => number;
  camera: PerspectiveCamera;
  height: number;
  time: number;
}

export interface StagedFx {
  root: Group;
  pools(): PoolReport[];
  boostGrade: number;
  count(): number;
  dispose(): void;
}

function frames(seconds: number): number {
  return Math.round(seconds / STEP);
}

function approach(seconds: number, speed: number, input: (i: number) => CabFxInput): Beat[] {
  const count = frames(seconds);
  return Array.from({ length: count }, (_, i) => ({
    input: input(i),
    back: speed * (count - 1 - i) * STEP,
  }));
}

function parked(seconds: number): Beat[] {
  return Array.from({ length: frames(seconds) }, () => ({ input: PARKED, back: 0 }));
}

function beats(fx: FxStage, aloft: boolean): Beat[] {
  switch (fx) {
    case "drift":
    case "topdrift": {
      const speed = fx === "drift" ? DRIFT.speed : PARKED.topSpeed;
      return approach(DRIFT.seconds, speed, () => ({
        ...PARKED,
        speed,
        lateralSpeed: -8,
        drifting: true,
        onGround: true,
      }));
    }
    case "brake": {
      const count = frames(BRAKE.seconds);
      return approach(BRAKE.seconds, BRAKE.to, (i) => {
        const speed = BRAKE.from + ((BRAKE.to - BRAKE.from) * i) / (count - 1);
        return { ...PARKED, speed, throttle: -1, forwardSpeed: speed };
      });
    }
    case "launch": {
      const count = frames(LAUNCH.seconds);
      return approach(LAUNCH.seconds, LAUNCH.speed, (i) => {
        const speed = (LAUNCH.speed * i) / (count - 1);
        return { ...PARKED, speed, throttle: 1, forwardSpeed: speed };
      });
    }
    case "boost":
      return approach(BOOST.seconds, BOOST.speed, (i) => ({
        ...PARKED,
        speed: BOOST.speed,
        overdrive: true,
        boosting: true,
        airborne: aloft,
        airTime: aloft ? (i + 1) * STEP : 0,
      }));
    case "air":
      return approach(AIR.seconds, AIR.speed, (i) => ({
        ...PARKED,
        speed: AIR.speed,
        airborne: true,
        airTime: (i + 1) * STEP,
      }));
    case "all":
      return approach(WORST.seconds, WORST.speed, () => ({
        ...PARKED,
        speed: WORST.speed,
        lateralSpeed: -8,
        drifting: true,
        onGround: true,
        overdrive: true,
        boosting: true,
      }));
    case "landing":
      return [
        ...Array.from({ length: frames(LANDING.airSeconds) }, (_, i) => ({
          input: { ...PARKED, airborne: true, airTime: (i + 1) * STEP },
          back: 0,
        })),
        ...parked(LANDING.afterSeconds),
      ];
    default:
      return parked(Math.max(BURST_SECONDS[fx], STEP));
  }
}

function behind(cab: Pose, back: number, drop = 0): Pose {
  return {
    ...cab,
    z: cab.z - drop,
    x: cab.x - Math.cos(cab.heading) * back,
    y: cab.y - Math.sin(cab.heading) * back,
  };
}

function boosting(pose: Pose): RemoteSource {
  return {
    ...pose,
    net: 1,
    vx: Math.cos(pose.heading) * BOOST.speed,
    vy: Math.sin(pose.heading) * BOOST.speed,
    car: "cabbie",
    effects: ["overdrive"],
    look: { trail: undefined },
  };
}

function nearest<T>(items: readonly T[], at: Vec2, position: (item: T) => Vec2): T | undefined {
  let best: T | undefined;
  let distance = Infinity;
  for (const item of items) {
    const [x, y] = position(item);
    const d = Math.hypot(x - at[0], y - at[1]);
    if (d < distance) [best, distance] = [item, d];
  }
  return best;
}

function routePoints({ world, city, cab }: FxContext): Vec2[] {
  const graph = new RoadGraph(
    city.roads,
    (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
  );
  const from: Vec2 = [cab.x, cab.y];
  const path = graph.path(from, [
    cab.x + Math.cos(cab.heading) * ROUTE_AHEAD,
    cab.y + Math.sin(cab.heading) * ROUTE_AHEAD,
  ]);
  return [from, ...(path ?? [])];
}

function markerEffects({ quality }: FxContext): MarkerEffects {
  return { vfx: quality.vfx, reducedMotion: false, bloom: quality.post === "full" };
}

function deliver(effects: CabEffects, cab: Pose): void {
  effects.dropoffBurst(cab.x, cab.z, -cab.y);
  effects.confetti(cab.x, cab.z, -cab.y, 1);
}

function plateProp(
  text: PlateText,
  anchor: PlateAnchor,
  { time, camera }: FxContext,
  disposers: (() => void)[],
): Object3D {
  const plates = new Plates(false);
  plates.show(text, anchor, time);
  plates.update(time + PLATE_HELD, camera);
  disposers.push(() => plates.dispose());
  return plates.root;
}

const WORST_PROPS = ["dropoff", "coins", "route"] as const;

interface Upkeep {
  disposers: (() => void)[];
  refreshers: (() => void)[];
}

function props(fx: FxStage, context: FxContext, effects: CabEffects, upkeep: Upkeep): Object3D[] {
  if (fx !== "all") return stageProps(fx, context, effects, upkeep, true);
  return WORST_PROPS.flatMap((part) => stageProps(part, context, effects, upkeep, false));
}

function stageProps(
  fx: FxStage,
  context: FxContext,
  effects: CabEffects,
  { disposers, refreshers }: Upkeep,
  burst: boolean,
): Object3D[] {
  const { world, city, cab, time, camera } = context;
  const { director } = effects;
  const at: Vec2 = [cab.x, cab.y];
  switch (fx) {
    case "pickup": {
      const ring = new PickupRing(undefined, markerEffects(context));
      const kx = cab.x - Math.sin(cab.heading) * KERB_OFFSET;
      const ky = cab.y + Math.cos(cab.heading) * KERB_OFFSET;
      ring.show(kx, ky, world.groundHeight(kx, ky), time);
      effects.pickupBurst(cab.x, cab.z, -cab.y);
      const landmark = nearest(city.landmarks, at, (mark) => mark.position);
      const plate = plateProp(
        pickupPlate(PLATE_FARE, landmark?.name ?? "", ""),
        { x: kx, y: ky, z: world.groundHeight(kx, ky) },
        context,
        disposers,
      );
      director.measure(ring.root, "pickup ring");
      director.measure(plate, "world plates");
      return [ring.root, plate];
    }
    case "dropoff": {
      const beacon = new DestinationBeacon(undefined, markerEffects(context));
      const landmark = nearest(city.landmarks, at, (mark) => mark.position);
      beacon.show(cab.x, cab.y, cab.z, dropoffLabel(landmark?.name ?? "", undefined));
      beacon.animate(time, context.camera.position);
      if (burst) deliver(effects, cab);
      const plate = plateProp(
        dropoffPlate(PLATE_FARE * 2),
        { x: cab.x, y: cab.y, z: cab.z },
        context,
        disposers,
      );
      director.measure(beacon.root, "beacon");
      director.measure(plate, "world plates");
      return [beacon.root, plate];
    }
    case "coins": {
      const sites = coinSites(city, world);
      const hooped = sites.filter(hasHoop);
      const site = nearest(hooped.length > 0 ? hooped : sites, at, (candidate) => candidate.anchor);
      if (!site) return [];
      const view = new CoinView(
        sites,
        false,
        context.quality.vfx,
        context.quality.shadowMapSize > 0,
      );
      director.measure(view.root, "coins");
      const frame = {
        time,
        groups: [{ site: site.index, mask: fullMask(site) }],
        hidden: () => false,
        eye: undefined as Eye | undefined,
      };
      const centre = site.coins.reduce((sum, point) => sum + point.z, 0) / site.coins.length;
      const shift = {
        x: cab.x + Math.cos(cab.heading) * COIN_AHEAD - site.anchor[0],
        y: cab.y + Math.sin(cab.heading) * COIN_AHEAD - site.anchor[1],
        z: cab.z + COIN_HEIGHT - centre,
      };
      view.root.position.set(shift.x, shift.z, -shift.y);
      const eye = { x: 0, y: 0, z: 0 };
      const refresh = (): void => {
        eye.x = camera.position.x - shift.x;
        eye.y = camera.position.y - shift.z;
        eye.z = camera.position.z + shift.y;
        view.update(frame);
      };
      frame.eye = eye;
      refresh();
      refreshers.push(refresh);
      const coin = nearest(site.coins, at, (point) => [point.x, point.y]);
      if (coin) effects.coinPop(coin.x + shift.x, coin.z + shift.z, -(coin.y + shift.y));
      return [view.root];
    }
    case "route": {
      const ribbon = new RouteRibbon(
        context.quality.name,
        (x, y, fromZ) => context.ground.height(x, y, fromZ),
        false,
      );
      const points = routePoints(context);
      ribbon.setRoute(points, cab.z);
      ribbon.update(time, 0);
      disposers.push(() => ribbon.dispose());
      director.measure(ribbon.mesh, "route ribbon");
      return [ribbon.mesh];
    }
    case "splash":
      if (!world.isInWater(cab.x, cab.y)) throw new Error('Camera fx "splash" needs shot=water');
      effects.splash({ ...cab, z: context.water(cab.x, cab.y) });
      return [];
    case "cheer":
      context.cheer((id, x, y, z, distance) => effects.pops.offer(id, x, y, z, distance));
      return [];
    default:
      return [];
  }
}

export function stageFx(fx: FxStage, context: FxContext): StagedFx {
  const random = mulberry32(SEED);
  const particles = new Particles(undefined, random);
  const effects = new CabEffects(context.quality, particles, random, false, (x, y, z, out) =>
    context.ground.at(x, y, z, out),
  );
  effects.setCab(context.car, context.exhaust);
  const upkeep: Upkeep = { disposers: [], refreshers: [] };
  const root = new Group().add(
    effects.root,
    particles.points,
    ...props(fx, context, effects, upkeep),
  );
  const tracker = new CabFxTracker();
  const { camera, height, cab, rival, world } = context;
  const aloft = cab.z - world.groundHeight(cab.x, cab.y, cab.z) > AIR_GAP;
  if (fx === "scrape") {
    const wallOnLeft = { x: Math.sin(cab.heading), y: -Math.cos(cab.heading) };
    effects.scrape({ ...cab, vx: 0, vy: 0 }, SCRAPE_SPEED, wallOnLeft);
  }
  if (fx === "clash") {
    effects.clash(
      {
        x: cab.x - Math.sin(cab.heading) * CLASH.side,
        y: cab.y + Math.cos(cab.heading) * CLASH.side,
        z: cab.z,
        vx: 0,
        vy: 0,
      },
      CLASH.closing,
    );
  }
  const sequence = beats(fx, aloft);
  const burstAt = sequence.length - frames(WORST.burstBefore);
  for (const [step, { input, back }] of sequence.entries()) {
    if (fx === "all" && step === burstAt) deliver(effects, cab);
    const earlier = back / BOOST.speed;
    const clearance = cab.z - world.groundHeight(cab.x, cab.y, cab.z);
    const arc = ARC.climb * earlier + 0.5 * ARC.gravity * earlier ** 2;
    const drop = aloft ? (fx === "landing" ? clearance : Math.min(clearance, arc)) : 0;
    if (fx === "boost" && rival) {
      effects.watchRemotes([boosting(behind(rival, back))], (_x, _y, z) => z);
    }
    for (const refresh of upkeep.refreshers) refresh();
    effects.update(behind(cab, back, drop), tracker.update(input, STEP), STEP, camera, height);
    particles.update(STEP, camera.position);
  }
  effects.director.resolve();
  return {
    root,
    pools: () => effects.director.report(),
    boostGrade: fx === "boost" || fx === "all" ? 1 : 0,
    count: () => effects.count + particles.count,
    dispose: () => {
      upkeep.disposers.forEach((dispose) => dispose());
      effects.dispose();
      particles.dispose();
    },
  };
}
