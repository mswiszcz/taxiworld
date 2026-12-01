import type { Building } from "@taxiworld/shared";
import { SpatialGrid } from "./cityMath.ts";

export interface Wall {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  bottom: number;
  top: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

const CELL = 16;
const PUSH_ROUNDS = 2;

export function buildingWalls(
  buildings: readonly Pick<Building, "footprint" | "base">[],
  drawnTops: ReadonlyMap<number, number>,
): Wall[] {
  return buildings.flatMap(({ footprint, base }, index) => {
    const top = drawnTops.get(index);
    if (top === undefined) return [];
    return footprint.map((a, i) => {
      const b = footprint[(i + 1) % footprint.length]!;
      return { ax: a[0], ay: a[1], bx: b[0], by: b[1], bottom: base, top };
    });
  });
}

export class CameraObstacles {
  private readonly grid = new SpatialGrid<Wall>(CELL);

  constructor(walls: readonly Wall[]) {
    for (const wall of walls) {
      if (wall.ax === wall.bx && wall.ay === wall.by) continue;
      this.grid.insertBox(
        Math.min(wall.ax, wall.bx),
        Math.min(wall.ay, wall.by),
        Math.max(wall.ax, wall.bx),
        Math.max(wall.ay, wall.by),
        wall,
      );
    }
  }

  clearFraction(from: Point3, to: Point3, radius: number): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return 1;
    let nearest = 1;
    const reach = length / 2 + radius;
    for (const wall of this.grid.near(from.x + dx / 2, from.y + dy / 2, reach)) {
      const t = crossing(from, dx, dy, wall);
      if (t === undefined || t >= nearest) continue;
      const z = from.z + (to.z - from.z) * t;
      if (z >= wall.bottom - radius && z <= wall.top + radius) nearest = t;
    }
    if (nearest === 1) return 1;
    return Math.max(0, (nearest * length - radius) / length);
  }

  pushOut(point: Point3, radius: number): void {
    for (let round = 0; round < PUSH_ROUNDS; round++) {
      for (const wall of this.grid.near(point.x, point.y, radius)) {
        if (point.z < wall.bottom - radius || point.z > wall.top + radius) continue;
        const [cx, cy] = closestOnWall(point.x, point.y, wall);
        const ox = point.x - cx;
        const oy = point.y - cy;
        const distance = Math.hypot(ox, oy);
        if (distance >= radius || distance < 1e-6) continue;
        const push = (radius - distance) / distance;
        point.x += ox * push;
        point.y += oy * push;
      }
    }
  }
}

function crossing(from: Point3, dx: number, dy: number, wall: Wall): number | undefined {
  const ex = wall.bx - wall.ax;
  const ey = wall.by - wall.ay;
  const denominator = dx * ey - dy * ex;
  if (Math.abs(denominator) < 1e-9) return undefined;
  const fx = wall.ax - from.x;
  const fy = wall.ay - from.y;
  const t = (fx * ey - fy * ex) / denominator;
  const u = (fx * dy - fy * dx) / denominator;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : undefined;
}

function closestOnWall(x: number, y: number, wall: Wall): [number, number] {
  const ex = wall.bx - wall.ax;
  const ey = wall.by - wall.ay;
  const t = Math.min(
    1,
    Math.max(0, ((x - wall.ax) * ex + (y - wall.ay) * ey) / (ex * ex + ey * ey)),
  );
  return [wall.ax + ex * t, wall.ay + ey * t];
}
