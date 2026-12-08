import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid } from "./cityMath.ts";
import { convexHull } from "./junctionPatches.ts";

const CELL = 0.5;
const WINDOW = 12;
const MAX_HOLE_AREA = 12;
const MARGIN = 2 * CELL;
const SIDE = (2 * WINDOW) / CELL;

export type Triangle = readonly [number, number, number, number, number, number];

export function triangleGrid(triangles: readonly Triangle[]): SpatialGrid<Triangle> {
  const grid = new SpatialGrid<Triangle>(4);
  for (const t of triangles) {
    grid.insertBox(
      Math.min(t[0], t[2], t[4]),
      Math.min(t[1], t[3], t[5]),
      Math.max(t[0], t[2], t[4]),
      Math.max(t[1], t[3], t[5]),
      t,
    );
  }
  return grid;
}

export function enclosedHoles(
  asphalt: SpatialGrid<Triangle>,
  centres: readonly Vec2[],
  avoid: (x: number, y: number) => boolean,
): { ring: Vec2[]; centre: number }[] {
  const seen = new Set<string>();
  const holes: { ring: Vec2[]; centre: number }[] = [];
  for (const [index, [cx, cy]] of centres.entries()) {
    const gx = Math.floor((cx - WINDOW) / CELL);
    const gy = Math.floor((cy - WINDOW) / CELL);
    const centreOf = (i: number, j: number): Vec2 => [(gx + i + 0.5) * CELL, (gy + j + 0.5) * CELL];
    const covered = rasterise(asphalt, cx, cy, gx, gy);
    const open = new Uint8Array(SIDE * SIDE);
    const queue: number[] = [];
    for (let k = 0; k < SIDE; k++) {
      for (const cell of [k, (SIDE - 1) * SIDE + k, k * SIDE, k * SIDE + SIDE - 1]) {
        if (!covered[cell] && !open[cell]) {
          open[cell] = 1;
          queue.push(cell);
        }
      }
    }
    spread(queue, open, covered);
    for (let cell = 0; cell < SIDE * SIDE; cell++) {
      if (covered[cell] || open[cell]) continue;
      const component = [cell];
      open[cell] = 1;
      spread(component, open, covered);
      const cells = component.map((c): Vec2 => centreOf(c % SIDE, Math.floor(c / SIDE)));
      const key = cells
        .map(([x, y]) => `${Math.round(x / CELL)},${Math.round(y / CELL)}`)
        .sort()[0]!;
      if (seen.has(key)) continue;
      seen.add(key);
      if (cells.length * CELL * CELL > MAX_HOLE_AREA) continue;
      const ring = convexHull(
        cells.flatMap(([x, y]): Vec2[] => [
          [x - MARGIN, y - MARGIN],
          [x + MARGIN, y - MARGIN],
          [x + MARGIN, y + MARGIN],
          [x - MARGIN, y + MARGIN],
        ]),
      );
      if (touches(ring, avoid)) continue;
      holes.push({ centre: index, ring });
    }
  }
  return holes;
}

function touches(ring: readonly Vec2[], avoid: (x: number, y: number) => boolean): boolean {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += CELL / 2) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += CELL / 2) {
      if (pointInPolygon(x, y, ring as Vec2[]) && avoid(x, y)) return true;
    }
  }
  return false;
}

function rasterise(
  asphalt: SpatialGrid<Triangle>,
  cx: number,
  cy: number,
  gx: number,
  gy: number,
): Uint8Array {
  const covered = new Uint8Array(SIDE * SIDE);
  for (const t of asphalt.near(cx, cy, WINDOW)) {
    const i0 = Math.max(0, Math.floor(Math.min(t[0], t[2], t[4]) / CELL - 0.5) - gx);
    const i1 = Math.min(SIDE - 1, Math.ceil(Math.max(t[0], t[2], t[4]) / CELL - 0.5) - gx);
    const j0 = Math.max(0, Math.floor(Math.min(t[1], t[3], t[5]) / CELL - 0.5) - gy);
    const j1 = Math.min(SIDE - 1, Math.ceil(Math.max(t[1], t[3], t[5]) / CELL - 0.5) - gy);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cell = j * SIDE + i;
        if (!covered[cell] && inside(t, (gx + i + 0.5) * CELL, (gy + j + 0.5) * CELL)) {
          covered[cell] = 1;
        }
      }
    }
  }
  return covered;
}

function inside(t: Triangle, x: number, y: number): boolean {
  const a = (t[2] - t[0]) * (y - t[1]) - (t[3] - t[1]) * (x - t[0]);
  const b = (t[4] - t[2]) * (y - t[3]) - (t[5] - t[3]) * (x - t[2]);
  const c = (t[0] - t[4]) * (y - t[5]) - (t[1] - t[5]) * (x - t[4]);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
}

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function spread(queue: number[], marked: Uint8Array, covered: Uint8Array): void {
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]! % SIDE;
    const j = Math.floor(queue[q]! / SIDE);
    for (const [di, dj] of STEPS) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= SIDE || nj >= SIDE) continue;
      const cell = nj * SIDE + ni;
      if (covered[cell] || marked[cell]) continue;
      marked[cell] = 1;
      queue.push(cell);
    }
  }
}
