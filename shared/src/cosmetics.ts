import { TUNING_PART_IDS, TUNING_PARTS, type TuningPartId } from "./tuning.ts";

export const COSMETIC_KINDS = ["paint", "roofSign", "trail", "horn", "outfit"] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];

export const COSMETIC_IDS = [
  "paintRacingGreen",
  "paintPillarBoxRed",
  "paintThamesTeal",
  "paintMidnightPurple",
  "roofSignNeonPink",
  "roofSignLime",
  "roofSignIceBlue",
  "roofSignGold",
  "trailCyan",
  "trailMagenta",
  "trailLime",
  "trailOrange",
  "hornBugle",
  "hornDuck",
  "hornBus",
  "hornFoghorn",
  "outfitNavyBlazer",
  "outfitTweedBrown",
  "outfitHiVis",
  "outfitOxfordRed",
] as const;
export type CosmeticId = (typeof COSMETIC_IDS)[number];

export interface Cosmetic {
  id: CosmeticId;
  kind: CosmeticKind;
  name: string;
  price: number;
  value: string;
}

export const COSMETICS: Record<CosmeticId, Cosmetic> = {
  paintRacingGreen: {
    id: "paintRacingGreen",
    kind: "paint",
    name: "Racing Green",
    price: 200,
    value: "#1e5b3a",
  },
  paintPillarBoxRed: {
    id: "paintPillarBoxRed",
    kind: "paint",
    name: "Pillar-Box Red",
    price: 220,
    value: "#d50a0a",
  },
  paintThamesTeal: {
    id: "paintThamesTeal",
    kind: "paint",
    name: "Thames Teal",
    price: 230,
    value: "#1f7a7a",
  },
  paintMidnightPurple: {
    id: "paintMidnightPurple",
    kind: "paint",
    name: "Midnight Purple",
    price: 250,
    value: "#2e1a47",
  },
  roofSignNeonPink: {
    id: "roofSignNeonPink",
    kind: "roofSign",
    name: "Neon Pink Sign",
    price: 80,
    value: "#ff2e9a",
  },
  roofSignLime: {
    id: "roofSignLime",
    kind: "roofSign",
    name: "Lime Sign",
    price: 90,
    value: "#b6ff1a",
  },
  roofSignIceBlue: {
    id: "roofSignIceBlue",
    kind: "roofSign",
    name: "Ice Blue Sign",
    price: 100,
    value: "#8fd8ff",
  },
  roofSignGold: {
    id: "roofSignGold",
    kind: "roofSign",
    name: "Gold Sign",
    price: 120,
    value: "#d4af37",
  },
  trailCyan: { id: "trailCyan", kind: "trail", name: "Cyan Trail", price: 200, value: "#22d3ee" },
  trailMagenta: {
    id: "trailMagenta",
    kind: "trail",
    name: "Magenta Trail",
    price: 280,
    value: "#ff3df0",
  },
  trailLime: { id: "trailLime", kind: "trail", name: "Lime Trail", price: 340, value: "#a3ff12" },
  trailOrange: {
    id: "trailOrange",
    kind: "trail",
    name: "Orange Trail",
    price: 400,
    value: "#ff7a1a",
  },
  hornBugle: { id: "hornBugle", kind: "horn", name: "Bugle", price: 100, value: "bugle" },
  hornDuck: { id: "hornDuck", kind: "horn", name: "Duck", price: 120, value: "duck" },
  hornBus: { id: "hornBus", kind: "horn", name: "Bus", price: 135, value: "bus" },
  hornFoghorn: { id: "hornFoghorn", kind: "horn", name: "Foghorn", price: 150, value: "foghorn" },
  outfitNavyBlazer: {
    id: "outfitNavyBlazer",
    kind: "outfit",
    name: "Navy Blazer",
    price: 150,
    value: "#1f2a44",
  },
  outfitTweedBrown: {
    id: "outfitTweedBrown",
    kind: "outfit",
    name: "Tweed Brown",
    price: 120,
    value: "#6b4f2a",
  },
  outfitHiVis: {
    id: "outfitHiVis",
    kind: "outfit",
    name: "Hi-Vis",
    price: 100,
    value: "#e6ff00",
  },
  outfitOxfordRed: {
    id: "outfitOxfordRed",
    kind: "outfit",
    name: "Oxford Red",
    price: 200,
    value: "#7a1f2b",
  },
};

export type CosmeticLoadout = Partial<Record<CosmeticKind, CosmeticId>>;

export type ShopItemId = TuningPartId | CosmeticId;

export const SHOP_ITEM_IDS: readonly ShopItemId[] = [...TUNING_PART_IDS, ...COSMETIC_IDS];

export function isShopItemId(value: string): value is ShopItemId {
  return (SHOP_ITEM_IDS as readonly string[]).includes(value);
}

export function isTuningPart(id: ShopItemId): id is TuningPartId {
  return id in TUNING_PARTS;
}

export function shopPrice(id: ShopItemId): number {
  if (id in TUNING_PARTS) return TUNING_PARTS[id as TuningPartId].price;
  return COSMETICS[id as CosmeticId].price;
}
