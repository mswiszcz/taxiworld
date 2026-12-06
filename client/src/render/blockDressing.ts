import type { Area, Road, Vec2 } from "@taxiworld/shared";
import { pointInPolygon } from "@taxiworld/shared";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { cumulativeLengths, dedupe, hash2, pointAlong, signedArea, tangentAt } from "./cityMath.ts";
import { shopTrade, type Trade } from "./facades.ts";
import type { ScatterKind } from "./scatter.ts";
import type { ZebraCrossing } from "./streetMarkings.ts";

export interface Placement {
  kind: ScatterKind;
  position: Vec2;
  heading: number;
}

export interface DressingSite {
  placeCluster(pieces: readonly Placement[]): boolean;
  pavementDepth(x: number, y: number, nx: number, ny: number): number;
  waterAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined;
  reserve(position: Vec2, radius: number): void;
  standOff(kind: ScatterKind): number;
}

interface Piece {
  kind: ScatterKind;
  along: number;
  out: number;
}

export interface Recipe {
  pieces: readonly Piece[];
}

export const WALK_LINE = 2;
const DOOR_SIDE = 1.5;
const FRONT_EXTENT: Partial<Record<ScatterKind, number>> = {
  cafe_set: 0.45,
  parasol: 0.3,
  a_board: 0.35,
  crate_stack: 0.25,
  barrel: 0.4,
  flower_cart: 0.45,
};

const BOARD: Piece = { kind: "a_board", along: -DOOR_SIDE, out: 0.45 };
const TABLE: readonly Piece[] = [
  { kind: "cafe_set", along: 1.85, out: 0.65 },
  { kind: "parasol", along: 1.85, out: 0.65 },
];

export const RECIPES: Record<Trade, readonly Recipe[]> = {
  cafe: [
    {
      pieces: [
        ...TABLE,
        { kind: "cafe_set", along: 1.85, out: 1.85 },
        { kind: "parasol", along: 1.85, out: 1.85 },
        BOARD,
      ],
    },
    { pieces: [...TABLE, BOARD] },
    { pieces: [BOARD] },
  ],
  deli: [
    {
      pieces: [
        { kind: "crate_stack", along: 1.6, out: 0.4 },
        { kind: "barrel", along: 2.65, out: 0.4 },
        BOARD,
      ],
    },
    { pieces: [BOARD] },
  ],
  florist: [
    { pieces: [{ kind: "flower_cart", along: 1.8, out: 1.1 }, BOARD] },
    { pieces: [BOARD] },
  ],
  other: [{ pieces: [BOARD] }],
};

const KEEP: Record<Trade, number> = { cafe: 0.85, deli: 0.8, florist: 0.85, other: 0.7 };
const MIRROR_SALT = 71;
const KEEP_SALT = 72;

export const reachOf = (recipe: Recipe): number =>
  Math.max(...recipe.pieces.map(({ kind, out }) => out + (FRONT_EXTENT[kind] ?? 0)));

function pieceAt(shop: ShopSite, piece: Piece, mirror: number): Placement {
  const [nx, ny] = shop.normal;
  const along = piece.along * mirror;
  return {
    kind: piece.kind,
    position: [
      shop.position[0] - ny * along + nx * piece.out,
      shop.position[1] + nx * along + ny * piece.out,
    ],
    heading: Math.atan2(ny, nx),
  };
}

function walkable(site: DressingSite, shop: ShopSite, recipe: Recipe, mirror: number): boolean {
  const [nx, ny] = shop.normal;
  return recipe.pieces.every((piece) => {
    const along = piece.along * mirror;
    const depth = site.pavementDepth(
      shop.position[0] - ny * along,
      shop.position[1] + nx * along,
      nx,
      ny,
    );
    return depth - piece.out - (FRONT_EXTENT[piece.kind] ?? 0) >= WALK_LINE;
  });
}

export function dressShop(site: DressingSite, shop: ShopSite, density: number): void {
  const trade = shopTrade(shop.variant);
  const [x, y] = shop.position;
  if (hash2(x, y, KEEP_SALT) >= KEEP[trade] * density) return;
  const mirror = hash2(x, y, MIRROR_SALT) < 0.5 ? 1 : -1;
  for (const recipe of RECIPES[trade]) {
    if (!walkable(site, shop, recipe, mirror)) continue;
    const pieces = recipe.pieces.map((piece) => pieceAt(shop, piece, mirror));
    if (site.placeCluster(pieces)) return;
  }
}

const LANDING_RADIUS = 2.4;
const LANDING_REACH = 1.5;

export function keepZebraLandingsClear(site: DressingSite, crossings: readonly ZebraCrossing[]) {
  for (const { centre, tangent, kerbs, bridge } of crossings) {
    if (bridge) continue;
    kerbs.forEach((kerb, index) => {
      const lateral = kerb + (index === 0 ? -1 : 1) * LANDING_REACH;
      site.reserve(
        [centre[0] - tangent[1] * lateral, centre[1] + tangent[0] * lateral],
        LANDING_RADIUS,
      );
    });
  }
}

export function dressShops(
  site: DressingSite,
  shops: readonly ShopSite[],
  crossings: readonly ZebraCrossing[],
  density: number,
): void {
  keepZebraLandingsClear(site, crossings);
  for (const shop of shops) dressShop(site, shop, density);
}

const PLAZA_CELL = 14;
const PLAZA_KEEP = 0.9;
const PLAZA_SALT = 73;
const PLAZA_TERRACE: readonly Piece[] = [
  { kind: "cafe_set", along: -1.1, out: 0 },
  { kind: "parasol", along: -1.1, out: 0 },
  { kind: "cafe_set", along: 1.1, out: 0 },
  { kind: "parasol", along: 1.1, out: 0 },
  { kind: "a_board", along: 0, out: -1.4 },
];
const PLAZA_MARKET: readonly Piece[] = [
  { kind: "flower_cart", along: -1.4, out: 0 },
  { kind: "crate_stack", along: 1.4, out: 0 },
  { kind: "barrel", along: 2.4, out: 0 },
  { kind: "a_board", along: 0, out: 1.7 },
];

export function dressPlaza(site: DressingSite, plaza: Area, density: number): void {
  const ring = signedArea(plaza.polygon) < 0 ? [...plaza.polygon].reverse() : plaza.polygon;
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  for (let gx = Math.ceil(Math.min(...xs) / PLAZA_CELL) * PLAZA_CELL; gx < maxX; gx += PLAZA_CELL) {
    for (
      let gy = Math.ceil(Math.min(...ys) / PLAZA_CELL) * PLAZA_CELL;
      gy < maxY;
      gy += PLAZA_CELL
    ) {
      if (hash2(gx, gy, PLAZA_SALT) >= PLAZA_KEEP * density) continue;
      const x = gx + (hash2(gx, gy, PLAZA_SALT + 1) - 0.5) * PLAZA_CELL * 0.6;
      const y = gy + (hash2(gx, gy, PLAZA_SALT + 2) - 0.5) * PLAZA_CELL * 0.6;
      const turn = Math.floor(hash2(gx, gy, PLAZA_SALT + 3) * 4) * (Math.PI / 2);
      const pieces = hash2(gx, gy, PLAZA_SALT + 4) < 0.5 ? PLAZA_TERRACE : PLAZA_MARKET;
      const placed = pieces.map(({ kind, along, out }): Placement => {
        const dx = out * Math.cos(turn) - along * Math.sin(turn);
        const dy = out * Math.sin(turn) + along * Math.cos(turn);
        return { kind, position: [x + dx, y + dy], heading: turn };
      });
      if (placed.every(({ position }) => pointInPolygon(position[0], position[1], ring))) {
        site.placeCluster(placed);
      }
    }
  }
}

const EMBANKMENT_ROADS: readonly Road["kind"][] = ["major", "minor"];
const EMBANKMENT_PITCH = 12;
const EMBANKMENT_STEP = 4;
const EMBANKMENT_START = 6;
const EMBANKMENT_REACH = 14;
const EMBANKMENT_MIN_WALK = 4.8;
const EMBANKMENT_BENCH_SETBACK = 1;
const EMBANKMENT_BIN_OFFSET = 1.3;
const EMBANKMENT_KEEP = 0.9;
const EMBANKMENT_SALT = 74;

export function dressEmbankment(site: DressingSite, road: Road, density: number): void {
  if (road.bridge || !EMBANKMENT_ROADS.includes(road.kind)) return;
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const lengths = cumulativeLengths(line);
  const total = lengths.at(-1)!;
  const half = road.width / 2;
  const keep = EMBANKMENT_KEEP * Math.min(1, density * 1.6);
  const at = (s: number, side: number, lateral: number) => {
    const [px, py] = pointAlong(line, lengths, s);
    const [tx, ty] = tangentAt(line, lengths, s);
    return { x: px - ty * side * lateral, y: py + tx * side * lateral, tx, ty };
  };
  for (let s = EMBANKMENT_START; s + 2 * EMBANKMENT_STEP < total - 2; s += EMBANKMENT_PITCH) {
    for (const side of [1, -1]) {
      const edge = at(s, side, half);
      if (hash2(edge.x, edge.y, EMBANKMENT_SALT) >= keep) continue;
      const toWater = [-edge.ty * side, edge.tx * side] as const;
      const water = site.waterAlong(edge.x, edge.y, toWater[0], toWater[1], EMBANKMENT_REACH);
      if (water === undefined || water < EMBANKMENT_MIN_WALK) continue;
      const toRoad = (tx: number, ty: number) => Math.atan2(-tx * side, ty * side);
      const lamp = at(s, side, half + site.standOff("lamp_post"));
      const bench = at(s + EMBANKMENT_STEP, side, half + water - EMBANKMENT_BENCH_SETBACK);
      const bin = at(s + 2 * EMBANKMENT_STEP, side, half + EMBANKMENT_BIN_OFFSET);
      site.placeCluster([
        { kind: "lamp_post", position: [lamp.x, lamp.y], heading: toRoad(lamp.tx, lamp.ty) },
        {
          kind: "bench",
          position: [bench.x, bench.y],
          heading: Math.atan2(bench.tx * side, -bench.ty * side),
        },
        { kind: "bin", position: [bin.x, bin.y], heading: toRoad(bin.tx, bin.ty) },
      ]);
    }
  }
}
