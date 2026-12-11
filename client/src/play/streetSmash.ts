import type { Object3D, Vector3 } from "three";
import {
  AD_FACES,
  AD_FRAMES,
  CARS,
  TRAFFIC_CONTACT_BODY,
  adSlotProp,
  trafficBodies,
  type AdSlot,
  type CarId,
  type SmashableKind,
} from "@taxiworld/shared";
import type { CrunchKind, Sound } from "../audio/sound.ts";
import { distanceCue } from "../audio/spatial.ts";
import type { Pose } from "../net/interpolation.ts";
import { ChunkPool } from "../render/chunks.ts";
import { DebrisPool } from "../render/debrisPool.ts";
import type { Smasher } from "../render/propHits.ts";
import {
  AD_BREAK_RECIPES,
  BREAK_RECIPES,
  SMASHABLE_BREAKS,
  ShatterClock,
  shatterAdChunks,
  shatterChunks,
  shatterSmashableChunks,
  type Chunk,
} from "../render/shatter.ts";
import type { StreetLife } from "../render/streetLife.ts";
import { isSolid } from "../render/vegetation.ts";
import type { CabEffects } from "../render/vfx/cabEffects.ts";
import { propHitKind, type BumpBody, type ComicWords } from "../render/vfx/comicWords.ts";

const DISTANT_CRUNCH_RANGE = 50;
const DISTANT_CRUNCH_MAX = 0.45;
const CRUNCH_COOLDOWN = 0.08;
const SMASH_SHAKE = 0.3;
const TRAFFIC_SPEED = 11;
const AD_CULPRIT_RANGE = 8;
const SHARD_CAPACITY = 160;
const DEBRIS_CAPACITY = 200;
export interface SmashingCab extends Smasher, BumpBody {
  midas?: boolean;
}

export interface MovingCab {
  net: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  heading: number;
  car: CarId;
  midas?: boolean;
}

export function smashersFrom(
  own: MovingCab | undefined,
  remotes: Iterable<MovingCab>,
  traffic: ReadonlyMap<number, Pose>,
  groundAt: (x: number, y: number) => number,
  knocked?: { has(id: number): boolean },
): SmashingCab[] {
  const cab = (moving: MovingCab, isOwn: boolean): SmashingCab => ({
    ...moving,
    source: moving.net,
    radius: CARS[moving.car].radius,
    body: CARS[moving.car],
    own: isOwn,
    traffic: false,
  });
  const smashers = [...remotes].map((remote) => cab(remote, false));
  if (own) smashers.push(cab(own, true));
  for (const [id, pose] of traffic) {
    smashers.push({
      source: -(id + 1),
      x: pose.x,
      y: pose.y,
      z: groundAt(pose.x, pose.y),
      vx: Math.cos(pose.heading) * TRAFFIC_SPEED,
      vy: Math.sin(pose.heading) * TRAFFIC_SPEED,
      heading: pose.heading,
      radius: TRAFFIC_CONTACT_BODY.heavy.radius,
      body: trafficBodies(id).heavy,
      own: false,
      traffic: true,
      knocked: knocked?.has(id) ?? false,
    });
  }
  return smashers;
}

export interface DebrisSink {
  readonly mesh: Object3D;
  readonly count: number;
  emit(chunks: readonly Chunk[], floor: number): void;
  update(dt: number): void;
  expire(): void;
  dispose(): void;
}

export interface StreetSmashDeps {
  streetLife: StreetLife;
  groundAt: (x: number, y: number) => number;
  sound: Sound;
  words: ComicWords;
  effects: () => CabEffects | undefined;
  shake: (amount: number) => void;
  onOwnSmash?: (at: { x: number; y: number; z: number }, heavy: boolean, time: number) => void;
  chunks?: DebrisSink;
  vfx: number;
  random?: () => number;
}

export class StreetSmash {
  readonly chunks: DebrisSink;
  readonly shards: ChunkPool;
  private readonly ownsChunks: boolean;
  private readonly clock = new ShatterClock();
  private readonly lastCrunch = new Map<CrunchKind, number>();
  private readonly bases: number[];
  private readonly random: () => number;

  constructor(private readonly deps: StreetSmashDeps) {
    this.random = deps.random ?? Math.random;
    const { streetLife, groundAt } = deps;
    this.bases = streetLife.items.map((item) => groundAt(item.position[0], item.position[1]));
    this.ownsChunks = deps.chunks === undefined;
    this.chunks =
      deps.chunks ?? new DebrisPool(deps.vfx, this.random, DEBRIS_CAPACITY, deps.groundAt);
    this.shards = new ChunkPool(
      deps.vfx,
      this.random,
      "slab",
      SHARD_CAPACITY,
      false,
      false,
      deps.groundAt,
    );
  }

  update(time: number, dt: number, cabs: readonly SmashingCab[], listener: Vector3): void {
    for (const cab of cabs) {
      const { grid } = this.deps.streetLife;
      for (const index of grid.hits(cab, (candidate) => this.clock.has(candidate))) {
        this.clock.break(index, time);
        this.shatter(index, cab, time, listener);
      }
    }
    const { growing, restored } = this.clock.tick(time);
    for (const { index, scale } of growing) {
      this.deps.streetLife.setGrowth(index, scale);
      this.deps.streetLife.setBroken(index, false);
    }
    for (const index of restored) this.deps.streetLife.setGrowth(index, 1);
    if (this.ownsChunks) this.chunks.update(dt);
    this.shards.update(dt);
  }

  get broken(): number {
    return this.clock.count;
  }

  reset(): void {
    for (const index of this.clock.clear()) {
      this.deps.streetLife.setGrowth(index, 1);
      this.deps.streetLife.setBroken(index, false);
    }
    this.lastCrunch.clear();
    this.chunks.expire();
    this.shards.expire();
  }

  dispose(): void {
    if (this.ownsChunks) this.chunks.dispose();
    this.shards.dispose();
  }

  shatterSlot(
    slot: AdSlot,
    smashers: readonly SmashingCab[],
    time: number,
    listener: Vector3,
  ): void {
    if (slot.kind === "wall") return;
    const { groundAt, vfx } = this.deps;
    const [x, y] = slot.position;
    const base = groundAt(x, y);
    const face = AD_FACES[slot.kind];
    const reach = AD_CULPRIT_RANGE + face.width / 2;
    const culprit = nearestSmasher(smashers, x, y, reach);
    const impact = { x, y, base, culprit, heading: slot.heading };
    const effects = this.deps.effects();
    const middle = base + face.elevation + face.height / 2;
    if (culprit?.midas) {
      effects?.moneyBurst(x, middle, -y, culprit);
    } else {
      for (const shard of shatterAdChunks(slot.kind, impact, vfx, this.random)) {
        this.shards.emit([shard], groundAt(shard.x, shard.y));
      }
      const { legs, setback } = AD_FRAMES[slot.kind];
      const cos = Math.cos(slot.heading);
      const sin = Math.sin(slot.heading);
      for (const along of legs) {
        const legX = x - cos * setback - sin * along;
        const legY = y - sin * setback + cos * along;
        effects?.debrisPuff(legX, groundAt(legX, legY) + 0.4, -legY, culprit);
      }
    }
    this.crunch(AD_BREAK_RECIPES[slot.kind].sound, culprit, x, y, listener, time);
    if (!culprit) return;
    if (culprit.own) {
      effects?.impactFlash?.(x, y, base + 0.8, "#fff0b3", 1.15);
      this.deps.onOwnSmash?.({ x, y, z: base + 0.8 }, true, time);
    }
    const seed = adSlotProp(slot.id);
    this.deps.words.hit(
      { kind: "smash", seed, source: culprit.source, own: culprit.own, x, y, z: middle },
      time,
    );
  }

  private shatter(index: number, cab: SmashingCab, time: number, listener: Vector3): void {
    const { streetLife, words, vfx } = this.deps;
    const item = streetLife.items[index]!;
    if (!isSolid(item.kind)) return;
    const [x, y] = item.position;
    const base = this.bases[index]!;
    const size = streetLife.sizeOf(index);
    streetLife.setBroken(index, true);
    if (cab.midas) {
      this.deps.effects()?.moneyBurst(x, base + 0.4, -y, cab);
    } else {
      const impact = { x, y, base, culprit: cab };
      this.chunks.emit(shatterChunks(item.kind, impact, vfx, this.random, size), base);
      this.deps.effects()?.debrisPuff(x, base + 0.4, -y, cab);
    }
    const sound = BREAK_RECIPES[item.kind].sound;
    const kind = propHitKind(item.kind);
    words.hit({ kind, seed: index, source: cab.source, own: cab.own, x, y, z: base }, time);
    if (cab.own) {
      const heavy = sound !== "foliage";
      this.deps
        .effects()
        ?.impactFlash?.(
          x,
          y,
          base + 0.35,
          sound === "glass" ? "#d6f4ff" : "#fff0b3",
          heavy ? 1.0 : 0.65,
        );
      this.deps.onOwnSmash?.({ x, y, z: base + 0.35 }, heavy, time);
    }
    this.crunch(sound, cab, x, y, listener, time);
  }

  shatterSmashable(
    kind: SmashableKind,
    at: Vector3,
    culprit: SmashingCab | undefined,
    listener?: Vector3,
    time = 0,
  ): void {
    if (culprit?.midas) {
      this.deps.effects()?.moneyBurst(at.x, at.y + 0.3, at.z, culprit);
    } else {
      const impact = { x: at.x, y: -at.z, base: at.y, culprit };
      const chunks = shatterSmashableChunks(kind, impact, this.deps.vfx, this.random);
      this.chunks.emit(chunks, at.y);
    }
    if (listener) this.crunch(SMASHABLE_BREAKS[kind].sound, culprit, at.x, -at.z, listener, time);
  }

  private crunch(
    sound: CrunchKind,
    cab: SmashingCab | undefined,
    x: number,
    y: number,
    listener: Vector3,
    time: number,
  ): void {
    if (cab?.own) this.deps.shake(SMASH_SHAKE);
    const previous = this.lastCrunch.get(sound) ?? -Infinity;
    if (time - previous < CRUNCH_COOLDOWN) return;
    this.lastCrunch.set(sound, time);
    if (cab?.own) {
      this.deps.sound.crunch(sound, 1);
      return;
    }
    const spatial = distanceCue(Math.hypot(listener.x - x, listener.z + y), DISTANT_CRUNCH_RANGE);
    if (spatial) this.deps.sound.crunch(sound, DISTANT_CRUNCH_MAX, spatial);
  }
}

export function nearestSmasher(
  cabs: readonly SmashingCab[],
  x: number,
  y: number,
  within: number,
): SmashingCab | undefined {
  let best: SmashingCab | undefined;
  let bestDistance = within;
  for (const cab of cabs) {
    const distance = Math.hypot(cab.x - x, cab.y - y);
    if (distance < bestDistance) {
      best = cab;
      bestDistance = distance;
    }
  }
  return best;
}
