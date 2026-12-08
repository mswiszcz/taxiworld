import type { Road, Vec2 } from "@taxiworld/shared";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { cumulativeLengths, dedupe, hash2, pointAlong, tangentAt } from "./cityMath.ts";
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

interface Recipe {
  pieces: readonly Piece[];
}

const WALK_LINE = 2;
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

const RECIPES: Record<Trade, readonly Recipe[]> = {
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

function dressShop(site: DressingSite, shop: ShopSite, density: number): void {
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

export const LANDING_RADIUS = 2.4;
const LANDING_REACH = 1.5;

export const zebraLandings = (crossings: readonly ZebraCrossing[]): Vec2[] =>
  crossings.flatMap(({ centre, tangent, kerbs, bridge }) =>
    bridge
      ? []
      : kerbs.map((kerb, index): Vec2 => {
          const lateral = kerb + (index === 0 ? -1 : 1) * LANDING_REACH;
          return [centre[0] - tangent[1] * lateral, centre[1] + tangent[0] * lateral];
        }),
  );

export function dressShops(
  site: DressingSite,
  shops: readonly ShopSite[],
  crossings: readonly ZebraCrossing[],
  density: number,
): void {
  for (const landing of zebraLandings(crossings)) site.reserve(landing, LANDING_RADIUS);
  for (const shop of shops) dressShop(site, shop, density);
}

const EMBANKMENT_ROADS: readonly Road["kind"][] = ["major", "minor"];
const EMBANKMENT_PITCH = 12;
const EMBANKMENT_STEP = 4;
const EMBANKMENT_START = 6;
const EMBANKMENT_REACH = 14;
const EMBANKMENT_MIN_WALK = 4.8;
const EMBANKMENT_BENCH_SETBACK = 0.7;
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
  for (let s = EMBANKMENT_START; s + EMBANKMENT_STEP < total - 2; s += EMBANKMENT_PITCH) {
    for (const side of [1, -1]) {
      const edge = at(s, side, half);
      if (hash2(edge.x, edge.y, EMBANKMENT_SALT) >= keep) continue;
      const toWater = [-edge.ty * side, edge.tx * side] as const;
      const water = site.waterAlong(edge.x, edge.y, toWater[0], toWater[1], EMBANKMENT_REACH);
      if (water === undefined || water < EMBANKMENT_MIN_WALK) continue;
      const toRoad = (tx: number, ty: number) => Math.atan2(-tx * side, ty * side);
      const lamp = at(s, side, half + site.standOff("lamp_post"));
      const bench = at(s + EMBANKMENT_STEP, side, half + water - EMBANKMENT_BENCH_SETBACK);
      site.placeCluster([
        { kind: "lamp_post", position: [lamp.x, lamp.y], heading: toRoad(lamp.tx, lamp.ty) },
        {
          kind: "bench",
          position: [bench.x, bench.y],
          heading: toRoad(bench.tx, bench.ty),
        },
      ]);
    }
  }
}
