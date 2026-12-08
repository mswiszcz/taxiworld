import type { ColorRepresentation, Vector3 } from "three";
import {
  AD_FACES,
  AD_FRAMES,
  CARS,
  TRAFFIC_CONTACT_BODY,
  adSlotProp,
  trafficBodies,
  type AdSlot,
  type CarId,
} from "@taxiworld/shared";
import type { CrunchKind, Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import { ChunkPool } from "../render/chunks.ts";
import { PROP_BODIES, type Smasher } from "../render/propHits.ts";
import { MOMENTUM_GAIN, type Carry, type Particles } from "../render/particles.ts";
import {
  AD_BREAK_RECIPES,
  BREAK_RECIPES,
  ShatterClock,
  chunkCount,
  debrisColors,
  shatterAdChunks,
  shatterChunks,
  type AdBreakKind,
} from "../render/shatter.ts";
import type { StreetLife } from "../render/streetLife.ts";
import { isSolid } from "../render/vegetation.ts";
import type { CabEffects, Momentum } from "../render/vfx/cabEffects.ts";
import { propHitKind, type BumpBody, type ComicWords } from "../render/vfx/comicWords.ts";

const HEARD_WITHIN = 60;
const DISTANT_LEVEL = 0.35;
const SMASH_SHAKE = 0.3;
const TRAFFIC_SPEED = 11;
const AD_CULPRIT_RANGE = 8;
const SHARD_CAPACITY = 128;
const AD_BURST: Record<AdBreakKind, { count: number; spread: number }> = {
  billboard: { count: 90, spread: 13 },
  post: { count: 30, spread: 8 },
};
const AD_BURST_LIFE = 1.3;
const PROP_BURST = { spread: 6, life: 1.1 };
const PROP_BURST_CEILING = 2;

export const CRASH_DRAG = 1;
const SPREAD_SHARE = 0.3;

export interface DebrisBurst {
  count: number;
  spread: number;
  life: number;
  colors: readonly ColorRepresentation[];
}

export function crashCarry(body: Momentum | undefined): Carry {
  return {
    vx: (body?.vx ?? 0) * MOMENTUM_GAIN,
    vz: -(body?.vy ?? 0) * MOMENTUM_GAIN,
    drag: CRASH_DRAG,
  };
}

export function debrisBurst(
  particles: Particles,
  at: { x: number; y: number; z: number },
  { count, spread, life, colors }: DebrisBurst,
  body: Momentum | undefined,
): void {
  const pace = Math.max(spread, Math.hypot(body?.vx ?? 0, body?.vy ?? 0) * SPREAD_SHARE);
  particles.burst(at.x, at.y, at.z, count, colors, pace, life, 1, crashCarry(body));
}

export interface SmashingCab extends Smasher, BumpBody {}

export interface MovingCab {
  net: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  heading: number;
  car: CarId;
}

export function smashersFrom(
  own: MovingCab | undefined,
  remotes: Iterable<MovingCab>,
  traffic: ReadonlyMap<number, Pose>,
  groundAt: (x: number, y: number) => number,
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
    });
  }
  return smashers;
}

export interface StreetSmashDeps {
  streetLife: StreetLife;
  groundAt: (x: number, y: number) => number;
  sound: Sound;
  words: ComicWords;
  effects: () => CabEffects | undefined;
  particles: Particles;
  shake: (amount: number) => void;
  chunks: ChunkPool;
  vfx: number;
  random?: () => number;
}

export class StreetSmash {
  readonly shards: ChunkPool;
  private readonly clock = new ShatterClock();
  private readonly bases: number[];
  private readonly random: () => number;

  constructor(private readonly deps: StreetSmashDeps) {
    this.random = deps.random ?? Math.random;
    const { streetLife, groundAt } = deps;
    this.bases = streetLife.items.map((item) => groundAt(item.position[0], item.position[1]));
    this.shards = new ChunkPool(deps.vfx, this.random, "slab", SHARD_CAPACITY);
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
    this.deps.chunks.expire();
    this.shards.expire();
  }

  dispose(): void {
    this.shards.dispose();
  }

  shatterSlot(
    slot: AdSlot,
    smashers: readonly SmashingCab[],
    time: number,
    listener: Vector3,
  ): void {
    if (slot.kind === "wall") return;
    const { groundAt, particles, vfx } = this.deps;
    const [x, y] = slot.position;
    const base = groundAt(x, y);
    const face = AD_FACES[slot.kind];
    const reach = AD_CULPRIT_RANGE + face.width / 2;
    const culprit = nearestSmasher(smashers, x, y, reach);
    const impact = {
      x,
      y,
      base,
      vx: culprit?.vx ?? 0,
      vy: culprit?.vy ?? 0,
      heading: slot.heading,
    };
    for (const shard of shatterAdChunks(slot.kind, impact, vfx, this.random)) {
      this.shards.emit([shard], groundAt(shard.x, shard.y));
    }
    const burst = AD_BURST[slot.kind];
    const middle = base + face.elevation + face.height / 2;
    debrisBurst(
      particles,
      { x, y: middle, z: -y },
      {
        count: Math.ceil(burst.count * vfx),
        spread: burst.spread,
        life: AD_BURST_LIFE,
        colors: debrisColors(AD_BREAK_RECIPES[slot.kind].parts),
      },
      culprit,
    );
    const effects = this.deps.effects();
    const { legs, setback } = AD_FRAMES[slot.kind];
    const cos = Math.cos(slot.heading);
    const sin = Math.sin(slot.heading);
    for (const along of legs) {
      const legX = x - cos * setback - sin * along;
      const legY = y - sin * setback + cos * along;
      effects?.debrisPuff(legX, groundAt(legX, legY) + 0.4, -legY, culprit);
    }
    this.crunch(AD_BREAK_RECIPES[slot.kind].sound, culprit, x, y, listener);
    if (!culprit) return;
    const seed = adSlotProp(slot.id);
    this.deps.words.hit(
      { kind: "smash", seed, source: culprit.source, own: culprit.own, x, y, z: middle },
      time,
    );
  }

  private shatter(index: number, cab: SmashingCab, time: number, listener: Vector3): void {
    const { streetLife, words, particles, vfx } = this.deps;
    const item = streetLife.items[index]!;
    if (!isSolid(item.kind)) return;
    const [x, y] = item.position;
    const base = this.bases[index]!;
    const size = streetLife.sizeOf(index);
    streetLife.setBroken(index, true);
    const impact = { x, y, base, vx: cab.vx, vy: cab.vy };
    this.deps.chunks.emit(shatterChunks(item.kind, impact, vfx, this.random, size), base);
    const middle = Math.min((PROP_BODIES[item.kind].height * size) / 2, PROP_BURST_CEILING);
    debrisBurst(
      particles,
      { x, y: base + middle, z: -y },
      {
        ...PROP_BURST,
        count: chunkCount(item.kind, vfx),
        colors: debrisColors(BREAK_RECIPES[item.kind].parts),
      },
      cab,
    );
    this.deps.effects()?.debrisPuff(x, base + 0.4, -y, cab);
    const kind = propHitKind(item.kind);
    words.hit({ kind, seed: index, source: cab.source, own: cab.own, x, y, z: base }, time);
    this.crunch(BREAK_RECIPES[item.kind].sound, cab, x, y, listener);
  }

  private crunch(
    sound: CrunchKind,
    cab: SmashingCab | undefined,
    x: number,
    y: number,
    listener: Vector3,
  ): void {
    if (cab?.own) {
      this.deps.sound.crunch(sound, 1);
      this.deps.shake(SMASH_SHAKE);
      return;
    }
    if (Math.hypot(listener.x - x, listener.z + y) < HEARD_WITHIN) {
      this.deps.sound.crunch(sound, DISTANT_LEVEL);
    }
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
