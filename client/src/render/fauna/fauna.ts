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
  type Texture,
} from "three";
import type { CityData, CollisionWorld, Vec2 } from "@taxiworld/shared";
import { loadModel } from "../assets.ts";
import { WATER_LIFT } from "../cityGeometry.ts";
import { ContactShadows, type Footprint } from "../contactShadows.ts";
import { CROWD_RADIUS, FIGURE_SCALE, hash01 } from "../crowd.ts";
import {
  PUSH_RADIUS,
  carsNear,
  escapeCars,
  type Mood,
  type Mover,
  type Point,
} from "../crowdMood.ts";
import { loadPackAtlas } from "../packAtlas.ts";
import type { QualityProfile } from "../quality.ts";
import type { DrawnGround } from "../roadSink.ts";
import {
  clipStrideDistance,
  getAnimalClipBank,
  type AnimalClipBank,
  type AnimalClipName,
} from "./animalClips.ts";
import { AnimalLayer, STILL, animalMaterial, bakeAnimal, type Motion } from "./animalLayer.ts";
import { Startles, alongRoute, leashPose, type CritterPose } from "./behaviour.ts";
import { SPECIES, faunaBudget, nearest, type FaunaBudget, type Species } from "./budget.ts";
import { GROUNDED, birdPose, stepFlock, type FlockMemory, type FlockSpec } from "./flock.ts";
import {
  RoadIndex,
  cavalryPatrols,
  doorstepCats,
  foxRoutes,
  pigeonFlocks,
  sentries,
  waterBirds,
  type FaunaSite,
  type Paddler,
  type Patrol,
  type Percher,
  type Walker,
} from "./placement.ts";

export interface LeashOwner {
  id: number;
  phase: number;
  x: number;
  y: number;
  yaw: number;
  mood: Mood;
}

export interface FaunaOptions {
  city: CityData;
  world: CollisionWorld;
  ground: DrawnGround;
  owners: { readonly leashOwners: readonly LeashOwner[] };
  waterLevel: (polygon: Vec2[]) => number;
  quality: QualityProfile["name"];
  bark?: (volume: number) => void;
}

interface AnimState {
  clip: AnimalClipName;
  prevClip: AnimalClipName;
  clipTime: number;
  prevClipTime: number;
  blend: number;
  blendDuration: number;
  heading: number;
  roll: number;
  pitch: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  lastSeen: number;
}

const LOCOMOTION_CLIPS = new Set<AnimalClipName>(["walk", "trot", "run", "sniff"]);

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
const LEAD_REACH = 1.8;

const FOOTPRINTS: Record<Species, Footprint> = {
  dog: { length: 0.8, width: 0.4 },
  cat: { length: 0.55, width: 0.28 },
  fox: { length: 0.8, width: 0.35 },
  pigeon: { length: 0.35, width: 0.25 },
  duck: { length: 0.5, width: 0.3 },
  swan: { length: 0.9, width: 0.45 },
  horse: { length: 2, width: 0.8 },
};

function shortestAngleDiff(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class Fauna {
  readonly root = new Group();
  private readonly budget: FaunaBudget;
  private readonly world: CollisionWorld;
  private readonly ground: DrawnGround;
  private readonly bark: ((volume: number) => void) | undefined;
  private readonly owners: FaunaOptions["owners"];
  private readonly nearCars: Mover[] = [];
  private readonly escaped: Point = { x: 0, y: 0 };
  private readonly startles = new Startles();
  private readonly flocks: FlockSpec[];
  private readonly flockMemory = new Map<number, FlockMemory>();
  private readonly cats: Percher[];
  private readonly foxes: Walker[];
  private readonly paddlers: (Paddler & { level: number })[];
  private readonly patrols: Patrol[];
  private readonly posts: Percher[];
  private readonly barked = new Map<number, number>();
  private readonly animStates = new Map<number, AnimState>();
  private lastTime = -1;
  private lastBark = -Infinity;
  private readonly shadows: ContactShadows;
  private readonly leads: LineSegments;
  private readonly leadPositions: BufferAttribute;
  private leadCount = 0;
  private layers: Map<Species, AnimalLayer> | undefined;
  private clipBank: AnimalClipBank | undefined;
  private atlasTexture: Texture | null = null;
  private readonly materials: MeshStandardMaterial[] = [];
  private disposed = false;
  private readonly matrix = new Matrix4();
  private readonly pitchMatrix = new Matrix4();
  private readonly rollMatrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly motionScratch: Motion = { ...STILL };
  private readonly poseScratch: CritterPose = {
    x: 0,
    y: 0,
    lift: 0,
    heading: 0,
    pitch: 0,
    gait: "still",
  };
  private readonly footprintScratch: Footprint = { length: 0, width: 0 };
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
    this.owners = options.owners;
    this.flocks = pigeonFlocks(city, site, roads, density);
    this.cats = doorstepCats(city, site, roads, density);
    this.foxes = foxRoutes(city, site, density);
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

    const atlasQuality: Pick<QualityProfile, "packAtlas" | "anisotropy"> =
      options.quality === "low"
        ? { packAtlas: 512, anisotropy: 2 }
        : options.quality === "phone"
          ? { packAtlas: 1024, anisotropy: 4 }
          : { packAtlas: 1024, anisotropy: 16 };
    loadPackAtlas("animals", atlasQuality).then(
      (texture) => {
        if (this.disposed) return;
        this.atlasTexture = texture;
        for (const material of this.materials) {
          material.map = texture;
          material.needsUpdate = true;
        }
      },
      () => {},
    );

    loadModel("animals").then(
      (scene) => this.build(scene),
      (error: unknown) => console.warn('Model "animals" failed to load; no animals', error),
    );
  }

  update(time: number, cab: Mover | undefined, camera: Vector3, threats: readonly Mover[]): void {
    const layers = this.layers;
    if (!layers) return;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.2, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const focus: Vec2 = cab ? [cab.x, cab.y] : [camera.x, -camera.z];
    for (const layer of layers.values()) layer.begin();
    this.shadows.begin(camera);
    this.leadCount = 0;
    this.startles.prune(time);
    this.drawLeashDogs(time, dt, cab, threats);
    this.drawCats(time, dt, cab, focus);
    this.drawFoxes(time, dt, cab, focus);
    this.drawPigeons(time, dt, cab, focus);
    this.drawPaddlers(time, dt, cab, focus);
    this.drawCavalry(time, dt, cab, focus);
    for (const [id, state] of this.animStates) {
      if (state.lastSeen !== time) this.animStates.delete(id);
    }
    for (const layer of layers.values()) layer.end();
    this.shadows.end();
    this.leads.geometry.setDrawRange(0, this.leadCount * 2);
    if (this.leadCount > 0) {
      this.leadPositions.clearUpdateRanges();
      this.leadPositions.addUpdateRange(0, this.leadCount * 6);
      this.leadPositions.needsUpdate = true;
    }
    this.leads.visible = this.leadCount > 0;
  }

  dispose(): void {
    this.disposed = true;
    for (const layer of this.layers?.values() ?? []) layer.dispose();
    for (const material of this.materials) material.dispose();
    this.atlasTexture = null;
    this.clipBank = undefined;
    this.animStates.clear();
    this.shadows.dispose();
    this.leads.geometry.dispose();
    (this.leads.material as LineBasicMaterial).dispose();
    this.root.clear();
  }

  private build(scene: Object3D): void {
    if (this.disposed) return;
    this.clipBank = getAnimalClipBank();
    this.layers = new Map(
      SPECIES.map((species) => {
        const material = animalMaterial(this.atlasTexture, this.clipBank!.texture);
        this.materials.push(material);
        const node = scene.getObjectByName(species);
        const geometry = node ? bakeAnimal(node, species) : bakeAnimal(new Group(), species);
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
    roll = 0,
  ): Matrix4 {
    this.position.set(x, z, -y);
    this.rotation.setFromAxisAngle(UP, heading);
    this.matrix.compose(this.position, this.rotation, this.scale.setScalar(scale));
    if (pitch !== 0) {
      this.pitchMatrix.makeRotationZ(pitch);
      this.matrix.multiply(this.pitchMatrix);
    }
    if (roll !== 0) {
      this.rollMatrix.makeRotationX(roll);
      this.matrix.multiply(this.rollMatrix);
    }
    return this.matrix;
  }

  private sampleMotion(
    id: number,
    species: Species,
    clip: AnimalClipName,
    x: number,
    y: number,
    z: number,
    heading: number,
    time: number,
    dt: number,
    targetPitch = 0,
    targetRoll = 0,
    oneShotPhase?: number,
  ): { motion: Motion; heading: number; pitch: number; roll: number } {
    const bank = this.clipBank!;
    const spec = bank.clip(species, clip);
    let state = this.animStates.get(id);
    const seed = hash01(id * 11 + 3) * spec.duration;
    const isSnap = dt <= 0 || dt >= 0.2;

    if (!state) {
      state = {
        clip,
        prevClip: clip,
        clipTime: oneShotPhase !== undefined ? oneShotPhase * spec.duration : seed,
        prevClipTime: seed,
        blend: 1,
        blendDuration: 0.28,
        heading,
        roll: targetRoll,
        pitch: targetPitch,
        lastX: x,
        lastY: y,
        lastZ: z,
        lastSeen: time,
      };
      this.animStates.set(id, state);
    } else {
      const ds = Math.hypot(x - state.lastX, y - state.lastY);
      const teleport = ds > 6 || isSnap;
      if (state.clip !== clip) {
        if (teleport) {
          state.clip = clip;
          state.prevClip = clip;
          state.blend = 1;
          state.clipTime = oneShotPhase !== undefined ? oneShotPhase * spec.duration : seed;
        } else {
          state.prevClip = state.clip;
          state.prevClipTime = state.clipTime;
          state.clip = clip;
          state.blend = 0;
          state.blendDuration = clip === "run" || clip === "rear" || clip === "fly" ? 0.22 : 0.32;
          if (!spec.loop) {
            state.clipTime = oneShotPhase !== undefined ? oneShotPhase * spec.duration : 0;
          }
        }
      }

      if (oneShotPhase !== undefined && !spec.loop) {
        state.clipTime = oneShotPhase * spec.duration;
      } else if (LOCOMOTION_CLIPS.has(clip)) {
        const stride = Math.max(0.1, clipStrideDistance(species, clip));
        if (ds > 1e-4 && !teleport) {
          state.clipTime += spec.duration * (ds / stride);
        } else {
          state.clipTime += dt * (clip === "run" ? 1.1 : 0.8);
        }
      } else {
        state.clipTime += dt;
      }

      if (state.blend < 1) {
        state.prevClipTime += dt;
        state.blend = Math.min(1, state.blend + dt / Math.max(0.05, state.blendDuration));
      }

      if (teleport) {
        state.heading = heading;
        state.pitch = targetPitch;
        state.roll = targetRoll;
      } else {
        const turnAlpha = 1 - Math.exp(-10 * dt);
        state.heading += shortestAngleDiff(state.heading, heading) * turnAlpha;
        const tiltAlpha = 1 - Math.exp(-8 * dt);
        state.pitch += (targetPitch - state.pitch) * tiltAlpha;
        state.roll += (targetRoll - state.roll) * tiltAlpha;
      }
      state.lastX = x;
      state.lastY = y;
      state.lastZ = z;
      state.lastSeen = time;
    }

    const cur =
      oneShotPhase !== undefined && !spec.loop
        ? bank.sampleNormalized(species, state.clip, oneShotPhase)
        : bank.sample(species, state.clip, state.clipTime);
    const motion = this.motionScratch;
    if (state.blend < 1 && state.prevClip !== state.clip) {
      const prev = bank.sample(species, state.prevClip, state.prevClipTime);
      // Shaders blend `mix(base=motion, target=pose, motion.w)`: keep previous in A, current in B.
      motion.rowA0 = prev.row0;
      motion.rowA1 = prev.row1;
      motion.fracA = prev.frac;
      motion.blend = state.blend;
      motion.rowB0 = cur.row0;
      motion.rowB1 = cur.row1;
      motion.fracB = cur.frac;
    } else {
      motion.rowA0 = cur.row0;
      motion.rowA1 = cur.row1;
      motion.fracA = cur.frac;
      motion.blend = 0;
      motion.rowB0 = cur.row0;
      motion.rowB1 = cur.row1;
      motion.fracB = cur.frac;
    }
    return { motion, heading: state.heading, pitch: state.pitch, roll: state.roll };
  }

  private add(
    species: Species,
    pose: CritterPose,
    z: number,
    motion: Motion,
    tint?: string,
    scale = 1,
    roll = 0,
  ): void {
    const layer = this.layer(species);
    if (layer.full) return;
    layer.push(
      this.place(pose.x, pose.y, z + pose.lift, pose.heading, scale, pose.pitch, roll),
      motion,
      tint,
    );
    if (pose.lift < 0.5) {
      const footprint = FOOTPRINTS[species];
      this.footprintScratch.length = footprint.length * scale;
      this.footprintScratch.width = footprint.width * scale;
      this.shadows.push(pose.x, pose.y, z + pose.lift, pose.heading, this.footprintScratch);
    }
  }

  private drawLeashDogs(
    time: number,
    dt: number,
    cab: Mover | undefined,
    threats: readonly Mover[],
  ): void {
    if (!cab) return;
    const radius = Math.min(CROWD_RADIUS, this.budget.radius);
    const nearby = carsNear(cab.x, cab.y, CROWD_RADIUS + PUSH_RADIUS, threats, this.nearCars);
    const idling = Math.hypot(cab.vx, cab.vy) < EXCITE_SPEED;
    for (const owner of this.owners.leashOwners) {
      const { id, phase, mood } = owner;
      const distance = Math.hypot(owner.x - cab.x, owner.y - cab.y);
      if (distance > radius || this.layer("dog").full) continue;
      const excited = mood === "idle" && idling && distance < EXCITE_RADIUS;
      const fx = Math.cos(owner.yaw);
      const fy = Math.sin(owner.yaw);
      const handX = owner.x + fx * HAND.forward - fy * HAND.left;
      const handY = owner.y + fy * HAND.forward + fx * HAND.left;
      const leash = leashPose(mood, phase / (Math.PI * 2), time);
      const clear = escapeCars(
        owner.x + fx * leash.forward - fy * leash.left,
        owner.y + fy * leash.forward + fx * leash.left,
        nearby,
        this.escaped,
      );
      this.world.keepOutside(clear.x, clear.y, DOG_WALL_RADIUS, clear);
      const slack = Math.hypot(clear.x - handX, clear.y - handY);
      const pull = slack > LEAD_REACH ? LEAD_REACH / slack : 1;
      const x = handX + (clear.x - handX) * pull;
      const y = handY + (clear.y - handY) * pull;
      const breed = BREEDS[Math.floor(hash01(id * 7 + 3) * 3)]!;
      const heading = excited ? Math.atan2(cab.y - y, cab.x - x) : owner.yaw + leash.turn;
      const clip: AnimalClipName =
        leash.gait === "run"
          ? "run"
          : leash.gait === "walk"
            ? leash.sniff > 0.5
              ? "sniff"
              : "walk"
            : leash.sit > 0.5 && !excited
              ? "sit"
              : excited || leash.wag >= 0.9
                ? "excited"
                : "idle";
      const ground = this.ground.height(x, y);
      const sampled = this.sampleMotion(id, "dog", clip, x, y, ground, heading, time, dt);
      const pose = this.poseScratch;
      pose.x = x;
      pose.y = y;
      pose.lift = 0;
      pose.heading = sampled.heading;
      pose.pitch = 0;
      pose.gait = leash.gait;
      this.add("dog", pose, ground, sampled.motion, breed.tint, breed.scale);
      const sitDrop = clip === "sit" ? 0.1 : 0;
      this.lead(
        handX,
        handY,
        this.ground.height(owner.x, owner.y) + HAND.height,
        x + Math.cos(sampled.heading) * COLLAR.forward * breed.scale,
        y + Math.sin(sampled.heading) * COLLAR.forward * breed.scale,
        ground + COLLAR.height * breed.scale * (1 - sitDrop),
      );
      if (excited && distance < BARK_RADIUS && hash01(id * 5 + 1) < 0.6) {
        this.maybeBark(id, time, distance);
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

  private drawCats(time: number, dt: number, cab: Mover | undefined, focus: Vec2): void {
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
      const clip: AnimalClipName =
        flight.gait === "run" ? "run" : flight.gait === "walk" ? "walk" : "sit";
      const ground = this.ground.height(x, y);
      const sampled = this.sampleMotion(id, "cat", clip, x, y, ground, heading, time, dt);
      const pose = this.poseScratch;
      pose.x = x;
      pose.y = y;
      pose.lift = 0;
      pose.heading = sampled.heading;
      pose.pitch = 0;
      pose.gait = flight.gait;
      this.add("cat", pose, ground, sampled.motion, CAT_COATS[cat.look % CAT_COATS.length]);
    }
  }

  private drawFoxes(time: number, dt: number, cab: Mover | undefined, focus: Vec2): void {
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
      const id = 20_000 + fox.id;
      const flight = this.startles.flee(id, at.x, at.y, cab, time, 5);
      const x = at.x + flight.dx;
      const y = at.y + flight.dy;
      const heading = flight.gait === "run" ? Math.atan2(flight.dy, flight.dx) : at.heading;
      const clip: AnimalClipName = flight.gait === "run" ? "run" : "walk";
      const ground = this.ground.height(x, y);
      const sampled = this.sampleMotion(id, "fox", clip, x, y, ground, heading, time, dt);
      const pose = this.poseScratch;
      pose.x = x;
      pose.y = y;
      pose.lift = 0;
      pose.heading = sampled.heading;
      pose.pitch = 0;
      pose.gait = clip;
      this.add("fox", pose, ground, sampled.motion);
    }
  }

  private drawPigeons(time: number, dt: number, cab: Mover | undefined, focus: Vec2): void {
    const reach = this.budget.radius + ORBIT_REACH;
    const flocks = nearest(this.flocks, (f) => f.home, focus[0], focus[1], reach, Infinity);
    const layer = this.layer("pigeon");
    for (const flock of flocks) {
      const memory = stepFlock(this.flockMemory.get(flock.id) ?? GROUNDED, flock.home, cab, time);
      this.flockMemory.set(flock.id, memory);
      if (layer.full) continue;
      for (let index = 0; index < flock.spots.length; index++) {
        const id = 300_000 + flock.id * 100 + index;
        const bird = birdPose(flock, index, memory, time);
        const ground = this.ground.height(bird.x, bird.y);
        const alt = ground + bird.lift;
        const prev = this.animStates.get(id);
        let targetPitch = 0;
        let targetRoll = 0;
        let clip: AnimalClipName;
        if (bird.flying) {
          const cruise = memory.airborne && time - memory.since > 1.3;
          const glideCycle = (time + index * 0.7) % 3.4;
          clip = cruise && glideCycle > 2.4 ? "glide" : "fly";
          if (prev && dt > 0 && dt < 0.2) {
            const dyaw = shortestAngleDiff(prev.heading, bird.heading);
            targetRoll = clamp((-dyaw / Math.max(dt, 0.016)) * 0.28, -0.48, 0.48);
            const ds = Math.hypot(bird.x - prev.lastX, bird.y - prev.lastY);
            targetPitch = clamp(((alt - prev.lastZ) / Math.max(ds, 0.05)) * 0.55, -0.4, 0.55);
          }
        } else {
          const cycle = (time * 0.65 + index * 1.13) % 5;
          clip = bird.peck < -0.05 || cycle < 1.6 ? "peck" : cycle < 3.4 ? "walk" : "idle";
        }
        const sampled = this.sampleMotion(
          id,
          "pigeon",
          clip,
          bird.x,
          bird.y,
          alt,
          bird.heading,
          time,
          dt,
          targetPitch,
          targetRoll,
        );
        const pose = this.poseScratch;
        pose.x = bird.x;
        pose.y = bird.y;
        pose.lift = bird.lift;
        pose.heading = sampled.heading;
        pose.pitch = sampled.pitch;
        pose.gait = "still";
        this.add("pigeon", pose, ground, sampled.motion, undefined, 1, sampled.roll);
      }
    }
    for (const [id, memory] of this.flockMemory) {
      if (!memory.airborne && time - memory.since > 30) this.flockMemory.delete(id);
    }
  }

  private drawPaddlers(time: number, dt: number, cab: Mover | undefined, focus: Vec2): void {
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
        const id = 30_000 + bird.id;
        const flight = this.startles.flee(id, x, y, cab, time, 3);
        const cycle = (time + bird.lag * 5) % 11;
        const isDabble = species === "duck" && bird.size === 1 && cycle < 1.6;
        const stretch = (time + bird.lag * 3) % 17 < 1;
        const px = x + flight.dx;
        const py = y + flight.dy;
        const pz = bird.level + Math.sin(time * 2 + bird.lag) * 0.025;
        const desiredHeading = flight.gait === "run" ? Math.atan2(flight.dy, flight.dx) : heading;
        const clip: AnimalClipName =
          stretch || flight.gait === "run" ? "fly" : isDabble ? "dabble" : "idle";
        const oneShot = clip === "dabble" ? cycle / 1.6 : undefined;
        const sampled = this.sampleMotion(
          id,
          species,
          clip,
          px,
          py,
          pz,
          desiredHeading,
          time,
          dt,
          0,
          0,
          oneShot,
        );
        this.layer(species).push(
          this.place(px, py, pz, sampled.heading, bird.size, sampled.pitch, sampled.roll),
          sampled.motion,
        );
      }
    }
  }

  private drawCavalry(time: number, dt: number, cab: Mover | undefined, focus: Vec2): void {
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
      const isRear = flight.age < 1.4;
      const ground = this.ground.height(rider.x, rider.y);
      const clip: AnimalClipName = isRear ? "rear" : rider.moving ? "walk" : "idle";
      const oneShot = isRear ? flight.age / 1.4 : undefined;
      const sampled = this.sampleMotion(
        rider.id,
        "horse",
        clip,
        rider.x,
        rider.y,
        ground,
        rider.heading,
        time,
        dt,
        0,
        0,
        oneShot,
      );
      const pose = this.poseScratch;
      pose.x = rider.x;
      pose.y = rider.y;
      pose.lift = 0;
      pose.heading = sampled.heading;
      pose.pitch = 0;
      pose.gait = rider.moving ? "walk" : "still";
      this.add("horse", pose, ground, sampled.motion, undefined, 1, sampled.roll);
    }
  }
}
