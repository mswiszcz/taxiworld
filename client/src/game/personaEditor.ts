import {
  CLOTHING_COLORS,
  HAIR_COLORS,
  PERSONA_ITEMS,
  PERSONA_SLOTS,
  QUICK_CHAT_EMOTES,
  QUICK_CHAT_WHEEL_SIZE,
  REQUIRED_SLOTS,
  SKIN_TONES,
  SLOT_ITEMS,
  bodyWears,
  ownsItem,
  ownsQuickChat,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
  type PersonaSlot,
  type QuickChatId,
  type QuickChatKind,
} from "@taxiworld/shared";
import type { PersonaFocus } from "./garageFocus.ts";

export const EDITOR_TABS = ["body", "hair", "top", "bottom", "shoes", "extras", "emotes"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];

export const TAB_LABELS: Record<EditorTab, string> = {
  body: "Body",
  hair: "Hair",
  top: "Top",
  bottom: "Bottom",
  shoes: "Shoes",
  extras: "Extras",
  emotes: "Emotes",
};

const TAB_SLOTS: Record<EditorTab, readonly PersonaSlot[]> = {
  body: [],
  hair: ["hair", "beard"],
  top: ["top"],
  bottom: ["bottom"],
  shoes: ["shoes"],
  extras: ["hat", "glasses"],
  emotes: [],
};

export type PersonaTrait = "skin" | "hairColor" | "beardColor" | "topColor" | "bottomColor";
export type ColorTrait = Exclude<PersonaTrait, "skin">;

const TRAIT_CHOICES: Record<PersonaTrait, number> = {
  skin: SKIN_TONES.length,
  hairColor: HAIR_COLORS.length,
  beardColor: HAIR_COLORS.length,
  topColor: CLOTHING_COLORS.length,
  bottomColor: CLOTHING_COLORS.length,
};

export interface EditorItem {
  id: PersonaItemId;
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
  return SLOT_ITEMS[slot].map((id) => {
    const { name, price } = PERSONA_ITEMS[id];
    return { id, name, price, owned: ownsItem(id, owned), worn: id === persona.wear[slot] };
  });
}

export function tabSlots(tab: EditorTab, body: PersonaBody): PersonaSlot[] {
  return TAB_SLOTS[tab].filter((slot) => bodyWears(body, slot));
}

const TAB_FOCUS: Record<EditorTab, PersonaFocus> = {
  body: "persona",
  hair: "personaHead",
  top: "personaTop",
  bottom: "personaBottom",
  shoes: "personaShoes",
  extras: "personaHead",
  emotes: "persona",
};

const SLOT_FOCUS: Record<PersonaSlot, PersonaFocus> = {
  hair: "personaHead",
  beard: "personaHead",
  hat: "personaHead",
  glasses: "personaHead",
  top: "personaTop",
  bottom: "personaBottom",
  shoes: "personaShoes",
};

/** The garage camera zone framed for each editor tab. */
export function tabFocus(tab: EditorTab): PersonaFocus {
  return TAB_FOCUS[tab];
}

/** The garage camera zone framed for each persona slot. */
export function slotFocus(slot: PersonaSlot): PersonaFocus {
  return SLOT_FOCUS[slot];
}

/** The color trait a slot's picker edits, if any. */
export function colourTrait(persona: Persona, slot: PersonaSlot): ColorTrait | undefined {
  if (slot === "hair") return "hairColor";
  if (slot === "beard") return persona.wear.beard ? "beardColor" : undefined;
  if (slot === "top") return "topColor";
  if (slot === "bottom") return "bottomColor";
  return undefined;
}

export function colourPalette(slot: PersonaSlot): readonly string[] {
  return slot === "top" || slot === "bottom" ? CLOTHING_COLORS : HAIR_COLORS;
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

export interface EditorEmote {
  id: QuickChatId;
  label: string;
  accent: string;
  price: number;
  kind: QuickChatKind;
  owned: boolean;
  slotIndex: number | undefined;
}

/**
 * Places `emote` in `slotIndex`. If `emote` is already assigned to another slot on the wheel,
 * the two slots swap so all 8 wheel slots stay unique.
 */
export function assignWheelSlot(
  wheel: readonly QuickChatId[],
  slotIndex: number,
  emote: QuickChatId,
): QuickChatId[] {
  if (!isIndex(slotIndex, QUICK_CHAT_WHEEL_SIZE) || wheel.length !== QUICK_CHAT_WHEEL_SIZE) {
    return [...wheel];
  }
  const current = wheel[slotIndex]!;
  if (current === emote) return [...wheel];
  const next = [...wheel];
  const existing = next.indexOf(emote);
  if (existing !== -1) next[existing] = current;
  next[slotIndex] = emote;
  return next;
}

export function lockedWheelEmotes(
  wheel: readonly QuickChatId[],
  owned: ReadonlySet<string>,
): QuickChatId[] {
  const locked: QuickChatId[] = [];
  for (const id of wheel) {
    if (!ownsQuickChat(id, owned) && !locked.includes(id)) locked.push(id);
  }
  return locked;
}

export function emoteCollection(
  wheel: readonly QuickChatId[],
  owned: ReadonlySet<string>,
): EditorEmote[] {
  return QUICK_CHAT_EMOTES.map((emote) => {
    const index = wheel.indexOf(emote.id);
    return {
      ...emote,
      owned: ownsQuickChat(emote.id, owned),
      slotIndex: index === -1 ? undefined : index,
    };
  });
}
