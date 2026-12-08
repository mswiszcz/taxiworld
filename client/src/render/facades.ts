import { Color, SRGBColorSpace } from "three";
import type { Building, CityData } from "@taxiworld/shared";
import { hash2, pick, ringCentroid, signedArea } from "./cityMath.ts";

export const SHOP_FASCIA = -10;
export const SHOP_FACE = -11;
export type Trade = "cafe" | "deli" | "florist" | "other";

export const SHOP_BAYS = [
  "grocer",
  "cafe",
  "bakery",
  "books",
  "florist",
  "fashion",
  "pub",
  "agent",
] as const;
export type ShopBayKind = (typeof SHOP_BAYS)[number];

export const SHOPS: readonly { name: string; bay: ShopBayKind }[] = [
  { name: "Bun & Butter", bay: "bakery" },
  { name: "Fox & Folio", bay: "books" },
  { name: "Petal Post", bay: "florist" },
  { name: "Thread & Co", bay: "fashion" },
  { name: "Kettle & Bean", bay: "cafe" },
  { name: "Roundabout Records", bay: "books" },
  { name: "Spoke Works", bay: "agent" },
  { name: "Market Mile", bay: "grocer" },
  { name: "Tide & Timber", bay: "books" },
  { name: "Steam Street", bay: "cafe" },
  { name: "Tick & Tock", bay: "agent" },
  { name: "Paper Parade", bay: "books" },
  { name: "Orbit Optics", bay: "agent" },
  { name: "Wren & Wire", bay: "agent" },
  { name: "Parkside Grocer", bay: "grocer" },
  { name: "The Button Box", bay: "fashion" },
  { name: "Gilt Frame", bay: "agent" },
  { name: "Basil & Salt", bay: "grocer" },
  { name: "Cloud Nine", bay: "cafe" },
  { name: "Hush Music", bay: "agent" },
  { name: "Ink & Oak", bay: "books" },
  { name: "Moss & Mortar", bay: "florist" },
  { name: "Sunnyside Deli", bay: "grocer" },
  { name: "Brass Lantern", bay: "pub" },
  { name: "Map & Compass", bay: "books" },
  { name: "Night Owl", bay: "books" },
  { name: "Sunday Best", bay: "fashion" },
  { name: "Lime House", bay: "cafe" },
  { name: "Odd Bean", bay: "cafe" },
  { name: "Dovetail", bay: "agent" },
  { name: "Frame by Frame", bay: "agent" },
  { name: "Peach Tree", bay: "cafe" },
  { name: "Bloomfield", bay: "florist" },
  { name: "Relay Sports", bay: "fashion" },
  { name: "Lark & Loaf", bay: "bakery" },
  { name: "Soft Fold", bay: "agent" },
];
export const SHOP_VARIANTS = SHOPS.length;

export const SHOP_TINTS = [
  "#497138",
  "#3D5578",
  "#8F3736",
  "#D5D2CF",
  "#4D7484",
  "#BA9536",
  "#858583",
  "#82897E",
  "#649BB0",
  "#DDC59C",
] as const;

const BAY_TRADES: Partial<Record<ShopBayKind, Trade>> = {
  grocer: "deli",
  cafe: "cafe",
  bakery: "cafe",
  florist: "florist",
};

export function shopBay(variant: number): number {
  const shop = SHOPS[variant];
  if (!shop) throw new RangeError(`no shop for variant ${variant}`);
  return SHOP_BAYS.indexOf(shop.bay);
}

export const shopTrade = (variant: number): Trade =>
  BAY_TRADES[SHOPS[variant]?.bay ?? "agent"] ?? "other";
export const SHOP_SIGN_LINE = 5 / 6;
export const SHOP_MASONRY_PERIOD = 5;

export type FacadeKind = "townhouse" | "brick" | "stucco" | "civic" | "glass" | "office" | "gothic";

export const ATLAS_ROWS = {
  sash: 0,
  classical: 1,
  glass: 2,
  gothic: 3,
  shopfront: 4,
  awning: 5,
  office: 6,
  arched: 7,
  dormer: 8,
  stucco_ground: 9,
  stucco_balcony: 10,
  mansion: 11,
} as const;
export const STUCCO_STACK = ATLAS_ROWS.stucco_ground;
export const ATLAS_ROW_COUNT = Object.keys(ATLAS_ROWS).length;
export const NO_ATLAS = -1;
const BLANK_BELOW = -2;
const BLANK_FROM = BLANK_BELOW + 0.5;

export type GroundBand =
  { kind: "ground"; row: number } | { kind: "none" } | { kind: "blank"; below: number };

export function encodeBlankLine(below: number): number {
  if (below < 0) throw new RangeError(`blank line below the facade start: ${below}`);
  return BLANK_BELOW - below;
}

export function readGroundBand(value: number): GroundBand {
  if (value < BLANK_FROM) return { kind: "blank", below: BLANK_BELOW - value };
  if (value < 0) return { kind: "none" };
  return { kind: "ground", row: Math.floor(value + 0.01) };
}

export function blankLineGlsl(value: string): string {
  return `(${value} < ${BLANK_FROM.toFixed(1)} ? ${BLANK_BELOW.toFixed(1)} - ${value} : 0.0)`;
}

export type RoofShape = "flat" | "pitched" | "mansard";

export const WALL_SURFACE = {
  plain: 0,
  brick: 1,
  stucco: 2,
  stone: 3,
  slate: 4,
  clay: 5,
  zinc: 6,
  felt: 7,
} as const;
export type WallSurface = (typeof WALL_SURFACE)[keyof typeof WALL_SURFACE];

export const KIND_SURFACE: Record<FacadeKind, WallSurface> = {
  brick: WALL_SURFACE.brick,
  stucco: WALL_SURFACE.stucco,
  townhouse: WALL_SURFACE.stucco,
  civic: WALL_SURFACE.stone,
  gothic: WALL_SURFACE.stone,
  office: WALL_SURFACE.plain,
  glass: WALL_SURFACE.plain,
};

const CLAY_HUE = [40 / 360, 340 / 360] as const;
const CLAY_SATURATION = 0.35;

export function roofSurface(roof: string): WallSurface {
  const { h, s } = new Color(roof).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  const warm = h <= CLAY_HUE[0] || h > CLAY_HUE[1];
  return warm && s > CLAY_SATURATION ? WALL_SURFACE.clay : WALL_SURFACE.slate;
}

export interface FacadeStyle {
  kind: FacadeKind;
  wall: string;
  trim: string;
  roof: string;
  windows: number;
  shops: boolean;
  sign: number;
  awning: string;
  cornice: boolean;
  roofShape: RoofShape;
  roofDetail: "chimneys" | "plant" | "none";
}

export const TALL_GLASS_HEIGHT = 40;
export const MANSION_HEIGHT = 17.5;
const STUCCO_WEST_OF = -0.135;
const METRES_PER_DEGREE = 111_320;
const CIVIC_AREA = 1400;
const TOWNHOUSE_AREA = 320;
const PITCHED_AREA = 600;

const PASTELS = [
  "#F29BB4",
  "#9FE0C2",
  "#B9A7F2",
  "#FFC79A",
  "#9CCFF5",
  "#FFE08A",
  "#F5A38E",
  "#8FD6D0",
];
const BRICKS = ["#C8553D", "#B5543F", "#A84B3A", "#C96A4A", "#9E4232", "#D0784F", "#8F5440"];
const STUCCO = ["#F7C6D3", "#C9EBDB", "#D8CEF6", "#FFD9B8", "#C8E3F7", "#FFEDA8", "#F4CDBE"];
const STONE = ["#ECE6D6", "#F1DDB0", "#D9B77E", "#E4D3AE"];
const GLASS = ["#BFD8E6", "#C9DDE8", "#AFC9DA"];
const OFFICE = ["#E8E2D4", "#D9D2C3", "#CFD6DA", "#E9DCC4"];
export const SIGN_COLORS = [
  "#A44636",
  "#407555",
  "#365D81",
  "#A26D37",
  "#655779",
  "#31383D",
  "#3A6B6A",
  "#93435B",
] as const;
const ROOFS = ["#5A6272", "#4F5868", "#6B5E57", "#596273"];
const TILE_ROOFS = ["#5A6272", "#4F5868", "#9A4A3A", "#6B5E57"];
const FLAT_ROOFS = [
  "#636C7D",
  "#576172",
  "#766760",
  "#88837B",
  "#9B9790",
  "#454C5A",
  "#A9A39A",
  "#797570",
];
const WARM_FLAT_ROOFS = [
  "#88837B",
  "#9B9790",
  "#766760",
  "#A9A39A",
  "#8A7661",
  "#797570",
  "#8A9173",
  "#968672",
];
const WALL_PALETTES = {
  townhouse: PASTELS,
  brick: BRICKS,
  stucco: STUCCO,
  civic: STONE,
  glass: GLASS,
  office: OFFICE,
} as const;
const WINDOW_PAIRS = {
  townhouse: [ATLAS_ROWS.sash, ATLAS_ROWS.arched],
  brick: [ATLAS_ROWS.sash, ATLAS_ROWS.arched],
  stucco: [STUCCO_STACK, ATLAS_ROWS.classical],
  civic: [ATLAS_ROWS.classical, ATLAS_ROWS.arched],
} as const;
const GREEN_ROOF = "#6E9A4E";
const GREEN_ROOF_AREA = 900;
const GREEN_ROOF_CHANCE = 0.35;
const WALL_JITTER = { hue: 0.012, lightness: 0.035 };

export function jitterWall(wall: string, hueRoll: number, lightnessRoll: number): string {
  const hsl = { h: 0, s: 0, l: 0 };
  new Color(wall).getHSL(hsl, SRGBColorSpace);
  const jittered = new Color().setHSL(
    hsl.h + (hueRoll * 2 - 1) * WALL_JITTER.hue,
    hsl.s,
    hsl.l + (lightnessRoll * 2 - 1) * WALL_JITTER.lightness,
    SRGBColorSpace,
  );
  return `#${jittered.getHexString(SRGBColorSpace)}`;
}

export function footprintArea(building: Pick<Building, "footprint">): number {
  return Math.abs(signedArea(building.footprint));
}

export function stuccoQuarter(
  origin: CityData["origin"],
  building: Pick<Building, "footprint">,
): boolean {
  const [x] = ringCentroid(building.footprint);
  const metresPerDegree = METRES_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180);
  return origin.lon + x / metresPerDegree < STUCCO_WEST_OF;
}

export function facadeStyle(
  building: Building,
  override?: FacadeKind,
  stucco?: boolean,
): FacadeStyle {
  const [cx, cy] = ringCentroid(building.footprint);
  const roll = (salt: number) => hash2(cx, cy, salt);
  const base = kindStyle(building, override ?? facadeKind(building, roll, stucco), roll);
  const style =
    base.kind === "gothic" ? base : { ...base, wall: jitterWall(base.wall, roll(10), roll(11)) };
  if (style.roofShape === "pitched") return { ...style, roof: pick(TILE_ROOFS, roll(3)) };
  const area = footprintArea(building);
  if (style.roofShape === "flat" && style.kind !== "gothic")
    return { ...style, roof: flatRoof(area, roll(9)) };
  if (style.roofShape === "mansard" && area >= GREEN_ROOF_AREA)
    return { ...style, roof: pick(WARM_FLAT_ROOFS, roll(9)) };
  return style;
}

export function flatRoof(area: number, unit: number): string {
  if (area < GREEN_ROOF_AREA) return pick(FLAT_ROOFS, unit);
  if (unit < GREEN_ROOF_CHANCE) return GREEN_ROOF;
  return pick(WARM_FLAT_ROOFS, (unit - GREEN_ROOF_CHANCE) / (1 - GREEN_ROOF_CHANCE));
}

function kindStyle(
  building: Building,
  kind: FacadeKind,
  roll: (salt: number) => number,
): FacadeStyle {
  const pitched = footprintArea(building) <= PITCHED_AREA ? 1 : 0;
  const shops = kindAllowsShops(kind) && roll(2) < shopChance(kind);
  const sign = Math.min(SIGN_COLORS.length - 1, Math.floor(roll(4) * SIGN_COLORS.length));
  const base = {
    kind,
    roof: pick(ROOFS, roll(3)),
    sign,
    awning: SIGN_COLORS[sign]!,
    shops,
    roofShape: "flat" as RoofShape,
  };
  switch (kind) {
    case "townhouse":
      return {
        ...base,
        wall: pick(WALL_PALETTES.townhouse, roll(5)),
        trim: "#FFFFFF",
        windows: WINDOW_PAIRS.townhouse[roll(6) < 0.7 ? 0 : 1],
        cornice: true,
        roofShape: roofShape(roll(8), pitched * 0.45, 0.8),
        roofDetail: "chimneys",
      };
    case "brick":
      return {
        ...base,
        wall: pick(WALL_PALETTES.brick, roll(5)),
        trim: "#F6EBD2",
        windows:
          building.height >= MANSION_HEIGHT
            ? ATLAS_ROWS.mansion
            : WINDOW_PAIRS.brick[roll(6) < 0.8 ? 0 : 1],
        cornice: true,
        roofShape: roofShape(roll(8), pitched * 0.5, 0.75),
        roofDetail: "chimneys",
      };
    case "stucco":
      return {
        ...base,
        wall: pick(WALL_PALETTES.stucco, roll(5)),
        trim: "#FFFFFF",
        windows: WINDOW_PAIRS.stucco[roll(6) < 0.75 ? 0 : 1],
        cornice: true,
        roofShape: roofShape(roll(8), 0, 0.45),
        roofDetail: roll(7) < 0.5 ? "chimneys" : "plant",
      };
    case "civic":
      return {
        ...base,
        wall: pick(WALL_PALETTES.civic, roll(5)),
        trim: "#F6F0E2",
        windows: WINDOW_PAIRS.civic[roll(6) < 0.6 ? 0 : 1],
        cornice: true,
        roofDetail: "plant",
      };
    case "gothic":
      return {
        ...base,
        wall: building.height > 20 ? "#CFA766" : "#DCC08A",
        trim: "#E9CE94",
        roof: "#3E4A5C",
        windows: ATLAS_ROWS.gothic,
        shops: false,
        cornice: true,
        roofDetail: "none",
      };
    case "glass":
      return {
        ...base,
        wall: pick(WALL_PALETTES.glass, roll(5)),
        trim: "#E8EEF2",
        roof: "#7A818C",
        windows: ATLAS_ROWS.glass,
        cornice: false,
        roofDetail: "plant",
      };
    case "office":
      return {
        ...base,
        wall: pick(WALL_PALETTES.office, roll(5)),
        trim: "#F4F4F0",
        windows: ATLAS_ROWS.office,
        cornice: roll(6) < 0.5,
        roofDetail: "plant",
      };
  }
}

function roofShape(unit: number, pitched: number, mansard: number): RoofShape {
  return unit < pitched ? "pitched" : unit < mansard ? "mansard" : "flat";
}

function facadeKind(
  building: Building,
  roll: (salt: number) => number,
  stucco?: boolean,
): FacadeKind {
  const kind = rolledKind(building, roll(1));
  if (stucco === undefined) return kind;
  if (stucco) return kind === "townhouse" && roll(2) >= shopChance(kind) ? "stucco" : kind;
  return kind === "stucco" ? "townhouse" : kind;
}

function rolledKind(building: Building, unit: number): FacadeKind {
  if (building.height >= TALL_GLASS_HEIGHT) return unit < 0.6 ? "glass" : "office";
  const area = footprintArea(building);
  if (area >= CIVIC_AREA && building.height >= 14) {
    return unit < 0.3 ? "civic" : unit < 0.6 ? "brick" : unit < 0.8 ? "office" : "stucco";
  }
  if (area <= TOWNHOUSE_AREA && building.height < 22) {
    return unit < 0.45 ? "townhouse" : unit < 0.85 ? "brick" : "stucco";
  }
  return unit < 0.4 ? "brick" : unit < 0.65 ? "townhouse" : unit < 0.9 ? "stucco" : "civic";
}

export function groundRow(style: FacadeStyle): number {
  return style.shops ? ATLAS_ROWS.shopfront + (style.sign + 0.5) / SIGN_COLORS.length : NO_ATLAS;
}

function kindAllowsShops(kind: FacadeKind): boolean {
  return kind !== "gothic" && kind !== "glass";
}

function shopChance(kind: FacadeKind): number {
  return kind === "civic" ? 0.2 : kind === "office" ? 0.5 : 0.85;
}

export const PLINTH_STONE = new Color("#8E8577");
const FELT = new Color("#566078");
const FELT_ROOF_SHARE = 0.3;

export function feltColor(roof: string): Color {
  return FELT.clone().lerp(new Color(roof), FELT_ROOF_SHARE);
}
