import type { Road, RoadKind } from "@taxiworld/shared";

export interface CrowdSpot {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  variant: number;
  look: number;
  phase: number;
}

export interface CrowdSite {
  isFree(x: number, y: number): boolean;
  heightAt(x: number, y: number): number;
}

export interface CrowdOptions {
  spacing: number;
  cell: number;
  kerb: number;
  depth: number;
  density: number;
  variants: number;
}

export type CrowdLod = "near" | "far";

export const NEAR_DISTANCE = 45;

const DEFAULTS: CrowdOptions = {
  spacing: 6,
  cell: 64,
  kerb: 1.6,
  depth: 3.5,
  density: 0.7,
  variants: 6,
};
const SIDEWALK_KINDS: ReadonlySet<RoadKind> = new Set(["major", "minor", "pedestrian"]);
const ROAD_CLEARANCE = 0.8;
const SAMPLES_PER_SEGMENT = 50_000;
const SLOTS_PER_GROUP = 4;
const GROUP_RADIUS = 0.65;
const FACING_ROAD = 0.3;

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
  sidewalk: boolean;
}

export function hash01(value: number): number {
  let h = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function crowdLod(distance: number): CrowdLod {
  return distance <= NEAR_DISTANCE ? "near" : "far";
}

function distanceToSegment(x: number, y: number, s: Segment): number {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const lengthSq = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (y - s.ay) * dy) / lengthSq));
  return Math.hypot(x - (s.ax + dx * t), y - (s.ay + dy * t));
}

export class CrowdSpots {
  private readonly options: CrowdOptions;
  private readonly segments: Segment[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly spots = new Map<string, CrowdSpot[]>();

  constructor(
    roads: readonly Road[],
    private readonly site: CrowdSite,
    options: Partial<CrowdOptions> = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
    for (const road of roads) {
      const sidewalk = SIDEWALK_KINDS.has(road.kind) && !road.bridge;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, ay] = road.points[i - 1]!;
        const [bx, by] = road.points[i]!;
        this.register({ ax, ay, bx, by, half: road.width / 2, sidewalk });
      }
    }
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
    return found.slice(0, limit).map((entry) => entry.spot);
  }

  private register(segment: Segment): void {
    const index = this.segments.push(segment) - 1;
    const { cell, kerb } = this.options;
    const reach = segment.half + kerb + ROAD_CLEARANCE;
    const x0 = Math.floor((Math.min(segment.ax, segment.bx) - reach) / cell);
    const x1 = Math.floor((Math.max(segment.ax, segment.bx) + reach) / cell);
    const y0 = Math.floor((Math.min(segment.ay, segment.by) - reach) / cell);
    const y1 = Math.floor((Math.max(segment.ay, segment.by) + reach) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`;
        const list = this.grid.get(key);
        if (list) list.push(index);
        else this.grid.set(key, [index]);
      }
    }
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
    const { cell, spacing, kerb, depth, density } = this.options;
    const spots: CrowdSpot[] = [];
    for (const index of nearby) {
      const segment = this.segments[index]!;
      if (!segment.sidewalk) continue;
      const dx = segment.bx - segment.ax;
      const dy = segment.by - segment.ay;
      const length = Math.hypot(dx, dy);
      const count = Math.floor(length / spacing);
      if (count === 0) continue;
      const tx = dx / length;
      const ty = dy / length;
      const busy = 0.3 + 1.4 * hash01(index);
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        for (const side of [1, -1]) {
          const group =
            (index * SAMPLES_PER_SEGMENT + k * 2 + (side > 0 ? 1 : 0)) * SLOTS_PER_GROUP;
          if (hash01(group) >= density * busy) continue;
          const nx = -ty * side;
          const ny = tx * side;
          const along = (hash01(group + 1) - 0.5) * spacing * 0.6;
          const out = segment.half + kerb + hash01(group + 2) * depth;
          const gx = segment.ax + dx * t + tx * along + nx * out;
          const gy = segment.ay + dy * t + ty * along + ny * out;
          const size = groupSize(hash01(group + 3));
          const turn = hash01(group + 4) * Math.PI * 2;
          for (let member = 0; member < size; member++) {
            const id = group + member;
            const angle = turn + (member / size) * Math.PI * 2;
            const x = size > 1 ? gx + Math.cos(angle) * GROUP_RADIUS : gx;
            const y = size > 1 ? gy + Math.sin(angle) * GROUP_RADIUS : gy;
            if (Math.floor(x / cell) !== cx || Math.floor(y / cell) !== cy) continue;
            if (this.onRoad(x, y, nearby) || !this.site.isFree(x, y)) continue;
            spots.push(
              this.spot(id, x, y, size > 1 ? angle + Math.PI : soloYaw(id, tx, ty, nx, ny)),
            );
          }
        }
      }
    }
    return spots;
  }

  private spot(id: number, x: number, y: number, yaw: number): CrowdSpot {
    return {
      id,
      x,
      y,
      z: this.site.heightAt(x, y),
      yaw,
      variant: Math.floor(hash01(id * 7 + 1) * this.options.variants),
      look: Math.floor(hash01(id * 13 + 2) * 1024),
      phase: hash01(id * 3 + 5) * Math.PI * 2,
    };
  }

  private onRoad(x: number, y: number, nearby: readonly number[]): boolean {
    return nearby.some((index) => {
      const segment = this.segments[index]!;
      return distanceToSegment(x, y, segment) < segment.half + ROAD_CLEARANCE;
    });
  }
}

function groupSize(unit: number): number {
  return unit < 0.45 ? 1 : unit < 0.8 ? 2 : 3;
}

function soloYaw(id: number, tx: number, ty: number, nx: number, ny: number): number {
  const unit = hash01(id * 11 + 7);
  if (unit < FACING_ROAD) return Math.atan2(-ny, -nx);
  return unit < (1 + FACING_ROAD) / 2 ? Math.atan2(ty, tx) : Math.atan2(-ty, -tx);
}
