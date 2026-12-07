import {
  EYE_COLORS,
  FACE_PRESETS,
  HAIR_COLORS,
  PERSONA_ITEMS,
  PERSONA_SLOTS,
  REQUIRED_SLOTS,
  SKIN_TONES,
  SLOT_ITEMS,
  bodyWears,
  ownsItem,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
  type PersonaSlot,
} from "@taxiworld/shared";

export const EDITOR_TABS = ["body", "hair", "face", "top", "bottom", "shoes", "extras"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];

export const TAB_LABELS: Record<EditorTab, string> = {
  body: "Body",
  hair: "Hair",
  face: "Face",
  top: "Top",
  bottom: "Bottom",
  shoes: "Shoes",
  extras: "Extras",
};

const TAB_SLOTS: Record<EditorTab, readonly PersonaSlot[]> = {
  body: [],
  hair: ["hair", "beard"],
  face: [],
  top: ["top"],
  bottom: ["bottom"],
  shoes: ["shoes"],
  extras: ["hat", "glasses", "gloves"],
};

export type PersonaTrait =
  "skin" | "hairColor" | "beardColor" | "eyeColor" | "eyes" | "mouth" | "nose";

const TRAIT_CHOICES: Record<PersonaTrait, number> = {
  skin: SKIN_TONES.length,
  hairColor: HAIR_COLORS.length,
  beardColor: HAIR_COLORS.length,
  eyeColor: EYE_COLORS.length,
  eyes: FACE_PRESETS.eyes.length,
  mouth: FACE_PRESETS.mouth.length,
  nose: FACE_PRESETS.nose.length,
};

export interface EditorItem {
  id: PersonaItemId;
  name: string;
  color: string | null;
  price: number;
  owned: boolean;
  worn: boolean;
}

function isIndex(value: number, size: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < size;
}

export function slotItems(
  persona: Persona,
  slot: PersonaSlot,
  owned: ReadonlySet<string>,
): EditorItem[] {
  return SLOT_ITEMS[slot].map((id) => {
    const { name, color, price } = PERSONA_ITEMS[id];
    return { id, name, color, price, owned: ownsItem(id, owned), worn: id === persona.wear[slot] };
  });
}

export function tabSlots(tab: EditorTab, body: PersonaBody): PersonaSlot[] {
  return TAB_SLOTS[tab].filter((slot) => bodyWears(body, slot));
}

/** The `HAIR_COLORS` trait a slot's picker edits: always for hair, for a beard only while one is worn. */
export function colourTrait(
  persona: Persona,
  slot: PersonaSlot,
): "hairColor" | "beardColor" | undefined {
  if (slot === "hair") return "hairColor";
  return slot === "beard" && persona.wear.beard ? "beardColor" : undefined;
}

export function wear(persona: Persona, item: PersonaItemId): Persona {
  const { slot } = PERSONA_ITEMS[item];
  if (!bodyWears(persona.body, slot)) return persona;
  return { ...persona, wear: { ...persona.wear, [slot]: item } };
}

export function takeOff(persona: Persona, slot: PersonaSlot): Persona {
  if (REQUIRED_SLOTS.includes(slot)) return persona;
  const wear = { ...persona.wear };
  delete wear[slot];
  return { ...persona, wear };
}

export function setTrait(persona: Persona, trait: PersonaTrait, value: number): Persona {
  if (!isIndex(value, TRAIT_CHOICES[trait])) return persona;
  return { ...persona, [trait]: value };
}

export function setBody(persona: Persona, body: PersonaBody): Persona {
  const wear = { ...persona.wear };
  for (const slot of PERSONA_SLOTS) {
    if (!bodyWears(body, slot)) delete wear[slot];
  }
  return { ...persona, body, wear };
}

export function lockedItems(persona: Persona, owned: ReadonlySet<string>): PersonaItemId[] {
  return PERSONA_SLOTS.flatMap((slot) => {
    const item = persona.wear[slot];
    return item && !ownsItem(item, owned) ? [item] : [];
  });
}
