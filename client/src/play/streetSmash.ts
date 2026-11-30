import type { Vector3 } from "three";
import { CARS, type CarId } from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import { ChunkPool } from "../render/chunks.ts";
import { PropGrid, type Smasher } from "../render/propHits.ts";
import { BREAK_RECIPES, ShatterClock, shatterChunks } from "../render/shatter.ts";
import type { StreetLife } from "../render/streetLife.ts";
import type { CabEffects } from "../render/vfx/cabEffects.ts";
import { propHitKind, type BumpBody, type ComicWords } from "../render/vfx/comicWords.ts";

const HEARD_WITHIN = 60;
const DISTANT_LEVEL = 0.35;
const SMASH_SHAKE = 0.3;
const TRAFFIC_RADIUS = 2.2;
const TRAFFIC_SPEED = 11;

export interface SmashingCab extends Smasher, BumpBody {}

export interface MovingCab {
  net: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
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
      radius: TRAFFIC_RADIUS,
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
  shake: (amount: number) => void;
  vfx: number;
  shadows: boolean;
}

export class StreetSmash {
  readonly chunks: ChunkPool;
  private readonly grid: PropGrid;
  private readonly clock = new ShatterClock();
  private readonly bases: number[];

  constructor(private readonly deps: StreetSmashDeps) {
    const { streetLife, groundAt } = deps;
    this.grid = new PropGrid(streetLife.items, groundAt);
    this.bases = streetLife.items.map((item) => groundAt(item.position[0], item.position[1]));
    this.chunks = new ChunkPool(deps.vfx, deps.shadows);
  }

  update(time: number, dt: number, cabs: readonly SmashingCab[], listener: Vector3): void {
    for (const cab of cabs) {
      for (const index of this.grid.hits(cab, (candidate) => this.clock.has(candidate))) {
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
    this.chunks.update(dt);
  }

  get broken(): number {
    return this.clock.count;
  }

  dispose(): void {
    this.chunks.dispose();
  }

  private shatter(index: number, cab: SmashingCab, time: number, listener: Vector3): void {
    const { streetLife, sound, words } = this.deps;
    const item = streetLife.items[index]!;
    const [x, y] = item.position;
    const base = this.bases[index]!;
    streetLife.setBroken(index, true);
    const impact = { x, y, base, vx: cab.vx, vy: cab.vy };
    this.chunks.emit(shatterChunks(item.kind, impact, this.deps.vfx, Math.random), base);
    this.deps.effects()?.debrisPuff(x, base + 0.4, -y);
    const recipe = BREAK_RECIPES[item.kind];
    const kind = propHitKind(item.kind);
    words.hit({ kind, seed: index, source: cab.source, own: cab.own, x, y, z: base }, time);
    if (cab.own) {
      sound.crunch(recipe.sound, 1);
      this.deps.shake(SMASH_SHAKE);
      return;
    }
    if (Math.hypot(listener.x - x, listener.z + y) < HEARD_WITHIN) {
      sound.crunch(recipe.sound, DISTANT_LEVEL);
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
