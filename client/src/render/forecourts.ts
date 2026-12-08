import type { Road, Vec2 } from "@taxiworld/shared";
import type { Placement } from "./blockDressing.ts";
import { cumulativeLengths, dedupe, hash2, pointAlong, tangentAt } from "./cityMath.ts";
import type { ScatterKind } from "./scatter.ts";

export interface ForecourtSite {
  placeIsland(pieces: readonly Placement[]): boolean;
  forecourt(x: number, y: number): boolean;
  buildingAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined;
  shopNear(x: number, y: number, reach: number): boolean;
}

interface Piece {
  kind: ScatterKind;
  along: number;
  out: number;
  turn: number;
}

export const SERVICE_LANE = 6;
export const ISLAND_PITCH = 14;
const STREET_ROWS = [10, 20, 30, 40];
const LANE_ROWS = [7, 17, 27, 37];
const FIRST = ISLAND_PITCH / 2;
const KEEP = 0.8;
const SALT = 91;
const CAFE_REACH = 18;
const HALF_TURN = Math.PI;
const QUARTER_TURN = Math.PI / 2;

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

const MARKET: Piece[] = [
  { kind: "flower_cart", along: -1.6, out: 0, turn: 0 },
  { kind: "crate_stack", along: 0.4, out: 0, turn: 0 },
  { kind: "barrel", along: 1.6, out: 0, turn: 0 },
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
  { lane, cafe, tree }: { lane: boolean; cafe: boolean; tree: ScatterKind },
): Piece[] {
  if (cafe && unit < 0.5) return CAFE;
  if (lane && unit < 0.35) return YARD;
  return unit < 0.6 ? treeIsland(tree) : unit < 0.75 ? PLANTERS : unit < 0.88 ? MARKET : RACKS;
}

export function dressForecourts(
  site: ForecourtSite,
  road: Road,
  density: number,
  treeOf: (unit: number) => ScatterKind,
): void {
  const lane = road.kind === "service";
  if (road.bridge || road.kind === "pedestrian" || (lane && road.width > SERVICE_LANE)) return;
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const lengths = cumulativeLengths(line);
  const total = lengths.at(-1)!;
  const half = road.width / 2;
  const tree = treeOf(hash2(line[0]![0], line[0]![1], SALT + 1));
  for (let s = FIRST; s < total - 2; s += ISLAND_PITCH) {
    const [px, py] = pointAlong(line, lengths, s);
    const [tx, ty] = tangentAt(line, lengths, s);
    for (const side of [1, -1]) {
      const nx = -ty * side;
      const ny = tx * side;
      const toRoad = Math.atan2(-ny, -nx);
      for (const [row, depth] of (lane ? LANE_ROWS : STREET_ROWS).entries()) {
        const d = half + depth;
        const x = px + nx * d;
        const y = py + ny * d;
        if (hash2(x, y, SALT) >= KEEP * density || !site.forecourt(x, y)) continue;
        if (site.buildingAlong(px, py, nx, ny, d) !== undefined) break;
        const cafe = row === 0 && site.shopNear(x, y, CAFE_REACH);
        const pieces = recipe(hash2(x, y, SALT + 2), { lane, cafe, tree });
        site.placeIsland(
          pieces.map(({ kind, along, out, turn }) => ({
            kind,
            position: [x + tx * along + nx * out, y + ty * along + ny * out] as Vec2,
            heading: toRoad + turn,
          })),
        );
      }
    }
  }
}
