import { z } from "zod";

export const PERSONA_BODIES = ["male", "female"] as const;
export type PersonaBody = (typeof PERSONA_BODIES)[number];

// Personas are stored by position (see encodePersona): bump PERSONA_VERSION when a slot, a trait or
// an item's place within its slot changes.
export const PERSONA_SLOTS = ["hair", "beard", "hat", "glasses", "top", "bottom", "shoes"] as const;
export type PersonaSlot = (typeof PERSONA_SLOTS)[number];

export const REQUIRED_SLOTS: readonly PersonaSlot[] = ["top", "bottom", "shoes"];

type ItemRow = readonly [id: string, name: string, price: number, hidesHair?: true];

const ITEM_ROWS = [
  ["hair_m_01", "Short Crop", 0],
  ["hair_m_02", "Side Part", 0],
  ["hair_m_03", "Spiky", 0],
  ["hair_m_04", "Buzz", 0],
  ["hair_m_05", "Slick Back", 0],
  ["hair_m_06", "Tousled", 0],
  ["hair_m_07", "Pompadour", 80],
  ["hair_m_08", "Top Knot", 100],
  ["hair_m_09", "Quiff", 100],
  ["hair_m_10", "Bald Fringe", 80],
  ["hair_m_11", "Classic Part", 120],
  ["hair_m_12", "Long Sweep", 150],
  ["hair_f_01", "Bob", 0],
  ["hair_f_02", "Wavy Bob", 0],
  ["hair_f_03", "Pixie", 0],
  ["hair_f_04", "Ponytail", 0],
  ["hair_f_05", "Long Straight", 0],
  ["hair_f_06", "Layered", 80],
  ["hair_f_07", "Long Flowing", 120],
  ["hair_f_08", "Side Sweep", 120],
  ["hair_f_09", "Updo Bun", 140],
  ["hair_f_10", "Chic Bob", 160],
  ["beard_01", "Goatee", 0],
  ["beard_02", "Moustache", 0],
  ["beard_03", "Short Beard", 0],
  ["beard_04", "Full Beard", 0],
  ["beard_05", "Bushy Beard", 0],
  ["beard_06", "Van Dyke", 0],
  ["hat_cap_01", "Baseball Cap", 0, true],
  ["hat_cap_02", "Two-Tone Cap", 60, true],
  ["hat_courier", "Courier Cap", 80, true],
  ["hat_sun", "Sun Visor", 100, true],
  ["hat_hardhat", "Hard Hat", 120, true],
  ["hat_police", "Police Cap", 180, true],
  ["hat_pilot", "Pilot Cap", 200, true],
  ["hat_firefighter", "Fire Helmet", 220, true],
  ["glasses_01", "Classic Glasses", 0],
  ["glasses_02", "Round Glasses", 60],
  ["glasses_03", "Dark Shades", 120],
  ["glasses_04", "Aviators", 140],
  ["glasses_05", "Sport Shades", 180],
  ["top_casual", "Casual Tee", 0],
  ["top_casual_02", "Polo Shirt", 0],
  ["top_casual_03", "Street Top", 0],
  ["top_jacket", "Casual Jacket", 0],
  ["top_old", "Cardigan", 0],
  ["top_gym", "Gym Top", 0],
  ["top_skirt_01", "Crop Top", 100],
  ["top_skirt_02", "Layered Shirt", 100],
  ["top_school", "School Blazer", 120],
  ["top_shop_01", "Retail Vest", 120],
  ["top_shop_02", "Cafe Apron", 120],
  ["top_courier", "Courier Shirt", 140],
  ["top_professional_01", "Office Shirt", 150],
  ["top_professional_02", "Business Blazer", 180],
  ["top_farmer", "Flannel Overalls", 160],
  ["top_labour", "Work Shirt", 160],
  ["top_prisoner", "Jumpsuit Top", 160],
  ["top_security", "Security Shirt", 180],
  ["top_doctor", "Lab Coat", 200],
  ["top_swimwear", "Beach Top", 180],
  ["top_police", "Police Uniform", 240],
  ["top_pilot", "Pilot Jacket", 260],
  ["top_firefighter", "Fire Turnout", 280],
  ["top_boss", "Executive Suit", 300],
  ["bottom_casual", "Jeans", 0],
  ["bottom_jacket", "Cuffed Trousers", 0],
  ["bottom_shorts", "Casual Shorts", 0],
  ["bottom_slacks", "Relaxed Slacks", 0],
  ["bottom_gym", "Track Pants", 0],
  ["bottom_skirt_denim", "Mini Skirt", 0],
  ["bottom_cargo", "Cargo Pants", 100],
  ["bottom_scrubs", "Scrub Trousers", 100],
  ["bottom_skirt_flare", "Flared Skirt", 120],
  ["bottom_skirt_pencil", "Pencil Skirt", 120],
  ["bottom_skirt_long", "Midi Skirt", 140],
  ["bottom_skirt_pleated", "Pleated Skirt", 140],
  ["bottom_apron", "Apron Trousers", 120],
  ["bottom_office", "Belted Trousers", 140],
  ["bottom_overalls", "Farm Trousers", 140],
  ["bottom_labour", "Work Cargo", 160],
  ["bottom_swimwear", "Swimwear Bottom", 140],
  ["bottom_security", "Security Slacks", 160],
  ["bottom_pilot", "Pilot Slacks", 180],
  ["bottom_suit", "Suit Trousers", 200],
  ["bottom_police", "Utility Trousers", 220],
  ["bottom_firefighter", "Turnout Pants", 240],
  ["shoes_sneakers", "Sneakers", 0],
  ["shoes_white_sneakers", "White Sneakers", 0],
  ["shoes_casual", "Casual Trainers", 0],
  ["shoes_dress", "Dress Shoes", 0],
  ["shoes_flats", "Black Flats", 0],
  ["shoes_hightops", "High-Tops", 100],
  ["shoes_trainers", "Running Shoes", 100],
  ["shoes_skate", "Skate Shoes", 100],
  ["shoes_teal_flats", "Teal Flats", 100],
  ["shoes_barefoot", "Barefoot", 80],
  ["shoes_work_boots", "Work Boots", 140],
  ["shoes_ankle_boots", "Ankle Boots", 160],
  ["shoes_heels", "Red Heels", 180],
  ["shoes_wellies", "Rain Boots", 160],
  ["shoes_tall_boots", "Tall Boots", 200],
  ["shoes_fire_boots", "Fire Boots", 220],
] as const satisfies readonly ItemRow[];

export type PersonaItemId = (typeof ITEM_ROWS)[number][0];

export interface PersonaItem {
  id: PersonaItemId;
  slot: PersonaSlot;
  name: string;
  price: number;
  hidesHair?: boolean;
}

function slotOf(id: PersonaItemId): PersonaSlot {
  return PERSONA_SLOTS.find((slot) => id.startsWith(`${slot}_`))!;
}

function itemOf(row: ItemRow): PersonaItem {
  const [id, name, price, hidesHair] = row;
  return {
    id: id as PersonaItemId,
    slot: slotOf(id as PersonaItemId),
    name,
    price,
    ...(hidesHair && { hidesHair }),
  };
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

export const CLOTHING_COLORS = [
  "#f4f1ea",
  "#d8cfc0",
  "#6f7680",
  "#1b1b1f",
  "#1f2a44",
  "#3a5f9a",
  "#5aa9e6",
  "#d64045",
  "#7a1f2b",
  "#e87a2e",
  "#e6b83a",
  "#6e7f48",
  "#2d6a4f",
  "#1f7a7a",
  "#8a5a3c",
  "#d95b96",
] as const;

export interface Persona {
  body: PersonaBody;
  skin: number;
  hairColor: number;
  beardColor: number;
  topColor: number;
  bottomColor: number;
  wear: Partial<Record<PersonaSlot, PersonaItemId>>;
}

const DEFAULT_TRAITS: Record<
  PersonaBody,
  Pick<Persona, "skin" | "hairColor" | "beardColor" | "topColor" | "bottomColor">
> = {
  male: { skin: 2, hairColor: 1, beardColor: 1, topColor: 5, bottomColor: 4 },
  female: { skin: 2, hairColor: 1, beardColor: 1, topColor: 7, bottomColor: 4 },
};

const DEFAULT_WEAR: Record<PersonaBody, Persona["wear"]> = {
  male: {
    hair: "hair_m_01",
    top: "top_casual",
    bottom: "bottom_casual",
    shoes: "shoes_sneakers",
  },
  female: {
    hair: "hair_f_01",
    top: "top_casual",
    bottom: "bottom_casual",
    shoes: "shoes_sneakers",
  },
};

export function defaultPersona(body: PersonaBody): Persona {
  return {
    body,
    ...DEFAULT_TRAITS[body],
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
    topColor: kept(input.topColor, CLOTHING_COLORS.length, base.topColor),
    bottomColor: kept(input.bottomColor, CLOTHING_COLORS.length, base.bottomColor),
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
    topColor: index(CLOTHING_COLORS.length),
    bottomColor: index(CLOTHING_COLORS.length),
    wear,
  };
}

const BASE = 36;
const PERSONA_VERSION = "4";
const SLOT_DIGITS = 2;
const SLOT_CAPACITY = BASE ** SLOT_DIGITS - 1;
const BODY_CODES: Record<PersonaBody, string> = { male: "m", female: "f" };
const TRAITS = ["skin", "hairColor", "beardColor", "topColor", "bottomColor"] as const;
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
  const [skin, hairColor, beardColor, topColor, bottomColor] = TRAITS.map((_, at) =>
    digit(traits, at),
  );
  return {
    body,
    skin: skin!,
    hairColor: hairColor!,
    beardColor: beardColor!,
    topColor: topColor!,
    bottomColor: bottomColor!,
    wear,
  };
}

/** Parses the wire form. The result is untrusted: pass it through `sanitisePersona`. */
export const personaSchema = z.string().regex(PERSONA_PATTERN).transform(decodePersona);
