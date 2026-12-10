import { BufferAttribute, BufferGeometry, Color } from "three";
import { pointInPolygon, type Area, type Terrain, type Vec2 } from "@taxiworld/shared";
import { ringCentroid, signedArea } from "./cityMath.ts";
import { surfaceWeights, type Surface } from "./groundDetail.ts";

export type TerrainGrid = Pick<Terrain, "cellSize" | "cols" | "rows" | "minX" | "minY">;

export const NODE_GROUND = 0;
export const NODE_PARK = 1;
export const NODE_PLAZA = 2;
export const NODE_WATER = 3;

const CLASS_OF: Record<Area["kind"], number> = {
  plaza: NODE_PLAZA,
  park: NODE_PARK,
  water: NODE_WATER,
};

const NODE_COLORS = [
  new Color("#C2BBB1"),
  new Color("#698C4E"),
  new Color("#C2BBB1"),
  new Color("#6B7B54"),
];
const NODE_SURFACES: readonly Surface[] = ["slab", "grass", "slab", "slab"];
const BANK_COLOR = new Color("#8A8378");
const OUTSKIRTS_COLOR = new Color("#B8B0A0");
const BANK_REACH = 3;
const WATER_BED_DROP = 1.8;

export function forEachNodeInside(
  grid: TerrainGrid,
  polygon: readonly Vec2[],
  visit: (index: number) => void,
): void {
  if (polygon.length < 3) return;
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const c0 = Math.max(0, Math.ceil((Math.min(...xs) - grid.minX) / grid.cellSize));
  const c1 = Math.min(grid.cols - 1, Math.floor((Math.max(...xs) - grid.minX) / grid.cellSize));
  const r0 = Math.max(0, Math.ceil((Math.min(...ys) - grid.minY) / grid.cellSize));
  const r1 = Math.min(grid.rows - 1, Math.floor((Math.max(...ys) - grid.minY) / grid.cellSize));
  const ring = polygon as Vec2[];
  for (let row = r0; row <= r1; row++) {
    const y = grid.minY + row * grid.cellSize;
    for (let col = c0; col <= c1; col++) {
      if (pointInPolygon(grid.minX + col * grid.cellSize, y, ring)) visit(row * grid.cols + col);
    }
  }
}

export function classifyNodes(grid: TerrainGrid, areas: readonly Area[]): Uint8Array {
  const classes = new Uint8Array(grid.cols * grid.rows);
  for (const area of areas) {
    const value = CLASS_OF[area.kind];
    forEachNodeInside(grid, area.polygon, (index) => {
      if (value > classes[index]!) classes[index] = value;
    });
  }
  return classes;
}

export function bankDistance(grid: TerrainGrid, classes: Uint8Array): Uint8Array {
  const distance = new Uint8Array(classes.length).fill(255);
  let frontier: number[] = [];
  classes.forEach((value, index) => {
    if (value !== NODE_WATER) return;
    distance[index] = 0;
    frontier.push(index);
  });
  for (let step = 1; step <= BANK_REACH && frontier.length > 0; step++) {
    const next: number[] = [];
    for (const index of frontier) {
      const col = index % grid.cols;
      const row = (index - col) / grid.cols;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const r = row + dr;
          const c = col + dc;
          if (r < 0 || c < 0 || r >= grid.rows || c >= grid.cols) continue;
          const neighbour = r * grid.cols + c;
          if (distance[neighbour]! <= step) continue;
          distance[neighbour] = step;
          next.push(neighbour);
        }
      }
    }
    frontier = next;
  }
  return distance;
}

export function waterSurfaceLevel(
  grid: TerrainGrid,
  heights: Float32Array,
  polygon: readonly Vec2[],
  fallback: number,
): number {
  let level = Infinity;
  forEachNodeInside(grid, polygon, (index) => {
    level = Math.min(level, heights[index]!);
  });
  return Number.isFinite(level) ? level : fallback;
}

const PLAZA_BASIN_MAX_AREA = 1500;
const PLAZA_BASIN_LIFT = 0.02;

function borderedBy(ring: readonly Vec2[], centre: Vec2, areas: readonly Area[]): boolean {
  if (areas.some((area) => pointInPolygon(centre[0], centre[1], area.polygon))) return true;
  let hits = 0;
  for (const [x, y] of ring) {
    const dx = x - centre[0];
    const dy = y - centre[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const ox = x + (dx / len) * 0.8;
    const oy = y + (dy / len) * 0.8;
    if (areas.some((area) => pointInPolygon(ox, oy, area.polygon))) hits++;
  }
  return hits * 2 >= ring.length;
}

function isPavedBasin(
  ring: readonly Vec2[],
  grid: TerrainGrid,
  plazas: readonly Area[],
  parks: readonly Area[],
): boolean {
  if (ring.length < 3) return false;
  const size = Math.abs(signedArea(ring));
  if (size <= 0 || size >= PLAZA_BASIN_MAX_AREA) return false;
  const maxX = grid.minX + (grid.cols - 1) * grid.cellSize;
  const maxY = grid.minY + (grid.rows - 1) * grid.cellSize;
  const eps = 0.5;
  for (const [x, y] of ring) {
    if (x <= grid.minX + eps || x >= maxX - eps || y <= grid.minY + eps || y >= maxY - eps) {
      return false;
    }
  }
  const centre = ringCentroid(ring);
  return borderedBy(ring, centre, plazas) || !borderedBy(ring, centre, parks);
}

/**
 * Water elevation resolver with per-polygon caching: raises paved fountain basins cleanly above
 * uphill sloped perimeter ground so terrain triangles never clip into the pool or stone curb.
 */
export function createWaterLevel(
  grid: TerrainGrid,
  heights: Float32Array,
  areas: readonly Area[],
  fallback: number,
): (polygon: readonly Vec2[]) => number {
  const plazas = areas.filter((area) => area.kind === "plaza");
  const parks = areas.filter((area) => area.kind === "park");
  const cache = new WeakMap<readonly Vec2[], number>();
  return (polygon) => {
    const hit = cache.get(polygon);
    if (hit !== undefined) return hit;
    let level = waterSurfaceLevel(grid, heights, polygon, fallback);
    if (isPavedBasin(polygon, grid, plazas, parks)) {
      let maxGround = -Infinity;
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i]!;
        const b = polygon[(i + 1) % polygon.length]!;
        maxGround = Math.max(
          maxGround,
          meshHeight(grid, heights, a[0], a[1]),
          meshHeight(grid, heights, (a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5),
        );
      }
      if (Number.isFinite(maxGround)) {
        level = Math.max(level, maxGround + PLAZA_BASIN_LIFT);
      }
    }
    cache.set(polygon, level);
    return level;
  };
}

function nodeColor(classes: Uint8Array, banks: Uint8Array, index: number, out: Color): Color {
  out.copy(NODE_COLORS[classes[index]!]!);
  const reach = banks[index]!;
  if (classes[index] !== NODE_WATER) {
    const blend = reach === 1 ? 0.65 : reach === 2 ? 0.12 : 0;
    if (blend > 0) out.lerp(BANK_COLOR, blend);
  }
  return out;
}

export function buildTerrainGeometry(
  grid: TerrainGrid,
  heights: Float32Array,
  areas: readonly Area[],
  skirt: readonly number[] = [],
): BufferGeometry {
  const classes = classifyNodes(grid, areas);
  const banks = bankDistance(grid, classes);
  const xs = skirtedAxis(grid.minX, grid.cols, grid.cellSize, skirt);
  const ys = skirtedAxis(grid.minY, grid.rows, grid.cellSize, skirt);
  const ring = skirt.length;
  const cols = xs.length;
  const rows = ys.length;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const surfaces = new Uint8Array(cols * rows * 4);
  const color = new Color();

  for (let row = 0; row < rows; row++) {
    const gridRow = Math.min(grid.rows - 1, Math.max(0, row - ring));
    for (let col = 0; col < cols; col++) {
      const gridCol = Math.min(grid.cols - 1, Math.max(0, col - ring));
      const node = gridRow * grid.cols + gridCol;
      const vertex = row * cols + col;
      const edge = gridRow !== row - ring || gridCol !== col - ring;
      positions[vertex * 3] = xs[col]!;
      positions[vertex * 3 + 1] =
        !edge && classes[node] === NODE_WATER ? heights[node]! - WATER_BED_DROP : heights[node]!;
      positions[vertex * 3 + 2] = -ys[row]!;
      (edge ? color.copy(OUTSKIRTS_COLOR) : nodeColor(classes, banks, node, color)).toArray(
        colors,
        vertex * 3,
      );
      const surface = edge
        ? "slab"
        : classes[node] === NODE_GROUND && banks[node] === 1
          ? "plaza"
          : NODE_SURFACES[classes[node]!]!;
      surfaces.set(surfaceWeights(surface), vertex * 4);
    }
  }

  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let cursor = 0;
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.set([a, b, d, a, d, c], cursor);
      cursor += 6;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setAttribute("surface", new BufferAttribute(surfaces, 4, true));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function skirtedAxis(
  min: number,
  count: number,
  cellSize: number,
  skirt: readonly number[],
): number[] {
  const last = min + (count - 1) * cellSize;
  return [
    ...skirt.toReversed().map((offset) => min - offset),
    ...Array.from({ length: count }, (_, k) => min + k * cellSize),
    ...skirt.map((offset) => last + offset),
  ];
}

export function meshHeight(grid: TerrainGrid, heights: Float32Array, x: number, y: number): number {
  const fx = Math.min(Math.max((x - grid.minX) / grid.cellSize, 0), grid.cols - 1);
  const fy = Math.min(Math.max((y - grid.minY) / grid.cellSize, 0), grid.rows - 1);
  const col = Math.min(Math.floor(fx), Math.max(grid.cols - 2, 0));
  const row = Math.min(Math.floor(fy), Math.max(grid.rows - 2, 0));
  const col1 = Math.min(col + 1, grid.cols - 1);
  const row1 = Math.min(row + 1, grid.rows - 1);
  const tx = fx - col;
  const ty = fy - row;
  const a = heights[row * grid.cols + col]!;
  const b = heights[row * grid.cols + col1]!;
  const c = heights[row1 * grid.cols + col]!;
  const d = heights[row1 * grid.cols + col1]!;
  return ty <= tx ? a + tx * (b - a) + ty * (d - b) : a + ty * (c - a) + tx * (d - c);
}
