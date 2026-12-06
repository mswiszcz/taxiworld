import {
  EYE_COLORS,
  FACE_PRESETS,
  HAIR_COLORS,
  PERSONA_ITEMS,
  PERSONA_SLOTS,
  REQUIRED_SLOTS,
  SKIN_TONES,
  SLOT_ITEMS,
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

export const TAB_SLOTS: Record<EditorTab, readonly PersonaSlot[]> = {
  body: [],
  hair: ["hair"],
  face: [],
  top: ["top"],
  bottom: ["bottom"],
  shoes: ["shoes"],
  extras: ["hat", "glasses", "gloves", "bag"],
};

export type PersonaTrait = "skin" | "hairColor" | "eyeColor" | "eyes" | "mouth" | "nose";

const TRAIT_CHOICES: Record<PersonaTrait, number> = {
  skin: SKIN_TONES.length,
  hairColor: HAIR_COLORS.length,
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

export function wear(persona: Persona, item: PersonaItemId): Persona {
  return { ...persona, wear: { ...persona.wear, [PERSONA_ITEMS[item].slot]: item } };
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
  return { ...persona, body };
}

export function lockedItems(persona: Persona, owned: ReadonlySet<string>): PersonaItemId[] {
  return PERSONA_SLOTS.flatMap((slot) => {
    const item = persona.wear[slot];
    return item && !ownsItem(item, owned) ? [item] : [];
  });
}
