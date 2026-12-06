import {
  CLOTH_COLORS,
  EYE_COLORS,
  FACE_PRESETS,
  HAIR_COLORS,
  PERSONA_PIECES,
  PERSONA_SLOTS,
  REQUIRED_SLOTS,
  SKIN_TONES,
  SLOT_PIECES,
  ownsPiece,
  type Persona,
  type PersonaBody,
  type PersonaPieceId,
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
  id: PersonaPieceId;
  name: string;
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
  const worn = persona.wear[slot]?.piece;
  return SLOT_PIECES[slot].map((id) => ({
    id,
    name: PERSONA_PIECES[id].name,
    price: PERSONA_PIECES[id].price,
    owned: ownsPiece(id, owned),
    worn: id === worn,
  }));
}

export function wear(persona: Persona, piece: PersonaPieceId): Persona {
  const { slot } = PERSONA_PIECES[piece];
  const color = slot === "hair" ? 0 : (persona.wear[slot]?.color ?? 0);
  return { ...persona, wear: { ...persona.wear, [slot]: { piece, color } } };
}

export function takeOff(persona: Persona, slot: PersonaSlot): Persona {
  if (REQUIRED_SLOTS.includes(slot)) return persona;
  const wear = { ...persona.wear };
  delete wear[slot];
  return { ...persona, wear };
}

export function setColor(persona: Persona, slot: PersonaSlot, color: number): Persona {
  const worn = persona.wear[slot];
  if (!worn || slot === "hair" || !isIndex(color, CLOTH_COLORS.length)) return persona;
  return { ...persona, wear: { ...persona.wear, [slot]: { ...worn, color } } };
}

export function setTrait(persona: Persona, trait: PersonaTrait, value: number): Persona {
  if (!isIndex(value, TRAIT_CHOICES[trait])) return persona;
  return { ...persona, [trait]: value };
}

export function setBody(persona: Persona, body: PersonaBody): Persona {
  return { ...persona, body };
}

export function lockedPieces(persona: Persona, owned: ReadonlySet<string>): PersonaPieceId[] {
  return PERSONA_SLOTS.flatMap((slot) => {
    const piece = persona.wear[slot]?.piece;
    return piece && !ownsPiece(piece, owned) ? [piece] : [];
  });
}
