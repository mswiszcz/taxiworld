import type { Vec2 } from "@taxiworld/shared";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { hash2 } from "./cityMath.ts";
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
