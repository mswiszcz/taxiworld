import type { CityData, CoinSiteKind, ManualCoinSite, RampProp, Road, Vec2 } from "./city.ts";
import { COINS } from "./constants.ts";
import { insidePerimeter, isBlockade, nearBlockade } from "./perimeter.ts";
import type { CollisionWorld } from "./physics.ts";

export type { CoinSiteKind };

export interface CoinPoint {
  x: number;
  y: number;
  z: number;
}

export interface CoinSite {
  index: number;
  kind: CoinSiteKind;
  anchor: Vec2;
  heading: number;
  coins: CoinPoint[];
  reach: number;
}

export type CoinGround = Pick<
  CollisionWorld,
  "groundHeight" | "terrainHeight" | "isBlocked" | "isInWater"
>;

export type CoinCity = Pick<CityData, "roads" | "props" | "bounds"> &
  Partial<Pick<CityData, "coinSpawns">>;

interface Polyline {
  points: Vec2[];
  lengths: number[];
}

type SiteDraft = Omit<CoinSite, "index" | "reach">;

const TRAIL_KINDS: readonly Road["kind"][] = ["major", "minor"];
const COIN_CLEARANCE = 1;
const RING_CLEARANCE = 2;

export function coinInReach(
  car: { x: number; y: number; z: number },
  radius: number,
  coin: CoinPoint,
): boolean {
  const reach = radius + COINS.reach;
  const dx = coin.x - car.x;
  const dy = coin.y - car.y;
  if (dx * dx + dy * dy > reach * reach) return false;
  return Math.abs(car.z + COINS.bodyLift - coin.z) <= COINS.verticalReach;
}

export function coinPresent(mask: number, coin: number): boolean {
  return (mask & (1 << coin)) !== 0;
}

export function fullMask(site: Pick<CoinSite, "coins">): number {
  return (1 << site.coins.length) - 1;
}

export function coinSites(city: CoinCity, ground: CoinGround): CoinSite[] {
  const placer = new SitePlacer(ground, city);
  for (const spec of city.coinSpawns?.manual ?? []) {
    placer.addManual(manualCoinDraft(spec, ground));
  }
  if (city.coinSpawns?.mode === "manual") {
    return placer.sites;
  }
  for (const prop of city.props) if (prop.kind === "ramp") placer.add(rampRing(prop, ground));
  for (const road of city.roads) {
    if (road.bridge && road.kind !== "pedestrian") placer.add(bridgeRing(road, ground));
  }
  for (const kind of TRAIL_KINDS) {
    for (const road of city.roads) {
      if (road.kind !== kind || road.bridge) continue;
      for (const trail of roadTrails(road, ground)) placer.add(trail);
    }
  }
  return placer.sites;
}

class SitePlacer {
  readonly sites: CoinSite[] = [];
  private readonly cells = new Map<string, Vec2[]>();
  private readonly blockades: CityData["props"];

  constructor(
    private readonly ground: CoinGround,
    private readonly city: CoinCity,
  ) {
    this.blockades = city.props.filter(isBlockade);
  }

  addManual(draft: SiteDraft): void {
    const [ax, ay] = draft.anchor;
    const reach = Math.max(0, ...draft.coins.map((coin) => Math.hypot(coin.x - ax, coin.y - ay)));
    this.sites.push({ ...draft, index: this.sites.length, reach });
    const key = this.key(ax, ay);
    this.cells.set(key, [...(this.cells.get(key) ?? []), draft.anchor]);
  }

  add(draft: SiteDraft | null): void {
    if (!draft || this.excluded(draft.anchor) || !this.clear(draft) || this.crowded(draft.anchor)) {
      return;
    }
    this.addManual(draft);
  }

  private excluded([x, y]: Vec2): boolean {
    return (this.city.coinSpawns?.exclude ?? []).some(
      ({ position, radius }) => Math.hypot(x - position[0], y - position[1]) <= radius,
    );
  }

  private clear(draft: SiteDraft): boolean {
    const reachable = draft.coins.every(
      (coin) =>
        insidePerimeter(this.city.bounds, coin.x, coin.y, COIN_CLEARANCE) &&
        !nearBlockade(this.blockades, coin.x, coin.y),
    );
    if (!reachable) return false;
    const radius = draft.kind === "ramp" || draft.kind === "bridge" ? 0 : COIN_CLEARANCE;
    if (radius === 0) return true;
    return draft.coins.every(
      (coin) =>
        !this.ground.isBlocked(coin.x, coin.y, radius) && !this.ground.isInWater(coin.x, coin.y),
    );
  }

  private crowded([x, y]: Vec2): boolean {
    const cx = Math.floor(x / COINS.siteGap);
    const cy = Math.floor(y / COINS.siteGap);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const other of this.cells.get(`${cx + i}:${cy + j}`) ?? []) {
          if (Math.hypot(other[0] - x, other[1] - y) < COINS.siteGap) return true;
        }
      }
    }
    return false;
  }

  private key(x: number, y: number): string {
    return `${Math.floor(x / COINS.siteGap)}:${Math.floor(y / COINS.siteGap)}`;
  }
}

function rampRing(ramp: RampProp, ground: CoinGround): SiteDraft | null {
  const [px, py] = ramp.position;
  if (ramp.style === "bump") {
    if (ground.isBlocked(px, py, RING_CLEARANCE) || ground.isInWater(px, py)) return null;
    return ring("ramp", [px, py], ramp.heading, ground.groundHeight(px, py) + COINS.bridgeRingLift);
  }
  const cos = Math.cos(ramp.heading);
  const sin = Math.sin(ramp.heading);
  const lip = ramp.length / 2 - 0.1;
  const ahead = ramp.length / 2 + COINS.rampRingAhead;
  const cx = px + cos * ahead;
  const cy = py + sin * ahead;
  if (ground.isBlocked(cx, cy, RING_CLEARANCE)) return null;
  const lipHeight = ground.groundHeight(px + cos * lip, py + sin * lip);
  return ring("ramp", [cx, cy], ramp.heading, lipHeight + COINS.ringLift);
}

function bridgeRing(road: Road, ground: CoinGround): SiteDraft | null {
  const line = polyline(road.points);
  const total = line.lengths.at(-1)!;
  if (total < COINS.trailMargin) return null;
  const [x, y] = pointAt(line, total / 2);
  const [tx, ty] = tangentAt(line, total / 2);
  return ring(
    "bridge",
    [x, y],
    Math.atan2(ty, tx),
    ground.groundHeight(x, y) + COINS.bridgeRingLift,
  );
}

function manualCoinDraft(spec: ManualCoinSite, ground: CoinGround): SiteDraft {
  const [x, y] = spec.position;
  if (spec.shape === "ring") {
    const centreZ = ground.groundHeight(x, y) + (spec.lift ?? COINS.bridgeRingLift);
    return ring(
      spec.kind,
      [x, y],
      spec.heading,
      centreZ,
      spec.count ?? COINS.ringCoins,
      spec.radius ?? COINS.ringRadius,
    );
  }
  const count = spec.count ?? 5;
  const spacing = spec.spacing ?? COINS.spacing;
  const lift = spec.lift ?? COINS.hoverHeight;
  const cos = Math.cos(spec.heading);
  const sin = Math.sin(spec.heading);
  const coins: CoinPoint[] = [];
  for (let i = 0; i < count; i++) {
    const along = (i - (count - 1) / 2) * spacing;
    const cx = x + cos * along;
    const cy = y + sin * along;
    const z = ground.groundHeight(cx, cy, ground.terrainHeight(cx, cy)) + lift;
    coins.push({ x: cx, y: cy, z });
  }
  return { kind: spec.kind, anchor: [x, y], heading: spec.heading, coins };
}

function ring(
  kind: CoinSiteKind,
  anchor: Vec2,
  heading: number,
  centreZ: number,
  count: number = COINS.ringCoins,
  radius: number = COINS.ringRadius,
): SiteDraft {
  const lateralX = -Math.sin(heading);
  const lateralY = Math.cos(heading);
  const coins: CoinPoint[] = [];
  for (let k = 0; k < count; k++) {
    const angle = (k / count) * Math.PI * 2;
    const side = Math.cos(angle) * radius;
    coins.push({
      x: anchor[0] + lateralX * side,
      y: anchor[1] + lateralY * side,
      z: centreZ + Math.sin(angle) * radius,
    });
  }
  return { kind, anchor, heading, coins };
}

function roadTrails(road: Road, ground: CoinGround): SiteDraft[] {
  const line = polyline(road.points);
  if (line.points.length < 2) return [];
  const total = line.lengths.at(-1)!;
  const chunks = Math.max(1, Math.floor(total / COINS.trailEvery));
  const chunk = total / chunks;
  const fits = Math.floor((chunk - 2 * COINS.trailMargin) / COINS.spacing) + 1;
  if (fits < COINS.minTrail) return [];
  const drafts: SiteDraft[] = [];
  for (let j = 0; j < chunks; j++) {
    const centre = chunk * (j + 0.5);
    const [ax, ay] = pointAt(line, centre);
    const spread = COINS.maxTrail - COINS.minTrail + 1;
    const wanted = COINS.minTrail + Math.floor(unitHash(ax, ay, j) * spread);
    const count = Math.min(wanted, fits);
    const coins: CoinPoint[] = [];
    for (let i = 0; i < count; i++) {
      const [x, y] = pointAt(line, centre + (i - (count - 1) / 2) * COINS.spacing);
      const z = ground.groundHeight(x, y, ground.terrainHeight(x, y)) + COINS.hoverHeight;
      coins.push({ x, y, z });
    }
    const [tx, ty] = tangentAt(line, centre);
    drafts.push({
      kind: road.kind === "major" ? "major" : "minor",
      anchor: [ax, ay],
      heading: Math.atan2(ty, tx),
      coins,
    });
  }
  return drafts;
}

function polyline(raw: readonly Vec2[]): Polyline {
  const points = raw.filter(
    (point, i) => i === 0 || point[0] !== raw[i - 1]![0] || point[1] !== raw[i - 1]![1],
  );
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { points, lengths };
}

function segmentAt(line: Polyline, s: number): number {
  let i = 1;
  while (i < line.points.length - 1 && line.lengths[i]! < s) i++;
  return i;
}

function pointAt(line: Polyline, s: number): Vec2 {
  const i = segmentAt(line, s);
  const a = line.points[i - 1]!;
  const b = line.points[i]!;
  const start = line.lengths[i - 1]!;
  const span = line.lengths[i]! - start || 1;
  const t = Math.min(1, Math.max(0, (s - start) / span));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function tangentAt(line: Polyline, s: number): Vec2 {
  const i = segmentAt(line, s);
  const a = line.points[i - 1]!;
  const b = line.points[i]!;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

function unitHash(x: number, y: number, salt: number): number {
  let h = Math.imul(Math.round(x * 10) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul(Math.round(y * 10) + salt * 0x27d4eb2d, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
