import { z } from "zod";
import skins from "./skins.json" with { type: "json" };

export const PERSONA_BODIES = ["male", "female"] as const;
export type PersonaBody = (typeof PERSONA_BODIES)[number];

// Personas are stored by position (see encodePersona): bump PERSONA_VERSION when a slot, a trait or
// an item's place within its slot changes.
export const PERSONA_SLOTS = [
  "hair",
  "beard",
  "hat",
  "glasses",
  "top",
  "bottom",
  "shoes",
  "gloves",
] as const;
export type PersonaSlot = (typeof PERSONA_SLOTS)[number];

export const REQUIRED_SLOTS: readonly PersonaSlot[] = ["top", "bottom", "shoes"];

export const PERSONA_PIECE_IDS = [
  "hair_neat",
  "hair_spiky",
  "hair_tousled",
  "hair_ponytail",
  "hair_bob",
  "hair_buzz",
  "hair_curly",
  "hair_long_wavy",
  "beard_moustache",
  "beard_goatee",
  "beard_chin",
  "beard_short",
  "beard_full",
  "beard_long",
  "beard_braid",
  "hat_flat_cap",
  "hat_cap_plain",
  "hat_beanie",
  "hat_cap_checker",
  "glasses_rimmed",
  "glasses_sunglasses",
  "glasses_heart",
  "top_tshirt",
  "top_tank",
  "top_open_shirt",
  "top_hoodie",
  "top_bomber",
  "top_crop_jacket",
  "top_crop_star",
  "top_blazer",
  "top_tweed_jacket",
  "top_hivis",
  "top_oxford",
  "bottom_jeans",
  "bottom_chinos",
  "bottom_denim_shorts",
  "bottom_cargo",
  "bottom_pleated_skirt",
  "shoes_sneakers",
  "shoes_boots",
  "shoes_dress",
  "shoes_lightning",
  "gloves_fingerless",
] as const;
export type PersonaPieceId = (typeof PERSONA_PIECE_IDS)[number];

export const SKIN_SHEET = skins.sheet;
export const SKIN_ROWS = skins.rows;

export function pieceSkin(piece: PersonaPieceId): number | undefined {
  const row = (skins.pieces as readonly string[]).indexOf(piece);
  return row < 0 ? undefined : row;
}

export function pieceModel(piece: PersonaPieceId): string {
  return pieceSkin(piece) === undefined ? piece : skins.model;
}

type TraitRow = readonly [piece: PersonaPieceId, name: string, price: number];
type ClothRow = readonly [
  piece: PersonaPieceId,
  variant: string,
  name: string,
  color: string,
  price: number,
  second?: string,
];

// A row's sixth entry is its second colour: the areas a painted skin marks for it take that colour, not the first.
// Hair rows take `Persona.hairColor` and beard rows `Persona.beardColor`; every other row is one
// model in one fixed colour.
const ITEM_ROWS = [
  ["hair_neat", "Neat", 0],
  ["hair_spiky", "Spiky", 0],
  ["hair_tousled", "Tousled", 0],
  ["hair_ponytail", "Ponytail", 0],
  ["hair_bob", "Bob", 0],
  ["hair_buzz", "Buzz Cut", 0],
  ["hair_curly", "Curly", 120],
  ["hair_long_wavy", "Long Wavy", 150],
  ["beard_moustache", "Moustache", 0],
  ["beard_goatee", "Goatee", 0],
  ["beard_chin", "Chin Goatee", 0],
  ["beard_short", "Short Beard", 0],
  ["beard_full", "Full Beard", 0],
  ["beard_long", "Long Beard", 0],
  ["beard_braid", "Braided Beard", 0],
  ["hat_flat_cap", "brown", "Brown Flat Cap", "#8a5a3c", 0],
  ["hat_flat_cap", "charcoal", "Charcoal Flat Cap", "#3a3a40", 60],
  ["hat_cap_plain", "blue", "Blue Cap", "#3f88c5", 0],
  ["hat_cap_plain", "black", "Black Cap", "#1b1b1f", 40],
  ["hat_cap_plain", "red", "Red Cap", "#e94f37", 40],
  ["hat_cap_plain", "white", "White Cap", "#f4f1ea", 40],
  ["hat_beanie", "teal", "Teal Beanie", "#1f7a7a", 100],
  ["hat_beanie", "mustard", "Mustard Beanie", "#f2a33a", 100],
  ["hat_beanie", "black", "Black Beanie", "#1b1b1f", 100],
  ["hat_beanie", "pink", "Pink Beanie", "#ff5fa2", 120],
  ["hat_cap_checker", "red", "Red Checker Cap", "#e94f37", 180],
  ["hat_cap_checker", "blue", "Blue Checker Cap", "#3f88c5", 180],
  ["glasses_rimmed", "black", "Black Glasses", "#1b1b1f", 0],
  ["glasses_rimmed", "tortoise", "Tortoise Glasses", "#6b4423", 60],
  ["glasses_sunglasses", "black", "Black Sunglasses", "#1b1b1f", 120],
  ["glasses_sunglasses", "white", "White Sunglasses", "#f4f1ea", 140],
  ["glasses_sunglasses", "red", "Red Sunglasses", "#e94f37", 140],
  ["glasses_heart", "pink", "Pink Heart Shades", "#ff5fa2", 220],
  ["glasses_heart", "red", "Red Heart Shades", "#e94f37", 220],
  ["glasses_heart", "purple", "Purple Heart Shades", "#7a3cff", 240],
  ["top_tshirt", "white", "White T-Shirt", "#f4f1ea", 0],
  ["top_tshirt", "blue", "Blue T-Shirt", "#3f88c5", 0],
  ["top_tshirt", "red", "Red T-Shirt", "#e94f37", 0],
  ["top_tshirt", "black", "Black T-Shirt", "#1b1b1f", 0],
  ["top_tshirt", "yellow", "Yellow T-Shirt", "#f5d547", 40],
  ["top_tshirt", "green", "Green T-Shirt", "#44633f", 40],
  ["top_tshirt", "pink", "Pink T-Shirt", "#ff5fa2", 40],
  ["top_tank", "white", "White Tank Top", "#f4f1ea", 0],
  ["top_tank", "orange", "Orange Tank Top", "#f2a33a", 0],
  ["top_tank", "black", "Black Tank Top", "#1b1b1f", 0],
  ["top_tank", "teal", "Teal Tank Top", "#1f7a7a", 40],
  ["top_open_shirt", "red", "Red Open Shirt", "#e94f37", 0],
  ["top_open_shirt", "blue", "Blue Open Shirt", "#3f88c5", 0],
  ["top_open_shirt", "green", "Green Open Shirt", "#44633f", 40],
  ["top_hoodie", "purple", "Purple Hoodie", "#7a3cff", 150],
  ["top_hoodie", "grey", "Grey Hoodie", "#6f7680", 150],
  ["top_hoodie", "black", "Black Hoodie", "#1b1b1f", 150],
  ["top_hoodie", "teal", "Teal Hoodie", "#1f7a7a", 150],
  ["top_hoodie", "pink", "Pink Hoodie", "#ff5fa2", 170],
  ["top_bomber", "olive", "Olive Bomber", "#44633f", 220],
  ["top_bomber", "black", "Black Bomber", "#1b1b1f", 220],
  ["top_bomber", "navy", "Navy Bomber", "#1f2a44", 220],
  ["top_bomber", "orange", "Orange Bomber", "#f2a33a", 240],
  ["top_crop_jacket", "yellow", "Yellow Crop Jacket", "#f5d547", 200],
  ["top_crop_jacket", "pink", "Pink Crop Jacket", "#ff5fa2", 200],
  ["top_crop_jacket", "white", "White Crop Jacket", "#f4f1ea", 200],
  ["top_crop_star", "white", "White Star Crop Top", "#f4f1ea", 180],
  ["top_crop_star", "pink", "Pink Star Crop Top", "#ff5fa2", 180],
  ["top_crop_star", "black", "Black Star Crop Top", "#1b1b1f", 180],
  ["top_blazer", "navy", "Navy Blazer", "#1f2a44", 150],
  ["top_blazer", "charcoal", "Charcoal Blazer", "#3a3a40", 150],
  ["top_blazer", "wine", "Wine Blazer", "#7a1f2b", 170],
  ["top_blazer", "gold", "Gold Blazer", "#c9a227", 400],
  ["top_tweed_jacket", "brown", "Brown Tweed Jacket", "#8a5a3c", 120],
  ["top_tweed_jacket", "grey", "Grey Tweed Jacket", "#6f7680", 120],
  ["top_tweed_jacket", "green", "Green Tweed Jacket", "#44633f", 120],
  ["top_hivis", "grey", "Hi-Vis Vest", "#6f7680", 100],
  ["top_hivis", "black", "Night Shift Hi-Vis", "#1b1b1f", 100],
  ["top_oxford", "red", "Oxford Red Varsity", "#7a1f2b", 200, "#f4f1ea"],
  ["top_oxford", "navy", "Navy Varsity", "#1f2a44", 200, "#f4f1ea"],
  ["top_oxford", "green", "Green Varsity", "#44633f", 200, "#f2d48a"],
  ["bottom_jeans", "blue", "Blue Jeans", "#3a5f9a", 0],
  ["bottom_jeans", "navy", "Dark Jeans", "#1f2a44", 0],
  ["bottom_jeans", "black", "Black Jeans", "#1b1b1f", 0],
  ["bottom_jeans", "light", "Light Jeans", "#8fb4dc", 40],
  ["bottom_chinos", "beige", "Beige Chinos", "#c9b48a", 0],
  ["bottom_chinos", "navy", "Navy Chinos", "#1f2a44", 0],
  ["bottom_chinos", "olive", "Olive Chinos", "#44633f", 40],
  ["bottom_chinos", "grey", "Grey Chinos", "#6f7680", 40],
  ["bottom_denim_shorts", "light", "Light Denim Shorts", "#8fb4dc", 0],
  ["bottom_denim_shorts", "blue", "Blue Denim Shorts", "#3a5f9a", 0],
  ["bottom_denim_shorts", "black", "Black Denim Shorts", "#1b1b1f", 40],
  ["bottom_cargo", "khaki", "Khaki Cargo Trousers", "#8a8a4f", 120],
  ["bottom_cargo", "black", "Black Cargo Trousers", "#1b1b1f", 120],
  ["bottom_cargo", "grey", "Grey Cargo Trousers", "#6f7680", 120],
  ["bottom_pleated_skirt", "red", "Red Pleated Skirt", "#e94f37", 120],
  ["bottom_pleated_skirt", "navy", "Navy Pleated Skirt", "#1f2a44", 120],
  ["bottom_pleated_skirt", "black", "Black Pleated Skirt", "#1b1b1f", 120],
  ["bottom_pleated_skirt", "pink", "Pink Pleated Skirt", "#ff5fa2", 140],
  ["shoes_sneakers", "white", "White Sneakers", "#f4f1ea", 0],
  ["shoes_sneakers", "green", "Green Sneakers", "#44633f", 0],
  ["shoes_sneakers", "black", "Black Sneakers", "#1b1b1f", 0],
  ["shoes_sneakers", "red", "Red Sneakers", "#e94f37", 40],
  ["shoes_sneakers", "blue", "Blue Sneakers", "#3f88c5", 40],
  ["shoes_boots", "black", "Black Boots", "#1b1b1f", 100],
  ["shoes_boots", "brown", "Brown Boots", "#6b4423", 100],
  ["shoes_dress", "brown", "Brown Dress Shoes", "#6b4423", 140],
  ["shoes_dress", "black", "Black Dress Shoes", "#1b1b1f", 140],
  ["shoes_lightning", "red", "Red Lightning Kicks", "#e94f37", 260],
  ["shoes_lightning", "blue", "Blue Lightning Kicks", "#3f88c5", 260],
  ["gloves_fingerless", "black", "Black Fingerless Gloves", "#1b1b1f", 90],
  ["gloves_fingerless", "red", "Red Fingerless Gloves", "#e94f37", 110],
] as const satisfies readonly (TraitRow | ClothRow)[];

type RowId<Row> = Row extends readonly [infer Piece extends string, string, number]
  ? Piece
  : Row extends readonly [infer Piece extends string, infer Variant extends string, ...unknown[]]
    ? `${Piece}_${Variant}`
    : never;
export type PersonaItemId = RowId<(typeof ITEM_ROWS)[number]>;

export interface PersonaItem {
  id: PersonaItemId;
  piece: PersonaPieceId;
  slot: PersonaSlot;
  name: string;
  color: string | null;
  second: string | null;
  price: number;
}

function slotOf(id: PersonaPieceId): PersonaSlot {
  return PERSONA_SLOTS.find((slot) => id.startsWith(`${slot}_`))!;
}

function itemOf(row: TraitRow | ClothRow): PersonaItem {
  if (row.length === 3) {
    const [piece, name, price] = row;
    return {
      id: piece as PersonaItemId,
      piece,
      slot: slotOf(piece),
      name,
      color: null,
      second: null,
      price,
    };
  }
  const [piece, variant, name, color, price, second] = row;
  const id = `${piece}_${variant}` as PersonaItemId;
  return { id, piece, slot: slotOf(piece), name, color, second: second ?? null, price };
}

const ITEM_LIST: readonly PersonaItem[] = ITEM_ROWS.map(itemOf);

export const PERSONA_ITEM_IDS: readonly PersonaItemId[] = ITEM_LIST.map((item) => item.id);

export const PERSONA_ITEMS = Object.fromEntries(ITEM_LIST.map((item) => [item.id, item])) as Record<
  PersonaItemId,
  PersonaItem
>;

export const SLOT_ITEMS = Object.fromEntries(
  PERSONA_SLOTS.map((slot) => [
    slot,
    PERSONA_ITEM_IDS.filter((id) => PERSONA_ITEMS[id].slot === slot),
  ]),
) as Record<PersonaSlot, PersonaItemId[]>;

export const PIECE_ITEMS = Object.fromEntries(
  PERSONA_PIECE_IDS.map((piece) => [
    piece,
    PERSONA_ITEM_IDS.filter((id) => PERSONA_ITEMS[id].piece === piece),
  ]),
) as Record<PersonaPieceId, PersonaItemId[]>;

export function isPersonaItem(id: string): id is PersonaItemId {
  return Object.hasOwn(PERSONA_ITEMS, id);
}

export const SKIN_TONES = [
  "#f6d7c3",
  "#eac1a2",
  "#d9a47c",
  "#c68a5e",
  "#a96f45",
  "#8a5433",
  "#6b3f26",
  "#4a2b1a",
] as const;

export const HAIR_COLORS = [
  "#1a1a1a",
  "#3b2a1e",
  "#6b4423",
  "#a0622d",
  "#c46b2d",
  "#e0b060",
  "#f2e2a8",
  "#d9d9d9",
  "#e94f8a",
  "#3f88c5",
] as const;

export const EYE_COLORS = [
  "#3b2a1e",
  "#6b4423",
  "#3d6b4a",
  "#3f6f9f",
  "#6f7f8f",
  "#1a1a1a",
] as const;

// The first preset of each feature is the modelled face; the others are shape keys named
// `<feature>_<preset>` on the body mesh (tools/art/intake_core.py FACE_PRESETS).
export const FACE_PRESETS = {
  eyes: ["round", "wide", "narrow", "sleepy", "sharp", "big"],
  mouth: ["neutral", "wide", "small", "full", "smirk"],
  nose: ["button", "long", "broad", "pointed", "flat"],
} as const;
type FaceFeature = keyof typeof FACE_PRESETS;
export const FACE_FEATURES = ["eyes", "mouth", "nose"] as const satisfies readonly FaceFeature[];

export interface Persona {
  body: PersonaBody;
  skin: number;
  hairColor: number;
  beardColor: number;
  eyeColor: number;
  eyes: number;
  mouth: number;
  nose: number;
  wear: Partial<Record<PersonaSlot, PersonaItemId>>;
}

const DEFAULT_WEAR: Record<PersonaBody, Persona["wear"]> = {
  male: {
    hair: "hair_neat",
    top: "top_tshirt_blue",
    bottom: "bottom_jeans_blue",
    shoes: "shoes_sneakers_white",
  },
  female: {
    hair: "hair_bob",
    top: "top_tshirt_red",
    bottom: "bottom_jeans_blue",
    shoes: "shoes_sneakers_white",
  },
};

export function defaultPersona(body: PersonaBody): Persona {
  return {
    body,
    skin: 2,
    hairColor: 1,
    beardColor: 1,
    eyeColor: 0,
    eyes: 0,
    mouth: 0,
    nose: 0,
    wear: structuredClone(DEFAULT_WEAR[body]),
  };
}

export function bodyWears(body: PersonaBody, slot: PersonaSlot): boolean {
  return slot !== "beard" || body === "male";
}

export function ownsItem(id: PersonaItemId, owned: ReadonlySet<string>): boolean {
  return PERSONA_ITEMS[id].price === 0 || owned.has(id);
}

function inRange(value: number, size: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < size;
}

function kept(value: number, size: number, fallback: number): number {
  return inRange(value, size) ? value : fallback;
}

/**
 * Returns a persona the given owner may wear: unknown bodies, out-of-range indices, items in the
 * wrong slot, items the body cannot wear and items that are neither free nor in `owned` fall back
 * to `defaultPersona`; an empty required slot takes that default too. Optional slots are dropped,
 * never substituted.
 */
export function sanitisePersona(input: Persona, owned: ReadonlySet<string>): Persona {
  const body = PERSONA_BODIES.includes(input.body) ? input.body : "male";
  const base = defaultPersona(body);
  const wear: Persona["wear"] = {};
  for (const slot of PERSONA_SLOTS) {
    const worn = input.wear?.[slot];
    if (
      worn &&
      bodyWears(body, slot) &&
      isPersonaItem(worn) &&
      PERSONA_ITEMS[worn].slot === slot &&
      ownsItem(worn, owned)
    ) {
      wear[slot] = worn;
    } else if (REQUIRED_SLOTS.includes(slot)) {
      wear[slot] = base.wear[slot];
    }
  }
  return {
    body,
    skin: kept(input.skin, SKIN_TONES.length, base.skin),
    hairColor: kept(input.hairColor, HAIR_COLORS.length, base.hairColor),
    beardColor: kept(input.beardColor, HAIR_COLORS.length, base.beardColor),
    eyeColor: kept(input.eyeColor, EYE_COLORS.length, base.eyeColor),
    eyes: kept(input.eyes, FACE_PRESETS.eyes.length, 0),
    mouth: kept(input.mouth, FACE_PRESETS.mouth.length, 0),
    nose: kept(input.nose, FACE_PRESETS.nose.length, 0),
    wear,
  };
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}

/** A persona built from free items only, so any player may wear it. A beard takes the hair colour. */
export function randomPersona(random: () => number): Persona {
  const index = (size: number) => Math.floor(random() * size);
  const body = pick(PERSONA_BODIES, random);
  const hairColor = index(HAIR_COLORS.length);
  const wear: Persona["wear"] = {};
  for (const slot of PERSONA_SLOTS) {
    if (!bodyWears(body, slot)) continue;
    const free = SLOT_ITEMS[slot].filter((id) => PERSONA_ITEMS[id].price === 0);
    const optional = !REQUIRED_SLOTS.includes(slot);
    if (free.length === 0 || (optional && slot !== "hair" && random() < 0.7)) continue;
    wear[slot] = pick(free, random);
  }
  return {
    body,
    skin: index(SKIN_TONES.length),
    hairColor,
    beardColor: hairColor,
    eyeColor: index(EYE_COLORS.length),
    eyes: index(FACE_PRESETS.eyes.length),
    mouth: index(FACE_PRESETS.mouth.length),
    nose: index(FACE_PRESETS.nose.length),
    wear,
  };
}

const BASE = 36;
const PERSONA_VERSION = "3";
const SLOT_DIGITS = 2;
const SLOT_CAPACITY = BASE ** SLOT_DIGITS - 1;
const BODY_CODES: Record<PersonaBody, string> = { male: "m", female: "f" };
const TRAITS = ["skin", "hairColor", "beardColor", "eyeColor", "eyes", "mouth", "nose"] as const;
const PERSONA_PATTERN = new RegExp(
  `^${PERSONA_VERSION}([mf])([0-9a-z]{${TRAITS.length}})([0-9a-z]{${PERSONA_SLOTS.length * SLOT_DIGITS}})$`,
);

for (const slot of PERSONA_SLOTS) {
  if (SLOT_ITEMS[slot].length > SLOT_CAPACITY) {
    throw new Error(
      `Persona slot ${slot} has ${SLOT_ITEMS[slot].length} items; a slot holds ${SLOT_CAPACITY}`,
    );
  }
}

/**
 * Wire and storage form: version, body letter, one base-36 digit per trait (TRAITS order), then per
 * slot (PERSONA_SLOTS order) one two-digit base-36 number: the item's position in SLOT_ITEMS plus
 * one (00 = empty).
 */
export function encodePersona(persona: Persona): string {
  const traits = TRAITS.map((trait) => persona[trait].toString(BASE)).join("");
  const wear = PERSONA_SLOTS.map((slot) => {
    const worn = persona.wear[slot];
    const position = worn ? SLOT_ITEMS[slot].indexOf(worn) + 1 : 0;
    return position.toString(BASE).padStart(SLOT_DIGITS, "0");
  }).join("");
  return `${PERSONA_VERSION}${BODY_CODES[persona.body]}${traits}${wear}`;
}

function decodePersona(text: string): Persona {
  const [, code = "m", traits = "", slots = ""] = PERSONA_PATTERN.exec(text) ?? [];
  const digit = (source: string, at: number) => parseInt(source[at] ?? "0", BASE);
  const body = code === BODY_CODES.female ? "female" : "male";
  const wear: Persona["wear"] = {};
  PERSONA_SLOTS.forEach((slot, index) => {
    const at = index * SLOT_DIGITS;
    const item = SLOT_ITEMS[slot][parseInt(slots.slice(at, at + SLOT_DIGITS), BASE) - 1];
    if (item && bodyWears(body, slot)) wear[slot] = item;
  });
  const [skin, hairColor, beardColor, eyeColor, eyes, mouth, nose] = TRAITS.map((_, at) =>
    digit(traits, at),
  );
  return {
    body,
    skin: skin!,
    hairColor: hairColor!,
    beardColor: beardColor!,
    eyeColor: eyeColor!,
    eyes: eyes!,
    mouth: mouth!,
    nose: nose!,
    wear,
  };
}

/** Parses the wire form. The result is untrusted: pass it through `sanitisePersona`. */
export const personaSchema = z.string().regex(PERSONA_PATTERN).transform(decodePersona);
