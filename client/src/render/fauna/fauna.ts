import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Quaternion,
  Vector3,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import type { CityData, CollisionWorld, Vec2 } from "@taxiworld/shared";
import { loadModel } from "../assets.ts";
import { WATER_LIFT } from "../cityGeometry.ts";
import { ContactShadows, type Footprint } from "../contactShadows.ts";
import {
  CROWD_LIMIT,
  CROWD_RADIUS,
  FIGURE_SCALE,
  crowdLod,
  hash01,
  leashed,
  type CrowdSpots,
} from "../crowd.ts";
import {
  PUSH_RADIUS,
  Reactions,
  carsNear,
  escapeCars,
  type Mood,
  type Mover,
  type Point,
} from "../crowdMood.ts";
import type { QualityProfile } from "../quality.ts";
import type { DrawnGround } from "../roadSink.ts";
import { AnimalLayer, STILL, animalMaterial, bakeAnimal, type Motion } from "./animalLayer.ts";
import {
  Startles,
  alongRoute,
  ballGame,
  leashPose,
  rearing,
  squirrelPose,
  squirrelStartled,
  startles,
  type CritterPose,
  type Gait,
} from "./behaviour.ts";
import { SPECIES, faunaBudget, nearest, type FaunaBudget, type Species } from "./budget.ts";
import { GROUNDED, birdPose, stepFlock, type FlockMemory, type FlockSpec } from "./flock.ts";
import {
  RoadIndex,
  ballGames,
  cavalryPatrols,
  doorstepCats,
  foxRoutes,
  parkSquirrels,
  pigeonFlocks,
  sentries,
  waterBirds,
  type FaunaSite,
  type Paddler,
  type Patrol,
  type Percher,
  type Walker,
} from "./placement.ts";

export interface FaunaOptions {
  city: CityData;
  world: CollisionWorld;
  ground: DrawnGround;
  crowd: CrowdSpots;
  waterLevel: (polygon: Vec2[]) => number;
  trees: readonly Vec2[];
  quality: QualityProfile["name"];
  bark?: (volume: number) => void;
}

interface Stride {
  walk: number;
  run: number;
  swing: number;
}

const STRIDES: Record<Species, Stride> = {
  dog: { walk: 9, run: 17, swing: 0.55 },
  cat: { walk: 8, run: 16, swing: 0.5 },
  fox: { walk: 9, run: 16, swing: 0.5 },
  squirrel: { walk: 14, run: 22, swing: 0.7 },
  pigeon: { walk: 0, run: 0, swing: 0 },
  duck: { walk: 0, run: 0, swing: 0 },
  swan: { walk: 0, run: 0, swing: 0 },
  horse: { walk: 3.4, run: 7, swing: 0.32 },
  ball: { walk: 0, run: 0, swing: 0 },
};

const BOUND_GAIT: ReadonlySet<Species> = new Set(["squirrel"]);
const BREEDS = [
  { tint: "#E8973A", scale: 0.85 },
  { tint: "#F4F1EA", scale: 1.05 },
  { tint: "#2B2622", scale: 1.1 },
  { tint: "#D9A74A", scale: 1 },
];
const CAT_COATS = ["#2B2B30", "#E8913A", "#9A9AA2", "#F4F1EA", "#6B5442"];
const DOG_WALL_RADIUS = 0.4;
const EXCITE_RADIUS = 12;
const EXCITE_SPEED = 3;
const HAND = {
  forward: 0.12 * FIGURE_SCALE,
  left: 0.42 * FIGURE_SCALE,
  height: 0.8 * FIGURE_SCALE,
};
const COLLAR = { forward: 0.3, height: 0.56 };
const BARK_RADIUS = 22;
const BARK_GAP = 3.5;
const BARK_GLOBAL_GAP = 0.7;
const ORBIT_REACH = 20;
const UP = new Vector3(0, 1, 0);
const LEAD_COLOR = "#1B1B1F";

const FOOTPRINTS: Record<Species, Footprint> = {
  dog: { length: 0.8, width: 0.4 },
  cat: { length: 0.55, width: 0.28 },
  fox: { length: 0.8, width: 0.35 },
  squirrel: { length: 0.35, width: 0.2 },
  pigeon: { length: 0.35, width: 0.25 },
  duck: { length: 0.5, width: 0.3 },
  swan: { length: 0.9, width: 0.45 },
  horse: { length: 2, width: 0.8 },
  ball: { length: 0.2, width: 0.2 },
};

export class Fauna {
  readonly root = new Group();
  private readonly budget: FaunaBudget;
  private readonly world: CollisionWorld;
  private readonly ground: DrawnGround;
  private readonly bark: ((volume: number) => void) | undefined;
  private readonly crowd: CrowdSpots;
  private readonly reactions = new Reactions((x, y) => this.isFree(x, y));
  private readonly nearCars: Mover[] = [];
  private readonly escaped: Point = { x: 0, y: 0 };
  private readonly startles = new Startles();
  private readonly flocks: FlockSpec[];
  private readonly flockMemory = new Map<number, FlockMemory>();
  private readonly cats: Percher[];
  private readonly foxes: Walker[];
  private readonly squirrels: ReturnType<typeof parkSquirrels>;
  private readonly squirrelOffsets = new Map<number, number>();
  private readonly games: ReturnType<typeof ballGames>;
  private readonly paddlers: (Paddler & { level: number })[];
  private readonly patrols: Patrol[];
  private readonly posts: Percher[];
  private readonly barked = new Map<number, number>();
  private lastBark = -Infinity;
  private readonly shadows: ContactShadows;
  private readonly leads: LineSegments;
  private readonly leadPositions: BufferAttribute;
  private leadCount = 0;
  private layers: Map<Species, AnimalLayer> | undefined;
  private readonly materials: MeshStandardMaterial[] = [];
  private disposed = false;
  private readonly matrix = new Matrix4();
  private readonly pitchMatrix = new Matrix4();
  private readonly shift = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly foxScratch: { fox: Walker; at: ReturnType<typeof alongRoute> }[] = [];
  private readonly duckScratch: {
    bird: Paddler & { level: number };
    x: number;
    y: number;
    heading: number;
  }[] = [];
  private readonly swanScratch: typeof this.duckScratch = [];
  private readonly riderScratch: {
    id: number;
    x: number;
    y: number;
    heading: number;
    moving: boolean;
  }[] = [];

  constructor(options: FaunaOptions) {
    const { city, world, ground } = options;
    this.world = world;
    this.ground = ground;
    this.bark = options.bark;
    this.budget = faunaBudget(options.quality);
    const density = this.budget.density;
    const site: FaunaSite = {
      isFree: (x, y, radius) =>
        !world.isBlocked(x, y, radius) && !world.isInWater(x, y) && !world.insideBuilding(x, y),
      isWater: (x, y) => world.isInWater(x, y),
    };
    const roads = new RoadIndex(city.roads);
    this.crowd = options.crowd;
    this.flocks = pigeonFlocks(city, site, roads, density);
    this.cats = doorstepCats(city, site, roads, density);
    this.foxes = foxRoutes(city, site, density);
    this.squirrels = parkSquirrels(options.trees, city.areas, density);
    this.games = ballGames(city.areas, site, density);
    this.paddlers = waterBirds(city.areas, site, density).map((bird) => ({
      ...bird,
      level: options.waterLevel(city.areas[bird.water]!.polygon) + WATER_LIFT,
    }));
    this.patrols = cavalryPatrols(city, Math.max(2, Math.round(4 * density)));
    this.posts = sentries(city, site);

    this.shadows = new ContactShadows(this.root, ground);
    this.leadPositions = new BufferAttribute(new Float32Array(this.budget.caps.dog * 6), 3);
    this.leadPositions.setUsage(DynamicDrawUsage);
    const leadGeometry = new BufferGeometry();
    leadGeometry.setAttribute("position", this.leadPositions);
    this.leads = new LineSegments(leadGeometry, new LineBasicMaterial({ color: LEAD_COLOR }));
    this.leads.frustumCulled = false;
    this.leads.visible = false;
    this.root.add(this.leads);

    loadModel("animals").then(
      (scene) => this.build(scene),
      (error: unknown) => console.warn('Model "animals" failed to load; no animals', error),
    );
  }

  private isFree(x: number, y: number): boolean {
    return !this.world.isBlocked(x, y, DOG_WALL_RADIUS) && !this.world.insideBuilding(x, y);
  }

  update(time: number, cab: Mover | undefined, camera: Vector3, threats: readonly Mover[]): void {
    const layers = this.layers;
    if (!layers) return;
    const focus: Vec2 = cab ? [cab.x, cab.y] : [camera.x, -camera.z];
    for (const layer of layers.values()) layer.begin();
    this.shadows.begin();
    this.leadCount = 0;
    this.startles.prune(time);
    this.drawLeashDogs(time, cab, threats);
    this.drawBallGames(time, focus);
    this.drawCats(time, cab, focus);
    this.drawFoxes(time, cab, focus);
    this.drawSquirrels(time, cab, focus);
    this.drawPigeons(time, cab, focus);
    this.drawPaddlers(time, cab, focus);
    this.drawCavalry(time, cab, focus);
    for (const layer of layers.values()) layer.end();
    this.shadows.end();
    this.leads.geometry.setDrawRange(0, this.leadCount * 2);
    this.leadPositions.needsUpdate = true;
    this.leads.visible = this.leadCount > 0;
  }

  dispose(): void {
    this.disposed = true;
    for (const layer of this.layers?.values() ?? []) layer.dispose();
    for (const material of this.materials) material.dispose();
    this.shadows.dispose();
    this.leads.geometry.dispose();
    (this.leads.material as LineBasicMaterial).dispose();
    this.root.clear();
  }

  private build(scene: Object3D): void {
    if (this.disposed) return;
    this.layers = new Map(
      SPECIES.map((species) => {
        const material = animalMaterial(BOUND_GAIT.has(species));
        this.materials.push(material);
        const node = scene.getObjectByName(species);
        const geometry = node ? bakeAnimal(node) : bakeAnimal(new Group());
        const layer = new AnimalLayer(this.root, geometry, material, this.budget.caps[species]);
        layer.mesh.name = species;
        return [species, layer];
      }),
    );
  }

  private layer(species: Species): AnimalLayer {
    return this.layers!.get(species)!;
  }

  private place(
    x: number,
    y: number,
    z: number,
    heading: number,
    scale = 1,
    pitch = 0,
    pivot = 0,
  ): Matrix4 {
    this.position.set(x, z, -y);
    this.rotation.setFromAxisAngle(UP, heading);
    this.matrix.compose(this.position, this.rotation, this.scale.setScalar(scale));
    if (pitch !== 0) {
      this.pitchMatrix.makeTranslation(pivot, 0, 0);
      this.pitchMatrix.multiply(this.shift.makeRotationZ(pitch));
      this.pitchMatrix.multiply(this.shift.makeTranslation(-pivot, 0, 0));
      this.matrix.multiply(this.pitchMatrix);
    }
    return this.matrix;
  }

  private stride(
    species: Species,
    gait: Gait,
    time: number,
    phase: number,
  ): Pick<Motion, "legPhase" | "legSwing"> {
    const stride = STRIDES[species];
    if (gait === "still") return { legPhase: 0, legSwing: 0 };
    const run = gait === "run";
    return {
      legPhase: time * (run ? stride.run : stride.walk) + phase,
      legSwing: stride.swing * (run ? 1.3 : 1),
    };
  }

  private add(
    species: Species,
    pose: CritterPose,
    z: number,
    motion: Motion,
    options: { tint?: string; scale?: number; pivot?: number } = {},
  ): void {
    const layer = this.layer(species);
    if (layer.full) return;
    const scale = options.scale ?? 1;
    layer.push(
      this.place(
        pose.x,
        pose.y,
        z + pose.lift,
        pose.heading,
        scale,
        pose.pitch,
        options.pivot ?? 0,
      ),
      motion,
      options.tint,
    );
    if (pose.lift < 0.5) {
      const footprint = FOOTPRINTS[species];
      this.shadows.push(pose.x, pose.y, z + pose.lift, pose.heading, {
        length: footprint.length * scale,
        width: footprint.width * scale,
      });
    }
  }

  private drawLeashDogs(time: number, cab: Mover | undefined, threats: readonly Mover[]): void {
    if (!cab) return;
    this.reactions.prune(time);
    const radius = Math.min(CROWD_RADIUS, this.budget.radius);
    const nearby = carsNear(cab.x, cab.y, CROWD_RADIUS + PUSH_RADIUS, threats, this.nearCars);
    const idling = Math.hypot(cab.vx, cab.vy) < EXCITE_SPEED;
    for (const spot of this.crowd.near(cab.x, cab.y, CROWD_RADIUS, CROWD_LIMIT)) {
      if (!leashed(spot.id, this.budget.leashRate)) continue;
      const phase = spot.members[0]!.phase;
      const distance = Math.hypot(spot.x - cab.x, spot.y - cab.y);
      if (distance > radius || this.layer("dog").full) continue;
      let mood: Mood = "idle";
      let dx = 0;
      let dy = 0;
      if (crowdLod(distance) === "near") {
        const reaction = this.reactions.react(spot.id, spot.x, spot.y, cab, threats, time, false);
        mood = reaction.mood;
        dx = reaction.dx;
        dy = reaction.dy;
      }
      const excited = mood === "idle" && idling && distance < EXCITE_RADIUS;
      const road = this.crowd.segment(spot.segment);
      const facing = excited
        ? Math.atan2(cab.y - spot.y, cab.x - spot.x)
        : Math.atan2(road.ty, road.tx);
      const fx = Math.cos(facing);
      const fy = Math.sin(facing);
      const ownerX = spot.x + dx;
      const ownerY = spot.y + dy;
      const leash = leashPose(mood, phase / (Math.PI * 2), time);
      const clear = escapeCars(
        ownerX + fx * leash.forward - fy * leash.left,
        ownerY + fy * leash.forward + fx * leash.left,
        nearby,
        this.escaped,
      );
      this.world.keepOutside(clear.x, clear.y, DOG_WALL_RADIUS, clear);
      const x = clear.x;
      const y = clear.y;
      const breed = BREEDS[Math.floor(hash01(spot.id * 7 + 3) * 3)]!;
      const heading = excited ? Math.atan2(cab.y - y, cab.x - x) : facing + leash.turn;
      const pose: CritterPose = {
        x,
        y,
        lift: 0,
        heading,
        pitch: leash.sit * 0.5,
        gait: leash.gait,
      };
      const ground = this.ground.height(x, y);
      this.add(
        "dog",
        pose,
        ground,
        {
          ...STILL,
          ...this.stride("dog", leash.gait, time, phase),
          tailPhase: time * (excited ? 20 : 11) + phase,
          tailSwing: 0.6 * leash.wag,
          head: leash.sniff * -0.7 + (excited ? 0.25 : 0),
          sit: leash.sit,
        },
        { tint: breed.tint, scale: breed.scale, pivot: -0.2 },
      );
      this.lead(
        ownerX + fx * HAND.forward - fy * HAND.left,
        ownerY + fy * HAND.forward + fx * HAND.left,
        this.ground.height(ownerX, ownerY) + HAND.height,
        x + Math.cos(heading) * COLLAR.forward * breed.scale,
        y + Math.sin(heading) * COLLAR.forward * breed.scale,
        ground + COLLAR.height * breed.scale * (1 + leash.sit * 0.15),
      );
      if (excited && distance < BARK_RADIUS && hash01(spot.id * 5 + 1) < 0.6) {
        this.maybeBark(spot.id, time, distance);
      }
    }
  }

  private maybeBark(id: number, time: number, distance: number): void {
    if (!this.bark || time - this.lastBark < BARK_GLOBAL_GAP) return;
    if (time - (this.barked.get(id) ?? -Infinity) < BARK_GAP) return;
    this.barked.set(id, time);
    this.lastBark = time;
    this.bark(Math.max(0.15, 1 - distance / BARK_RADIUS));
  }

  private lead(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    if (this.leadCount * 6 >= this.leadPositions.array.length) return;
    const i = this.leadCount++ * 2;
    this.leadPositions.setXYZ(i, ax, az, -ay);
    this.leadPositions.setXYZ(i + 1, bx, bz, -by);
  }

  private drawBallGames(time: number, focus: Vec2): void {
    const games = nearest(
      this.games,
      (g) => g.from,
      focus[0],
      focus[1],
      this.budget.radius,
      this.budget.caps.ball,
    );
    for (const game of games) {
      const { dog, ball, carrying } = ballGame(game, time);
      const breed = BREEDS[game.id % BREEDS.length]!;
      const z = this.ground.height(dog.x, dog.y);
      this.add(
        "dog",
        dog,
        z,
        {
          ...STILL,
          ...this.stride("dog", dog.gait, time, game.id),
          tailPhase: time * 16 + game.id,
          tailSwing: 0.55,
          head: carrying ? 0.1 : 0,
        },
        { tint: breed.tint, scale: breed.scale },
      );
      const ballZ = this.ground.height(ball.x, ball.y);
      this.add(
        "ball",
        { x: ball.x, y: ball.y, lift: ball.lift, heading: time * 4, pitch: 0, gait: "still" },
        ballZ,
        STILL,
      );
    }
  }

  private drawCats(time: number, cab: Mover | undefined, focus: Vec2): void {
    const cats = nearest(
      this.cats,
      (c) => c.position,
      focus[0],
      focus[1],
      this.budget.radius,
      this.budget.caps.cat,
    );
    for (const cat of cats) {
      const [hx, hy] = cat.position;
      const id = 10_000 + cat.id;
      const flight = this.startles.flee(id, hx, hy, cab, time, 3.2);
      const x = hx + flight.dx;
      const y = hy + flight.dy;
      const moving = flight.gait !== "still";
      const away = Math.atan2(flight.dy, flight.dx);
      const heading = !moving ? cat.heading : flight.gait === "run" ? away : away + Math.PI;
      const sitting = flight.age === Infinity ? 1 : 0;
      const flick = Math.max(0, Math.sin(time * 0.7 + cat.id)) ** 6;
      this.add(
        "cat",
        { x, y, lift: 0, heading, pitch: sitting * 0.55, gait: flight.gait },
        this.ground.height(x, y),
        {
          ...STILL,
          ...this.stride("cat", flight.gait, time, cat.id),
          tailPhase: time * 9 + cat.id,
          tailSwing: 0.15 + 0.4 * flick,
          head: sitting * -0.35,
          sit: sitting,
        },
        { tint: CAT_COATS[cat.look % CAT_COATS.length], pivot: -0.15 },
      );
    }
  }

  private drawFoxes(time: number, cab: Mover | undefined, focus: Vec2): void {
    const placed = this.foxScratch;
    placed.length = 0;
    for (const fox of this.foxes) {
      placed.push({ fox, at: alongRoute(fox.route, fox.start + time * fox.speed) });
    }
    const shown = nearest(
      placed,
      (p) => [p.at.x, p.at.y],
      focus[0],
      focus[1],
      this.budget.radius,
      this.budget.caps.fox,
    );
    for (const { fox, at } of shown) {
      const flight = this.startles.flee(20_000 + fox.id, at.x, at.y, cab, time, 5);
      const x = at.x + flight.dx;
      const y = at.y + flight.dy;
      const heading = flight.gait === "run" ? Math.atan2(flight.dy, flight.dx) : at.heading;
      const gait: Gait = flight.gait === "run" ? "run" : "walk";
      this.add("fox", { x, y, lift: 0, heading, pitch: 0, gait }, this.ground.height(x, y), {
        ...STILL,
        ...this.stride("fox", gait, time, fox.id),
        tailPhase: time * 4 + fox.id,
        tailSwing: 0.15,
        head: -0.1,
      });
    }
  }

  private drawSquirrels(time: number, cab: Mover | undefined, focus: Vec2): void {
    const near = nearest(
      this.squirrels,
      (s) => s.tree,
      focus[0],
      focus[1],
      this.budget.radius,
      this.budget.caps.squirrel,
    );
    for (const squirrel of near) {
      let offset = this.squirrelOffsets.get(squirrel.id) ?? squirrel.id * 3.1;
      let pose = squirrelPose(squirrel, offset, time);
      if (pose.lift === 0 && startles(pose.x, pose.y, cab)) {
        offset = squirrelStartled(squirrel, offset, time);
        pose = squirrelPose(squirrel, offset, time);
      }
      this.squirrelOffsets.set(squirrel.id, offset);
      this.add("squirrel", pose, this.ground.height(pose.x, pose.y), {
        ...STILL,
        ...this.stride("squirrel", pose.gait, time, squirrel.id),
        tailPhase: time * 5 + squirrel.id,
        tailSwing: 0.2,
        head: pose.gait === "still" && pose.lift === 0 ? -0.3 : 0,
      });
    }
  }

  private drawPigeons(time: number, cab: Mover | undefined, focus: Vec2): void {
    const reach = this.budget.radius + ORBIT_REACH;
    const flocks = nearest(this.flocks, (f) => f.home, focus[0], focus[1], reach, Infinity);
    const layer = this.layer("pigeon");
    for (const flock of flocks) {
      const memory = stepFlock(this.flockMemory.get(flock.id) ?? GROUNDED, flock.home, cab, time);
      this.flockMemory.set(flock.id, memory);
      if (layer.full) continue;
      flock.spots.forEach((_, index) => {
        const bird = birdPose(flock, index, memory, time);
        const z = this.ground.height(bird.x, bird.y);
        this.add(
          "pigeon",
          { x: bird.x, y: bird.y, lift: bird.lift, heading: bird.heading, pitch: 0, gait: "still" },
          z,
          {
            ...STILL,
            head: bird.peck,
            wingPhase: time * 24 + index,
            wingSpread: bird.flying ? 1 : 0,
          },
        );
      });
    }
    for (const [id, memory] of this.flockMemory) {
      if (!memory.airborne && time - memory.since > 30) this.flockMemory.delete(id);
    }
  }

  private drawPaddlers(time: number, cab: Mover | undefined, focus: Vec2): void {
    this.duckScratch.length = 0;
    this.swanScratch.length = 0;
    for (const bird of this.paddlers) {
      const rate = bird.kind === "swan" ? 0.07 : 0.12;
      const angle = time * rate - bird.lag;
      const u = Math.cos(angle) * bird.radii[0];
      const v = Math.sin(angle) * bird.radii[1];
      const du = -Math.sin(angle) * bird.radii[0];
      const dv = Math.cos(angle) * bird.radii[1];
      const c = Math.cos(bird.axis);
      const s = Math.sin(bird.axis);
      const entry = {
        bird,
        x: bird.centre[0] + c * u - s * v,
        y: bird.centre[1] + s * u + c * v,
        heading: Math.atan2(s * du + c * dv, c * du - s * dv),
      };
      if (bird.kind === "swan") this.swanScratch.push(entry);
      else this.duckScratch.push(entry);
    }
    for (const [species, candidates] of [
      ["duck", this.duckScratch],
      ["swan", this.swanScratch],
    ] as const) {
      const shown = nearest(
        candidates,
        (p) => [p.x, p.y],
        focus[0],
        focus[1],
        this.budget.radius,
        this.budget.caps[species],
      );
      for (const { bird, x, y, heading } of shown) {
        const flight = this.startles.flee(30_000 + bird.id, x, y, cab, time, 3);
        const cycle = (time + bird.lag * 5) % 11;
        const dabble =
          species === "duck" && bird.size === 1 && cycle < 1.6
            ? Math.sin((Math.PI * cycle) / 1.6)
            : 0;
        const stretch = (time + bird.lag * 3) % 17 < 1;
        this.layer(species).push(
          this.place(
            x + flight.dx,
            y + flight.dy,
            bird.level + Math.sin(time * 2 + bird.lag) * 0.03,
            flight.gait === "run" ? Math.atan2(flight.dy, flight.dx) : heading,
            bird.size,
            -1.1 * dabble,
          ),
          {
            ...STILL,
            tailPhase: time * 6 + bird.lag,
            tailSwing: 0.25,
            head: species === "swan" ? 0.1 * Math.sin(time * 0.6 + bird.lag) : 0,
            wingPhase: time * 18,
            wingSpread: stretch || flight.gait === "run" ? 1 : 0,
          },
        );
      }
    }
  }

  private drawCavalry(time: number, cab: Mover | undefined, focus: Vec2): void {
    const riders = this.riderScratch;
    riders.length = 0;
    this.patrols.forEach((patrol, p) => {
      for (let k = 0; k < patrol.riders; k++) {
        const at = alongRoute(patrol.route, time * patrol.speed - k * patrol.spacing + p * 400);
        riders.push({ id: 40_000 + p * 100 + k, ...at, moving: true });
      }
    });
    for (const post of this.posts) {
      riders.push({
        id: 50_000 + post.id,
        x: post.position[0],
        y: post.position[1],
        heading: post.heading,
        moving: false,
      });
    }
    const shown = nearest(
      riders,
      (r) => [r.x, r.y],
      focus[0],
      focus[1],
      this.budget.radius,
      this.budget.caps.horse,
    );
    for (const rider of shown) {
      const flight = this.startles.flee(rider.id, rider.x, rider.y, cab, time, 0);
      const rear = flight.age === Infinity ? 0 : rearing(flight.age);
      const gait: Gait = rider.moving ? "walk" : "still";
      const toss = rider.moving ? 0 : Math.max(0, Math.sin(time * 0.9 + rider.id)) ** 8;
      this.add(
        "horse",
        { x: rider.x, y: rider.y, lift: 0, heading: rider.heading, pitch: rear * 0.35, gait },
        this.ground.height(rider.x, rider.y),
        {
          ...STILL,
          ...this.stride("horse", gait, time, rider.id),
          tailPhase: time * 1.6 + rider.id,
          tailSwing: 0.25,
          head: 0.08 * Math.sin(time * 3.4 + rider.id) + rear * 0.45 + toss * 0.3,
        },
        { pivot: -0.55 },
      );
    }
  }
}
