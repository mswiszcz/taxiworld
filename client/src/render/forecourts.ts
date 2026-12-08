import { pointInPolygon, type Area, type Road, type Vec2 } from "@taxiworld/shared";
import type { Placement } from "./blockDressing.ts";
import { cumulativeLengths, dedupe, hash2, pointAlong, tangentAt } from "./cityMath.ts";
import type { ScatterKind } from "./scatter.ts";

export interface ForecourtSite {
  placeIsland(pieces: readonly Placement[]): boolean;
  place(kind: ScatterKind, position: Vec2, heading: number): boolean;
  forecourt(x: number, y: number, inPlaza?: boolean): boolean;
  buildingAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined;
  shopNear(x: number, y: number, reach: number): boolean;
  bare(x: number, y: number, reach: number): boolean;
  pavementDepth(x: number, y: number, nx: number, ny: number): number;
}

interface Piece {
  kind: ScatterKind;
  along: number;
  out: number;
  turn: number;
}

export const ISLAND_PITCH = 14;
const PLAZA_ROW_PITCH = 12;
const STREET_ROWS = [10, 20, 30, 40];
const LANE_ROWS = [7, 17, 27, 37];
const FIRST = ISLAND_PITCH / 2;
const KEEP = 0.8;
const PLAZA_KEEP = 0.7;
const SALT = 91;
const CAFE_REACH = 18;
const HALF_TURN = Math.PI;
const QUARTER_TURN = Math.PI / 2;
export const NOOK_PITCH = 20;
export const NOOK_WALK = 1.5;
const NOOK_REACH = 8;
const NOOK_DEPTH = 1.2;
const NOOK_BARE = 8;
const CAB_HALF = 3;
const YARD_BACK = 12;
const DEPTH_PROBE = 0.25;

const treeIsland = (tree: ScatterKind): Piece[] => [
  { kind: tree, along: 0, out: 0, turn: 0 },
  { kind: "bench", along: 0, out: -2.4, turn: HALF_TURN },
  { kind: "bench", along: 0, out: 2.4, turn: 0 },
  { kind: "lamp_post", along: 4.4, out: 0, turn: 0 },
];

const CAFE: Piece[] = [
  { kind: "cafe_set", along: -1.3, out: 0, turn: 0 },
  { kind: "parasol", along: -1.3, out: 0, turn: 0 },
  { kind: "cafe_set", along: 1.3, out: 0, turn: 0 },
  { kind: "parasol", along: 1.3, out: 0, turn: 0 },
  { kind: "a_board", along: 0, out: -1.4, turn: 0 },
];

const FLOWERS: Piece[] = [
  { kind: "flower_cart", along: 0, out: 0, turn: 0 },
  { kind: "flower_planter", along: 2.4, out: 0, turn: QUARTER_TURN },
  { kind: "a_board", along: -2, out: -0.6, turn: 0 },
];

const PLANTERS: Piece[] = [
  { kind: "planter", along: 0, out: 0, turn: 0 },
  { kind: "flower_planter", along: -2.1, out: 0, turn: QUARTER_TURN },
  { kind: "flower_planter", along: 2.1, out: 0, turn: QUARTER_TURN },
  { kind: "lamp_post", along: 0, out: 2, turn: 0 },
];

const RACKS: Piece[] = [
  { kind: "bike_rack", along: -0.9, out: 0, turn: 0 },
  { kind: "bike_rack", along: 0.9, out: 0, turn: 0 },
  { kind: "lamp_post", along: 2.6, out: 0, turn: 0 },
];

const YARD: Piece[] = [
  { kind: "crate_stack", along: -1.4, out: 0, turn: 0 },
  { kind: "barrel", along: 0, out: 0, turn: 0 },
  { kind: "barrel", along: 0.7, out: 0.6, turn: 0 },
  { kind: "crate_stack", along: 1.6, out: 0, turn: QUARTER_TURN },
];

function recipe(
  unit: number,
  { yard, shop, tree }: { yard: boolean; shop: boolean; tree: ScatterKind },
): Piece[] {
  if (shop && unit < 0.5) return unit < 0.3 ? CAFE : FLOWERS;
  if (yard && unit < 0.35) return YARD;
  return unit < 0.65 ? treeIsland(tree) : unit < 0.85 ? PLANTERS : RACKS;
}

function setIsland(
  site: ForecourtSite,
  pieces: readonly Piece[],
  [x, y]: Vec2,
  [tx, ty]: Vec2,
  [nx, ny]: Vec2,
): void {
  const facing = Math.atan2(-ny, -nx);
  site.placeIsland(
    pieces.map(({ kind, along, out, turn }) => ({
      kind,
      position: [x + tx * along + nx * out, y + ty * along + ny * out] as Vec2,
      heading: facing + turn,
    })),
  );
}

export function dressForecourts(
  site: ForecourtSite,
  road: Road,
  density: number,
  treeOf: (unit: number) => ScatterKind,
): void {
  if (road.bridge) return;
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const lengths = cumulativeLengths(line);
  const total = lengths.at(-1)!;
  const tree = treeOf(hash2(line[0]![0], line[0]![1], SALT + 1));
  if (road.kind !== "pedestrian") {
    const yard = road.kind === "service";
    const half = road.width / 2;
    for (let s = FIRST; s < total - 2; s += ISLAND_PITCH) {
      const [px, py] = pointAlong(line, lengths, s);
      const tangent = tangentAt(line, lengths, s);
      for (const side of [1, -1]) {
        const nx = -tangent[1] * side;
        const ny = tangent[0] * side;
        for (const [row, depth] of (yard ? LANE_ROWS : STREET_ROWS).entries()) {
          const d = half + depth;
          const x = px + nx * d;
          const y = py + ny * d;
          if (hash2(x, y, SALT) >= KEEP * density || !site.forecourt(x, y)) continue;
          if (site.buildingAlong(px, py, nx, ny, d) !== undefined) break;
          const shop = row === 0 && site.shopNear(x, y, CAFE_REACH);
          const enclosed = yard && site.buildingAlong(x, y, nx, ny, YARD_BACK) !== undefined;
          const pieces = recipe(hash2(x, y, SALT + 2), { yard: enclosed, shop, tree });
          setIsland(site, pieces, [x, y], tangent, [nx, ny]);
        }
      }
    }
  }
  if (road.kind === "service" || road.kind === "pedestrian") {
    dressNooks(site, road, line, lengths, total, density);
  }
}

function dressNooks(
  site: ForecourtSite,
  road: Road,
  line: readonly Vec2[],
  lengths: readonly number[],
  total: number,
  density: number,
): void {
  const clear = road.kind === "pedestrian" ? CAB_HALF : road.width / 2;
  for (let s = NOOK_PITCH / 2, k = 0; s < total - 2; s += NOOK_PITCH, k++) {
    const [px, py] = pointAlong(line, lengths, s);
    const [tx, ty] = tangentAt(line, lengths, s);
    const side = k % 2 === 0 ? 1 : -1;
    const nx = -ty * side;
    const ny = tx * side;
    if (site.buildingAlong(px, py, nx, ny, clear + NOOK_REACH) === undefined) continue;
    const depth = site.pavementDepth(px + nx * clear, py + ny * clear, nx, ny) - DEPTH_PROBE;
    if (depth - NOOK_DEPTH < NOOK_WALK) continue;
    const at = clear + depth - NOOK_DEPTH / 2;
    const x = px + nx * at;
    const y = py + ny * at;
    if (hash2(x, y, SALT + 3) >= KEEP * density || !site.bare(x, y, NOOK_BARE)) continue;
    const bench = road.kind !== "pedestrian" && hash2(x, y, SALT + 4) < 0.5;
    site.place(bench ? "bench" : "planter", [x, y], Math.atan2(-ny, -nx));
  }
}

function longAxis(ring: readonly Vec2[]): Vec2 {
  let best: Vec2 = [1, 0];
  let length = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > length) {
      length = l;
      best = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    }
  });
  return best;
}

export function dressPlazaIslands(
  site: ForecourtSite,
  plaza: Area,
  density: number,
  treeOf: (unit: number) => ScatterKind,
): void {
  const ring = plaza.polygon;
  const [tx, ty] = longAxis(ring);
  const normal: Vec2 = [-ty, tx];
  const [ox, oy] = ring[0]!;
  const alongs = ring.map(([x, y]) => (x - ox) * tx + (y - oy) * ty);
  const outs = ring.map(([x, y]) => (x - ox) * normal[0] + (y - oy) * normal[1]);
  const tree = treeOf(hash2(ox, oy, SALT + 5));
  for (let a = Math.min(...alongs) + FIRST; a < Math.max(...alongs); a += ISLAND_PITCH) {
    for (
      let o = Math.min(...outs) + PLAZA_ROW_PITCH / 2;
      o < Math.max(...outs);
      o += PLAZA_ROW_PITCH
    ) {
      const x = ox + tx * a + normal[0] * o;
      const y = oy + ty * a + normal[1] * o;
      if (hash2(x, y, SALT + 6) >= PLAZA_KEEP * density) continue;
      if (!pointInPolygon(x, y, ring) || !site.forecourt(x, y, true)) continue;
      const shop = site.shopNear(x, y, CAFE_REACH);
      const pieces = recipe(hash2(x, y, SALT + 7), { yard: false, shop, tree });
      setIsland(site, pieces, [x, y], [tx, ty], normal);
    }
  }
}
