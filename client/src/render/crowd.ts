import type { Road, RoadKind } from "@taxiworld/shared";
import { JUNCTION_MARGIN, ZEBRA_LENGTH, findJunctions, hasZebra } from "./streetMarkings.ts";

export interface CrowdMember {
  id: number;
  variant: number;
  look: number;
  phase: number;
}

export interface CrowdSpot {
  id: number;
  x: number;
  y: number;
  z: number;
  segment: number;
  side: 1 | -1;
  band: number;
  s: number;
  members: readonly CrowdMember[];
}

export interface CrowdSite {
  isFree(x: number, y: number): boolean;
  isObstructed(x: number, y: number): boolean;
  onAsphalt(x: number, y: number): boolean;
  heightAt(x: number, y: number): number;
}

export interface CrowdOptions {
  spacing: number;
  cell: number;
  kerb: number;
  depth: number;
  density: number;
  share: number;
}

export interface PavementSegment {
  ax: number;
  ay: number;
  tx: number;
  ty: number;
  length: number;
  half: number;
  road: number;
  sidewalk: boolean;
  carriageway: boolean;
  weight: number;
  mouths: readonly number[];
}

export interface Lane {
  segment: number;
  side: 1 | -1;
  band: number;
  out: number;
  from: number;
  to: number;
  crossings: readonly number[];
}

export interface Point {
  x: number;
  y: number;
}

export type CrowdLod = "near" | "far";

export const CROWD_RADIUS = 100;
export const PEOPLE_LIMIT = 160;
export const STREET_SHARE = 0.9;
export const CROWD_LIMIT = Math.round(PEOPLE_LIMIT * STREET_SHARE);
export const LANE_CLEARANCE = 0.5;
export const FIGURE_SCALE = 1.15;
export const PASSENGER_HIP = 0.74;
export const PASSENGER_SHOULDER = 1.18;
export const PASSENGER_HEIGHT = 1.75;
const SEATED_DROP = 0.28;
export const SEATED_HIP = PASSENGER_HIP - SEATED_DROP;
export const SEATED_SHOULDER = PASSENGER_SHOULDER - SEATED_DROP;
export const SEATED_HEIGHT = PASSENGER_HEIGHT - SEATED_DROP;
export const FIGURE_HEIGHT = PASSENGER_HEIGHT * FIGURE_SCALE;
export const FIGURE_WIDTH = 0.6;
export const NEAR_DISTANCE = 45;
export const MEMBER_GAP = FIGURE_WIDTH * FIGURE_SCALE + 0.15;
export const CHAT_GAP = 1.25;
export const GROUP_HALF_WIDTH = MEMBER_GAP;
export const BAND_WIDTH = 0.5;

export const CROWD_OPTIONS: CrowdOptions = {
  spacing: 6,
  cell: 64,
  kerb: 0.9,
  depth: 3.5,
  density: 0.7,
  share: STREET_SHARE,
};
const VARIANT_SPAN = 1 << 16;
export const SIDEWALK_KINDS: ReadonlySet<RoadKind> = new Set(["major", "minor", "pedestrian"]);
const MAJOR_WEIGHT = 1.2;
const ROAD_CLEARANCE = 0.8;
const MEDIAN_MAX_GAP = 4;
const WALL_GAP = 0.6;
const SAMPLES_PER_SEGMENT = 50_000;
const SLOTS_PER_GROUP = 4;
const LANE_STEP = 1;
const MIN_LANE = 2;
const ZEBRA_CENTRE = JUNCTION_MARGIN + ZEBRA_LENGTH / 2;

export function hash01(value: number): number {
  let h = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function crowdMember(id: number): CrowdMember {
  return {
    id,
    variant: Math.floor(hash01(id * 7 + 1) * VARIANT_SPAN),
    look: Math.floor(hash01(id * 13 + 2) * 1024),
    phase: hash01(id * 3 + 5) * Math.PI * 2,
  };
}

export function leashed(spotId: number, rate: number): boolean {
  return hash01(spotId * 31 + 17) < rate;
}

export function crowdLod(distance: number, nearDistance = NEAR_DISTANCE): CrowdLod {
  return distance <= nearDistance ? "near" : "far";
}

function distanceToSegment(x: number, y: number, s: PavementSegment): number {
  const t = Math.min(s.length, Math.max(0, (x - s.ax) * s.tx + (y - s.ay) * s.ty));
  return Math.hypot(x - (s.ax + s.tx * t), y - (s.ay + s.ty * t));
}

function segmentGapVector(
  x: number,
  y: number,
  s: PavementSegment,
): { gap: number; nx: number; ny: number } | undefined {
  const proj = (x - s.ax) * s.tx + (y - s.ay) * s.ty;
  if (proj < -1 || proj > s.length + 1) return undefined;
  const t = Math.min(s.length, Math.max(0, proj));
  const dx = x - (s.ax + s.tx * t);
  const dy = y - (s.ay + s.ty * t);
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return undefined;
  return { gap: dist - s.half, nx: dx / dist, ny: dy / dist };
}

export class CrowdSpots {
  readonly options: CrowdOptions;
  private readonly segments: PavementSegment[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly spots = new Map<string, CrowdSpot[]>();
  private readonly lanes = new Map<number, Lane[]>();
  private readonly probe: Point = { x: 0, y: 0 };

  constructor(
    roads: readonly Road[],
    private readonly site: CrowdSite,
    options: Partial<CrowdOptions> = {},
  ) {
    this.options = { ...CROWD_OPTIONS, ...options };
    const junctions = findJunctions(roads);
    roads.forEach((road, roadIndex) => {
      const sidewalk = SIDEWALK_KINDS.has(road.kind) && !road.bridge;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, ay] = road.points[i - 1]!;
        const [bx, by] = road.points[i]!;
        const length = Math.hypot(bx - ax, by - ay);
        if (length === 0) continue;
        const mouths: number[] = [];
        const start = junctions.get(`${ax},${ay}`);
        const end = junctions.get(`${bx},${by}`);
        if (start && hasZebra(start)) mouths.push(start.clearance + ZEBRA_CENTRE);
        if (end && hasZebra(end)) mouths.push(length - end.clearance - ZEBRA_CENTRE);
        this.register({
          ax,
          ay,
          tx: (bx - ax) / length,
          ty: (by - ay) / length,
          length,
          half: road.width / 2,
          road: roadIndex,
          sidewalk,
          carriageway: road.kind !== "pedestrian" && !road.bridge,
          weight: road.kind === "major" ? MAJOR_WEIGHT : 1,
          mouths: mouths.filter((s) => s > 0 && s < length),
        });
      }
    });
  }

  segment(index: number): PavementSegment {
    return this.segments[index]!;
  }

  near(x: number, y: number, radius: number, limit: number): CrowdSpot[] {
    const { cell } = this.options;
    const found: { spot: CrowdSpot; distance: number }[] = [];
    for (let cx = Math.floor((x - radius) / cell); cx <= Math.floor((x + radius) / cell); cx++) {
      for (let cy = Math.floor((y - radius) / cell); cy <= Math.floor((y + radius) / cell); cy++) {
        for (const spot of this.cellSpots(cx, cy)) {
          const distance = Math.hypot(spot.x - x, spot.y - y);
          if (distance <= radius) found.push({ spot, distance });
        }
      }
    }
    found.sort((a, b) => a.distance - b.distance);
    const chosen: CrowdSpot[] = [];
    let people = 0;
    for (const { spot } of found) {
      if (people + spot.members.length > limit) break;
      people += spot.members.length;
      chosen.push(spot);
    }
    return chosen;
  }

  point(segment: number, s: number, offset: number, out: Point): Point {
    const seg = this.segments[segment]!;
    out.x = seg.ax + seg.tx * s - seg.ty * offset;
    out.y = seg.ay + seg.ty * s + seg.tx * offset;
    return out;
  }

  laneOut(segment: number, band: number): number {
    return this.segments[segment]!.half + this.options.kerb + band * BAND_WIDTH;
  }

  get bands(): number {
    return Math.floor(this.options.depth / BAND_WIDTH) + 1;
  }

  lane(segment: number, side: 1 | -1, band: number, s: number): Lane | undefined {
    const key = (segment * 64 + band) * 2 + (side > 0 ? 1 : 0);
    let runs = this.lanes.get(key);
    if (!runs) {
      runs = this.buildRuns(segment, side, band);
      this.lanes.set(key, runs);
      for (const run of runs) run.crossings = this.crossingsFor(run);
    }
    for (const run of runs) if (s >= run.from && s <= run.to) return run;
    return undefined;
  }

  crossable(lane: Lane, s: number): boolean {
    if (s < lane.from || s > lane.to) return false;
    const opposite = this.lane(lane.segment, lane.side === 1 ? -1 : 1, lane.band, s);
    if (!opposite) return false;
    const seg = this.segments[lane.segment]!;
    for (const along of [s - GROUP_HALF_WIDTH, s, s + GROUP_HALF_WIDTH]) {
      for (let offset = -lane.out; offset <= lane.out; offset += LANE_STEP) {
        const { x, y } = this.point(lane.segment, along, offset, this.probe);
        if (this.onRoad(x, y, seg.road) || this.site.isObstructed(x, y)) return false;
      }
    }
    return true;
  }

  onRoad(x: number, y: number, except = -1): boolean {
    const { cell } = this.options;
    const nearby = this.grid.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`);
    if (!nearby) return false;
    for (const index of nearby) {
      const segment = this.segments[index]!;
      if (segment.road === except) continue;
      if (distanceToSegment(x, y, segment) < segment.half + ROAD_CLEARANCE) return true;
    }
    return false;
  }

  private register(segment: PavementSegment): void {
    const index = this.segments.push(segment) - 1;
    const { cell, kerb, depth } = this.options;
    const reach = segment.half + kerb + depth + GROUP_HALF_WIDTH + ROAD_CLEARANCE;
    const bx = segment.ax + segment.tx * segment.length;
    const by = segment.ay + segment.ty * segment.length;
    const x0 = Math.floor((Math.min(segment.ax, bx) - reach) / cell);
    const x1 = Math.floor((Math.max(segment.ax, bx) + reach) / cell);
    const y0 = Math.floor((Math.min(segment.ay, by) - reach) / cell);
    const y1 = Math.floor((Math.max(segment.ay, by) + reach) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`;
        const list = this.grid.get(key);
        if (list) list.push(index);
        else this.grid.set(key, [index]);
      }
    }
  }

  private pinchedByRoad(segment: number, x: number, y: number): boolean {
    const seg = this.segments[segment]!;
    if (!seg.carriageway) return false;
    const here = segmentGapVector(x, y, seg);
    if (!here || here.gap < 0) return false;
    const { cell } = this.options;
    const nearby = this.grid.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`);
    if (!nearby) return false;
    for (const index of nearby) {
      const other = this.segments[index]!;
      if (!other.carriageway || other.road === seg.road) continue;
      if (Math.abs(seg.tx * other.tx + seg.ty * other.ty) <= 0.85) continue;
      const there = segmentGapVector(x, y, other);
      if (!there || there.gap < 0) continue;
      if (
        here.nx * there.nx + here.ny * there.ny < -0.5 &&
        here.gap + there.gap <= MEDIAN_MAX_GAP
      ) {
        return true;
      }
    }
    return false;
  }

  private walkable(segment: number, s: number, offset: number): boolean {
    const { x, y } = this.point(segment, s, offset, this.probe);
    return (
      !this.onRoad(x, y) &&
      !this.pinchedByRoad(segment, x, y) &&
      !this.site.onAsphalt(x, y) &&
      this.site.isFree(x, y) &&
      !this.site.isObstructed(x, y)
    );
  }

  private roomyBands(segment: number, side: 1 | -1, s: number): number {
    let band = 0;
    while (
      band < this.bands &&
      this.walkable(segment, s, side * (this.laneOut(segment, band) + WALL_GAP))
    ) {
      band++;
    }
    return Math.max(1, band);
  }

  private buildRuns(segment: number, side: 1 | -1, band: number): Lane[] {
    const seg = this.segments[segment]!;
    const out = this.laneOut(segment, band);
    const runs: Lane[] = [];
    let start: number | undefined;
    const steps = Math.floor(seg.length / LANE_STEP);
    for (let i = 0; i <= steps + 1; i++) {
      const s = i * LANE_STEP;
      const free = i <= steps && this.walkable(segment, s, side * out);
      if (free && start === undefined) start = s;
      if (free || start === undefined) continue;
      const end = s - LANE_STEP;
      if (
        end - start >= MIN_LANE + 2 * GROUP_HALF_WIDTH &&
        this.facesRoad(segment, side, out, (start + end) / 2)
      ) {
        runs.push({
          segment,
          side,
          band,
          out,
          from: start + GROUP_HALF_WIDTH,
          to: end - GROUP_HALF_WIDTH,
          crossings: [],
        });
      }
      start = undefined;
    }
    return runs;
  }

  private facesRoad(segment: number, side: 1 | -1, out: number, s: number): boolean {
    const edge = this.segments[segment]!.half + ROAD_CLEARANCE;
    for (let offset = edge; offset < out; offset += BAND_WIDTH) {
      this.point(segment, s, side * offset, this.probe);
      if (!this.site.isFree(this.probe.x, this.probe.y)) return false;
    }
    return true;
  }

  private crossingsFor(lane: Lane): number[] {
    return this.segments[lane.segment]!.mouths.filter((s) => this.crossable(lane, s));
  }

  private cellSpots(cx: number, cy: number): CrowdSpot[] {
    const key = `${cx},${cy}`;
    let spots = this.spots.get(key);
    if (!spots) {
      spots = this.sample(cx, cy, this.grid.get(key) ?? []);
      this.spots.set(key, spots);
    }
    return spots;
  }

  private sample(cx: number, cy: number, nearby: readonly number[]): CrowdSpot[] {
    const { cell, spacing, density, share } = this.options;
    const spots: CrowdSpot[] = [];
    for (const index of nearby) {
      const segment = this.segments[index]!;
      if (!segment.sidewalk) continue;
      const count = Math.floor(segment.length / spacing);
      const busy = 0.3 + 1.4 * hash01(index);
      for (let k = 0; k < count; k++) {
        for (const side of [1, -1] as const) {
          const group =
            (index * SAMPLES_PER_SEGMENT + k * 2 + (side > 0 ? 1 : 0)) * SLOTS_PER_GROUP;
          if (hash01(group) >= Math.min(1, density * busy * segment.weight) * share) continue;
          const s =
            ((k + 0.5) / count) * segment.length + (hash01(group + 1) - 0.5) * spacing * 0.6;
          const band = Math.floor(hash01(group + 2) * this.roomyBands(index, side, s));
          const centre = this.point(index, s, side * this.laneOut(index, band), { x: 0, y: 0 });
          if (Math.floor(centre.x / cell) !== cx || Math.floor(centre.y / cell) !== cy) continue;
          if (!this.lane(index, side, band, s)) continue;
          const size = groupSize(hash01(group + 3));
          spots.push({
            id: group,
            x: centre.x,
            y: centre.y,
            z: this.site.heightAt(centre.x, centre.y),
            segment: index,
            side,
            band,
            s,
            members: Array.from({ length: size }, (_, member) => crowdMember(group + member)),
          });
        }
      }
    }
    return spots;
  }
}

function groupSize(unit: number): number {
  return unit < 0.45 ? 1 : unit < 0.8 ? 2 : 3;
}
