import { z } from "zod";

export const PERSONA_BODIES = ["male", "female"] as const;
export type PersonaBody = (typeof PERSONA_BODIES)[number];

// Append-only (see encodePersona): never remove or reorder slots, piece ids, palettes or presets.
export const PERSONA_SLOTS = [
  "hair",
  "hat",
  "glasses",
  "top",
  "bottom",
  "shoes",
  "gloves",
  "bag",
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
  "bag_backpack",
  "bag_shopping",
] as const;
export type PersonaPieceId = (typeof PERSONA_PIECE_IDS)[number];

export interface PersonaPiece {
  id: PersonaPieceId;
  slot: PersonaSlot;
  name: string;
  price: number;
}

const PIECE_ROWS: readonly [PersonaPieceId, string, number][] = [
  ["hair_neat", "Neat", 0],
  ["hair_spiky", "Spiky", 0],
  ["hair_tousled", "Tousled", 0],
  ["hair_ponytail", "Ponytail", 0],
  ["hair_bob", "Bob", 0],
  ["hair_buzz", "Buzz Cut", 0],
  ["hair_curly", "Curly", 120],
  ["hair_long_wavy", "Long Wavy", 150],
  ["hat_flat_cap", "Flat Cap", 0],
  ["hat_cap_plain", "Plain Cap", 0],
  ["hat_beanie", "Beanie", 100],
  ["hat_cap_checker", "Checker Cap", 180],
  ["glasses_rimmed", "Rimmed Glasses", 0],
  ["glasses_sunglasses", "Sunglasses", 120],
  ["glasses_heart", "Heart Shades", 220],
  ["top_tshirt", "T-Shirt", 0],
  ["top_tank", "Tank Top", 0],
  ["top_open_shirt", "Open Shirt", 0],
  ["top_hoodie", "Hoodie", 150],
  ["top_bomber", "Bomber Jacket", 220],
  ["top_crop_jacket", "Crop Jacket", 200],
  ["top_crop_star", "Star Crop Top", 180],
  ["top_blazer", "Navy Blazer", 150],
  ["top_tweed_jacket", "Tweed Jacket", 120],
  ["top_hivis", "Hi-Vis Vest", 100],
  ["top_oxford", "Oxford Shirt", 200],
  ["bottom_jeans", "Jeans", 0],
  ["bottom_chinos", "Chinos", 0],
  ["bottom_denim_shorts", "Denim Shorts", 0],
  ["bottom_cargo", "Cargo Trousers", 120],
  ["bottom_pleated_skirt", "Pleated Skirt", 120],
  ["shoes_sneakers", "Sneakers", 0],
  ["shoes_boots", "Boots", 100],
  ["shoes_dress", "Dress Shoes", 140],
  ["shoes_lightning", "Lightning Kicks", 260],
  ["gloves_fingerless", "Fingerless Gloves", 90],
  ["bag_backpack", "Backpack", 110],
  ["bag_shopping", "Shopping Bag", 80],
];

function slotOf(id: PersonaPieceId): PersonaSlot {
  return PERSONA_SLOTS.find((slot) => id.startsWith(`${slot}_`))!;
}

export const PERSONA_PIECES = Object.fromEntries(
  PIECE_ROWS.map(([id, name, price]) => [id, { id, slot: slotOf(id), name, price }]),
) as Record<PersonaPieceId, PersonaPiece>;

export const SLOT_PIECES = Object.fromEntries(
  PERSONA_SLOTS.map((slot) => [slot, PERSONA_PIECE_IDS.filter((id) => slotOf(id) === slot)]),
) as Record<PersonaSlot, PersonaPieceId[]>;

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

export const CLOTH_COLORS = [
  "#f4f1ea",
  "#1b1b1f",
  "#6f7680",
  "#e94f37",
  "#f2a33a",
  "#f5d547",
  "#44633f",
  "#1f7a7a",
  "#3f88c5",
  "#1f2a44",
  "#7a3cff",
  "#ff5fa2",
] as const;

// The first preset of each feature is the modelled face; the others are shape keys named
// `<feature>_<preset>` on the body mesh (tools/art/intake_core.py FACE_PRESETS).
export const FACE_PRESETS = {
  eyes: ["round", "wide", "narrow", "sleepy", "sharp", "big"],
  mouth: ["neutral", "wide", "small", "full", "smirk"],
  nose: ["button", "long", "broad", "pointed", "flat"],
} as const;
export type FaceFeature = keyof typeof FACE_PRESETS;
export const FACE_FEATURES = ["eyes", "mouth", "nose"] as const satisfies readonly FaceFeature[];

export interface PersonaWear {
  piece: PersonaPieceId;
  color: number;
}

export interface Persona {
  body: PersonaBody;
  skin: number;
  hairColor: number;
  eyeColor: number;
  eyes: number;
  mouth: number;
  nose: number;
  wear: Partial<Record<PersonaSlot, PersonaWear>>;
}

const DEFAULT_WEAR: Record<PersonaBody, Persona["wear"]> = {
  male: {
    hair: { piece: "hair_neat", color: 0 },
    top: { piece: "top_tshirt", color: 8 },
    bottom: { piece: "bottom_jeans", color: 9 },
    shoes: { piece: "shoes_sneakers", color: 0 },
  },
  female: {
    hair: { piece: "hair_bob", color: 0 },
    top: { piece: "top_tshirt", color: 3 },
    bottom: { piece: "bottom_jeans", color: 9 },
    shoes: { piece: "shoes_sneakers", color: 0 },
  },
};

export function defaultPersona(body: PersonaBody): Persona {
  return {
    body,
    skin: 2,
    hairColor: 1,
    eyeColor: 0,
    eyes: 0,
    mouth: 0,
    nose: 0,
    wear: structuredClone(DEFAULT_WEAR[body]),
  };
}

export function ownsPiece(id: PersonaPieceId, owned: ReadonlySet<string>): boolean {
  return PERSONA_PIECES[id].price === 0 || owned.has(id);
}

// Hair takes `Persona.hairColor` (shared with the brows), so its wear colour is always 0.
function paletteSize(slot: PersonaSlot): number {
  return slot === "hair" ? 1 : CLOTH_COLORS.length;
}

function inRange(value: number, size: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < size;
}

function kept(value: number, size: number, fallback: number): number {
  return inRange(value, size) ? value : fallback;
}

/**
 * Returns a persona the given owner may wear: unknown bodies, out-of-range indices, pieces in the
 * wrong slot and pieces that are neither free nor in `owned` fall back to `defaultPersona`; an
 * empty required slot takes that default too. Optional slots are dropped, never substituted.
 */
export function sanitisePersona(input: Persona, owned: ReadonlySet<string>): Persona {
  const body = PERSONA_BODIES.includes(input.body) ? input.body : "male";
  const base = defaultPersona(body);
  const wear: Persona["wear"] = {};
  for (const slot of PERSONA_SLOTS) {
    const worn = input.wear?.[slot];
    const piece = worn && PERSONA_PIECES[worn.piece];
    if (worn && piece?.slot === slot && ownsPiece(piece.id, owned)) {
      wear[slot] = { piece: piece.id, color: kept(worn.color, paletteSize(slot), 0) };
    } else if (REQUIRED_SLOTS.includes(slot)) {
      wear[slot] = base.wear[slot];
    }
  }
  return {
    body,
    skin: kept(input.skin, SKIN_TONES.length, base.skin),
    hairColor: kept(input.hairColor, HAIR_COLORS.length, base.hairColor),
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

/** A persona built from free pieces only, so any player may wear it. */
export function randomPersona(random: () => number): Persona {
  const index = (size: number) => Math.floor(random() * size);
  const wear: Persona["wear"] = {};
  for (const slot of PERSONA_SLOTS) {
    const free = SLOT_PIECES[slot].filter((id) => PERSONA_PIECES[id].price === 0);
    const optional = !REQUIRED_SLOTS.includes(slot);
    if (free.length === 0 || (optional && slot !== "hair" && random() < 0.7)) continue;
    wear[slot] = { piece: pick(free, random), color: index(paletteSize(slot)) };
  }
  return {
    body: pick(PERSONA_BODIES, random),
    skin: index(SKIN_TONES.length),
    hairColor: index(HAIR_COLORS.length),
    eyeColor: index(EYE_COLORS.length),
    eyes: index(FACE_PRESETS.eyes.length),
    mouth: index(FACE_PRESETS.mouth.length),
    nose: index(FACE_PRESETS.nose.length),
    wear,
  };
}

const BASE = 36;
const PERSONA_VERSION = "1";
const BODY_CODES: Record<PersonaBody, string> = { male: "m", female: "f" };
const TRAITS = ["skin", "hairColor", "eyeColor", "eyes", "mouth", "nose"] as const;
const PERSONA_PATTERN = new RegExp(
  `^${PERSONA_VERSION}([mf])([0-9a-z]{${TRAITS.length}})([0-9a-z]{${PERSONA_SLOTS.length * 2}})$`,
);

for (const slot of PERSONA_SLOTS) {
  if (SLOT_PIECES[slot].length >= BASE) {
    throw new Error(`Persona slot ${slot} has ${SLOT_PIECES[slot].length} pieces; a slot holds 35`);
  }
}

/**
 * Wire and storage form: version, body letter, one base-36 digit per trait (TRAITS order), then per
 * slot (PERSONA_SLOTS order) two digits: the piece's position in SLOT_PIECES plus one (0 = empty)
 * and its colour index.
 */
export function encodePersona(persona: Persona): string {
  const traits = TRAITS.map((trait) => persona[trait].toString(BASE)).join("");
  const wear = PERSONA_SLOTS.map((slot) => {
    const worn = persona.wear[slot];
    if (!worn) return "00";
    const position = SLOT_PIECES[slot].indexOf(worn.piece) + 1;
    return `${position.toString(BASE)}${worn.color.toString(BASE)}`;
  }).join("");
  return `${PERSONA_VERSION}${BODY_CODES[persona.body]}${traits}${wear}`;
}

function decodePersona(text: string): Persona {
  const [, code = "m", traits = "", slots = ""] = PERSONA_PATTERN.exec(text) ?? [];
  const digit = (source: string, at: number) => parseInt(source[at] ?? "0", BASE);
  const wear: Persona["wear"] = {};
  PERSONA_SLOTS.forEach((slot, index) => {
    const piece = SLOT_PIECES[slot][digit(slots, index * 2) - 1];
    if (piece) wear[slot] = { piece, color: digit(slots, index * 2 + 1) };
  });
  const [skin, hairColor, eyeColor, eyes, mouth, nose] = TRAITS.map((_, at) => digit(traits, at));
  return {
    body: code === BODY_CODES.female ? "female" : "male",
    skin: skin!,
    hairColor: hairColor!,
    eyeColor: eyeColor!,
    eyes: eyes!,
    mouth: mouth!,
    nose: nose!,
    wear,
  };
}

/** Parses the wire form. The result is untrusted: pass it through `sanitisePersona`. */
export const personaSchema = z.string().regex(PERSONA_PATTERN).transform(decodePersona);
