import type { Building } from "@taxiworld/shared";
import { hash2, pick, ringCentroid, signedArea } from "./cityMath.ts";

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
} as const;
export const ATLAS_ROW_COUNT = 8;
export const NO_ATLAS = -1;

export interface FacadeStyle {
  kind: FacadeKind;
  wall: string;
  trim: string;
  roof: string;
  windows: number;
  shops: boolean;
  awning: string;
  cornice: boolean;
  roofDetail: "chimneys" | "plant" | "none";
}

export const TALL_GLASS_HEIGHT = 40;
const CIVIC_AREA = 1400;
const TOWNHOUSE_AREA = 320;

const PASTELS = ["#F29BB4", "#9FE0C2", "#B9A7F2", "#FFC79A", "#9CCFF5", "#FFE08A"];
const BRICKS = ["#C8553D", "#B5543F", "#A84B3A", "#C96A4A"];
const STUCCO = ["#F1DDB0", "#F4E8CF", "#EADBB8", "#F6F0E2"];
const STONE = ["#ECE6D6", "#F1DDB0", "#D9B77E", "#E4D3AE"];
const GLASS = ["#BFD8E6", "#C9DDE8", "#AFC9DA"];
const OFFICE = ["#E8E2D4", "#D9D2C3", "#CFD6DA", "#E9DCC4"];
const AWNINGS = ["#E2231A", "#2E9E45", "#1D7FD8", "#FF8A00", "#5B2BC2", "#F29BB4", "#1B1B1F"];
const ROOFS = ["#5A6272", "#4F5868", "#6B5E57", "#596273"];

export function footprintArea(building: Pick<Building, "footprint">): number {
  return Math.abs(signedArea(building.footprint));
}

export function facadeStyle(building: Building, override?: FacadeKind): FacadeStyle {
  const [cx, cy] = ringCentroid(building.footprint);
  const roll = (salt: number) => hash2(cx, cy, salt);
  const kind = override ?? facadeKind(building, roll(1));
  const shops = kindAllowsShops(kind) && roll(2) < shopChance(kind);
  const base = {
    kind,
    roof: pick(ROOFS, roll(3)),
    awning: pick(AWNINGS, roll(4)),
    shops,
  };
  switch (kind) {
    case "townhouse":
      return {
        ...base,
        wall: pick(PASTELS, roll(5)),
        trim: "#FFFFFF",
        windows: roll(6) < 0.7 ? ATLAS_ROWS.sash : ATLAS_ROWS.arched,
        cornice: true,
        roofDetail: "chimneys",
      };
    case "brick":
      return {
        ...base,
        wall: pick(BRICKS, roll(5)),
        trim: "#F1DDB0",
        windows: ATLAS_ROWS.sash,
        cornice: true,
        roofDetail: "chimneys",
      };
    case "stucco":
      return {
        ...base,
        wall: pick(STUCCO, roll(5)),
        trim: "#FFFFFF",
        windows: roll(6) < 0.5 ? ATLAS_ROWS.classical : ATLAS_ROWS.sash,
        cornice: true,
        roofDetail: roll(7) < 0.5 ? "chimneys" : "plant",
      };
    case "civic":
      return {
        ...base,
        wall: pick(STONE, roll(5)),
        trim: "#F6F0E2",
        windows: roll(6) < 0.6 ? ATLAS_ROWS.classical : ATLAS_ROWS.arched,
        cornice: true,
        roofDetail: "plant",
      };
    case "gothic":
      return {
        ...base,
        wall: building.height > 20 ? "#D9B77E" : "#E4D3AE",
        trim: "#F1DDB0",
        roof: "#3E4A5C",
        windows: ATLAS_ROWS.gothic,
        shops: false,
        cornice: true,
        roofDetail: "none",
      };
    case "glass":
      return {
        ...base,
        wall: pick(GLASS, roll(5)),
        trim: "#E8EEF2",
        roof: "#7A818C",
        windows: ATLAS_ROWS.glass,
        cornice: false,
        roofDetail: "plant",
      };
    case "office":
      return {
        ...base,
        wall: pick(OFFICE, roll(5)),
        trim: "#F4F4F0",
        windows: ATLAS_ROWS.office,
        cornice: roll(6) < 0.5,
        roofDetail: "plant",
      };
  }
}

function facadeKind(building: Building, unit: number): FacadeKind {
  if (building.height >= TALL_GLASS_HEIGHT) return unit < 0.6 ? "glass" : "office";
  const area = footprintArea(building);
  if (area >= CIVIC_AREA && building.height >= 14) {
    return unit < 0.55 ? "civic" : unit < 0.8 ? "office" : "stucco";
  }
  if (area <= TOWNHOUSE_AREA && building.height < 22) {
    return unit < 0.5 ? "townhouse" : unit < 0.8 ? "brick" : "stucco";
  }
  return unit < 0.3 ? "stucco" : unit < 0.55 ? "brick" : unit < 0.75 ? "townhouse" : "civic";
}

function kindAllowsShops(kind: FacadeKind): boolean {
  return kind !== "gothic" && kind !== "glass";
}

function shopChance(kind: FacadeKind): number {
  return kind === "civic" ? 0.25 : kind === "office" ? 0.4 : 0.7;
}
