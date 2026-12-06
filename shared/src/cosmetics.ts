import partNodePattern from "./partNode.json" with { type: "json" };
import { PERSONA_PIECE_IDS, PERSONA_PIECES, type PersonaPieceId } from "./persona.ts";
import { CAR_IDS, CARS, type CarId } from "./roster.ts";
import { TUNING_PART_IDS, TUNING_PARTS, type TuningPartId } from "./tuning.ts";

export const STYLE_KINDS = [
  "paint",
  "roofSign",
  "trail",
  "horn",
  "finish",
  "windowTint",
  "lightTint",
  "decalBand",
  "decalStripe",
  "decalGraphic",
] as const;
export type StyleKind = (typeof STYLE_KINDS)[number];

export const PART_SLOTS = [
  "frontBumper",
  "rearBumper",
  "skirts",
  "hood",
  "spoiler",
  "rims",
  "tyres",
  "mirrors",
  "exhaust",
] as const;
export type PartSlot = (typeof PART_SLOTS)[number];

const PART_NODE = new RegExp(partNodePattern.pattern);

export function partNode(name: string): [PartSlot, number] | undefined {
  const match = PART_NODE.exec(name);
  const slot = PART_SLOTS.find((candidate) => candidate === match?.[1]);
  return slot && [slot, Number(match![2])];
}

// Append-only (see encodeBuild): never remove or reorder kinds or ids. A new kind goes at the end of
// COSMETIC_KINDS, after PART_SLOTS; a new id goes at the end of COSMETIC_IDS. At most 35 ids per kind.
export const COSMETIC_KINDS = [...STYLE_KINDS, ...PART_SLOTS] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];

export const PAINT_FINISHES = ["gloss", "metallic", "pearl", "matte"] as const;
export type PaintFinish = (typeof PAINT_FINISHES)[number];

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
  "finishMetallic",
  "finishPearl",
  "finishMatte",
  "windowTintSmoke",
  "windowTintBronze",
  "windowTintBlue",
  "lightTintIce",
  "lightTintAmber",
  "lightTintViolet",
  "bandOff",
  "bandRacing",
  "stripeTwinWhite",
  "stripeTwinBlack",
  "stripeSpeed",
  "graphicFlames",
  "graphicNumber",
  "graphicBolt",
  "frontBumperSport",
  "rearBumperDiffuser",
  "skirtsSport",
  "hoodScoop",
  "spoilerLip",
  "spoilerDelete",
  "rimsDish",
  "rimsSplit",
  "tyresLow",
  "tyresBalloon",
  "exhaustOval",
  "rimsWire",
  "spoilerWing",
  "paintTaxiBlack",
  "paintRoyalBlue",
  "paintBubblegum",
  "paintCream",
  "paintBurntOrange",
  "paintMint",
  "roofSignViolet",
  "roofSignWhite",
  "trailGold",
  "trailWhite",
  "hornChime",
  "hornTuk",
  "windowTintGreen",
  "lightTintRose",
  "bandChevron",
  "stripeTwinGold",
  "stripeSide",
  "graphicUnionJack",
  "graphicCheckers",
  "graphicStars",
] as const;
export type CosmeticId = (typeof COSMETIC_IDS)[number];

export interface Cosmetic {
  id: CosmeticId;
  kind: CosmeticKind;
  name: string;
  price: number;
  value: string;
  cars?: readonly CarId[];
}

const CAB_ONLY: readonly CarId[] = ["cabbie"];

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
  finishMetallic: {
    id: "finishMetallic",
    kind: "finish",
    name: "Metallic",
    price: 150,
    value: "metallic",
  },
  finishPearl: { id: "finishPearl", kind: "finish", name: "Pearl", price: 220, value: "pearl" },
  finishMatte: { id: "finishMatte", kind: "finish", name: "Matte", price: 180, value: "matte" },
  windowTintSmoke: {
    id: "windowTintSmoke",
    kind: "windowTint",
    name: "Smoke Tint",
    price: 90,
    value: "#050608",
  },
  windowTintBronze: {
    id: "windowTintBronze",
    kind: "windowTint",
    name: "Bronze Tint",
    price: 110,
    value: "#3a2410",
  },
  windowTintBlue: {
    id: "windowTintBlue",
    kind: "windowTint",
    name: "Blue Tint",
    price: 110,
    value: "#0c2a4a",
  },
  lightTintIce: {
    id: "lightTintIce",
    kind: "lightTint",
    name: "Ice Lamps",
    price: 80,
    value: "#cfe6ff",
  },
  lightTintAmber: {
    id: "lightTintAmber",
    kind: "lightTint",
    name: "Amber Lamps",
    price: 80,
    value: "#ffbf5e",
  },
  lightTintViolet: {
    id: "lightTintViolet",
    kind: "lightTint",
    name: "Violet Lamps",
    price: 120,
    value: "#c7a3ff",
  },
  bandOff: {
    id: "bandOff",
    kind: "decalBand",
    name: "No Chequers",
    price: 40,
    value: "off",
    cars: CAB_ONLY,
  },
  bandRacing: {
    id: "bandRacing",
    kind: "decalBand",
    name: "Racing Chequers",
    price: 160,
    value: "racing",
    cars: CAB_ONLY,
  },
  stripeTwinWhite: {
    id: "stripeTwinWhite",
    kind: "decalStripe",
    name: "Twin Stripes White",
    price: 180,
    value: "twin:#f5f5f5",
    cars: CAB_ONLY,
  },
  stripeTwinBlack: {
    id: "stripeTwinBlack",
    kind: "decalStripe",
    name: "Twin Stripes Black",
    price: 180,
    value: "twin:#1b1b1f",
    cars: CAB_ONLY,
  },
  stripeSpeed: {
    id: "stripeSpeed",
    kind: "decalStripe",
    name: "Speed Stripe",
    price: 140,
    value: "speed:#1b1b1f",
    cars: CAB_ONLY,
  },
  graphicFlames: {
    id: "graphicFlames",
    kind: "decalGraphic",
    name: "Flames",
    price: 260,
    value: "flames:#ff6a00",
    cars: CAB_ONLY,
  },
  graphicNumber: {
    id: "graphicNumber",
    kind: "decalGraphic",
    name: "Race Number 07",
    price: 150,
    value: "number:#1b1b1f",
    cars: CAB_ONLY,
  },
  graphicBolt: {
    id: "graphicBolt",
    kind: "decalGraphic",
    name: "Lightning Bolt",
    price: 200,
    value: "bolt:#5b2bc2",
    cars: CAB_ONLY,
  },
  frontBumperSport: {
    id: "frontBumperSport",
    kind: "frontBumper",
    name: "Sport Splitter",
    price: 220,
    value: "1",
    cars: CAB_ONLY,
  },
  rearBumperDiffuser: {
    id: "rearBumperDiffuser",
    kind: "rearBumper",
    name: "Diffuser",
    price: 200,
    value: "1",
    cars: CAB_ONLY,
  },
  skirtsSport: {
    id: "skirtsSport",
    kind: "skirts",
    name: "Sport Skirts",
    price: 180,
    value: "1",
    cars: CAB_ONLY,
  },
  hoodScoop: {
    id: "hoodScoop",
    kind: "hood",
    name: "Scoop Bonnet",
    price: 240,
    value: "1",
    cars: CAB_ONLY,
  },
  spoilerLip: {
    id: "spoilerLip",
    kind: "spoiler",
    name: "Lip Spoiler",
    price: 120,
    value: "1",
  },
  spoilerDelete: {
    id: "spoilerDelete",
    kind: "spoiler",
    name: "Spoiler Delete",
    price: 60,
    value: "2",
  },
  rimsDish: {
    id: "rimsDish",
    kind: "rims",
    name: "Dish Rims",
    price: 200,
    value: "1",
  },
  rimsSplit: {
    id: "rimsSplit",
    kind: "rims",
    name: "Split Six Rims",
    price: 260,
    value: "2",
  },
  tyresLow: {
    id: "tyresLow",
    kind: "tyres",
    name: "Low Profile",
    price: 140,
    value: "1",
  },
  tyresBalloon: {
    id: "tyresBalloon",
    kind: "tyres",
    name: "Balloon Tyres",
    price: 140,
    value: "2",
  },
  exhaustOval: {
    id: "exhaustOval",
    kind: "exhaust",
    name: "Oval Tip",
    price: 110,
    value: "1",
  },
  rimsWire: {
    id: "rimsWire",
    kind: "rims",
    name: "Wire Wheels",
    price: 240,
    value: "3",
  },
  spoilerWing: {
    id: "spoilerWing",
    kind: "spoiler",
    name: "Big Wing",
    price: 180,
    value: "3",
  },
  paintTaxiBlack: {
    id: "paintTaxiBlack",
    kind: "paint",
    name: "Taxi Black",
    price: 200,
    value: "#17181c",
  },
  paintRoyalBlue: {
    id: "paintRoyalBlue",
    kind: "paint",
    name: "Royal Blue",
    price: 220,
    value: "#1f3fa8",
  },
  paintBubblegum: {
    id: "paintBubblegum",
    kind: "paint",
    name: "Bubblegum",
    price: 240,
    value: "#ff6fb1",
  },
  paintCream: {
    id: "paintCream",
    kind: "paint",
    name: "Clotted Cream",
    price: 200,
    value: "#f2e6c9",
  },
  paintBurntOrange: {
    id: "paintBurntOrange",
    kind: "paint",
    name: "Burnt Orange",
    price: 230,
    value: "#e2621b",
  },
  paintMint: {
    id: "paintMint",
    kind: "paint",
    name: "Mint Choc",
    price: 240,
    value: "#7fd8b4",
  },
  roofSignViolet: {
    id: "roofSignViolet",
    kind: "roofSign",
    name: "Violet Sign",
    price: 100,
    value: "#a66bff",
  },
  roofSignWhite: {
    id: "roofSignWhite",
    kind: "roofSign",
    name: "Bright White",
    price: 90,
    value: "#f4f7ff",
  },
  trailGold: {
    id: "trailGold",
    kind: "trail",
    name: "Gold Trail",
    price: 400,
    value: "#ffcf33",
  },
  trailWhite: {
    id: "trailWhite",
    kind: "trail",
    name: "Ghost Trail",
    price: 260,
    value: "#eef4ff",
  },
  hornChime: {
    id: "hornChime",
    kind: "horn",
    name: "Ice-Cream Chime",
    price: 150,
    value: "chime",
  },
  hornTuk: {
    id: "hornTuk",
    kind: "horn",
    name: "Tuk-Tuk Beep",
    price: 110,
    value: "tuk",
  },
  windowTintGreen: {
    id: "windowTintGreen",
    kind: "windowTint",
    name: "Bottle Green",
    price: 100,
    value: "#0f3a26",
  },
  lightTintRose: {
    id: "lightTintRose",
    kind: "lightTint",
    name: "Rose Lamps",
    price: 110,
    value: "#ff9fc0",
  },
  bandChevron: {
    id: "bandChevron",
    kind: "decalBand",
    name: "Chevron Band",
    price: 160,
    value: "chevron",
    cars: CAB_ONLY,
  },
  stripeTwinGold: {
    id: "stripeTwinGold",
    kind: "decalStripe",
    name: "Gold Twin",
    price: 180,
    value: "twin:#d4af37",
    cars: CAB_ONLY,
  },
  stripeSide: {
    id: "stripeSide",
    kind: "decalStripe",
    name: "Side Sweep",
    price: 160,
    value: "sweep:#f5f5f5",
    cars: CAB_ONLY,
  },
  graphicUnionJack: {
    id: "graphicUnionJack",
    kind: "decalGraphic",
    name: "Union Flag",
    price: 260,
    value: "flag:#ffffff",
    cars: CAB_ONLY,
  },
  graphicCheckers: {
    id: "graphicCheckers",
    kind: "decalGraphic",
    name: "Finish Line",
    price: 200,
    value: "finish:#1b1b1f",
    cars: CAB_ONLY,
  },
  graphicStars: {
    id: "graphicStars",
    kind: "decalGraphic",
    name: "Star Shower",
    price: 220,
    value: "stars:#ffd23f",
    cars: CAB_ONLY,
  },
};

export type CosmeticLoadout = Partial<Record<CosmeticKind, CosmeticId>>;
export type StyleLoadout = Partial<Record<StyleKind, CosmeticId>>;
export type PartLoadout = Partial<Record<PartSlot, CosmeticId>>;

export function isPartSlot(kind: string): kind is PartSlot {
  return (PART_SLOTS as readonly string[]).includes(kind);
}

export function fitsCar(id: CosmeticId, car: CarId): boolean {
  return COSMETICS[id].cars?.includes(car) ?? true;
}

export type ShopItemId = TuningPartId | CosmeticId | PersonaPieceId | CarId;

export const SHOP_ITEM_IDS: readonly ShopItemId[] = [
  ...TUNING_PART_IDS,
  ...COSMETIC_IDS,
  ...PERSONA_PIECE_IDS,
  ...CAR_IDS,
];

export function isShopItemId(value: string): value is ShopItemId {
  return (SHOP_ITEM_IDS as readonly string[]).includes(value);
}

export function isTuningPart(id: ShopItemId): id is TuningPartId {
  return id in TUNING_PARTS;
}

export function isPersonaPiece(id: ShopItemId): id is PersonaPieceId {
  return id in PERSONA_PIECES;
}

export function isCar(id: ShopItemId): id is CarId {
  return id in CARS;
}

export function ownsCar(owned: ReadonlySet<string>, car: CarId): boolean {
  return CARS[car].price === 0 || owned.has(car);
}

export function shopPrice(id: ShopItemId): number {
  if (isCar(id)) return CARS[id].price;
  if (isTuningPart(id)) return TUNING_PARTS[id].price;
  if (isPersonaPiece(id)) return PERSONA_PIECES[id].price;
  return COSMETICS[id].price;
}
