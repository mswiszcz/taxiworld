import { z } from "zod";

export const QUICK_CHAT_WHEEL_SIZE = 8;

export const QUICK_CHAT_IDS = [
  // 8 free starter emotes
  "yoink",
  "rip",
  "laugh",
  "fire",
  "sorry",
  "beep",
  "crown",
  "tea",
  // 8 unlockable graphic icons
  "salute",
  "cool",
  "mindblown",
  "clown",
  "heart",
  "rocket",
  "cash",
  "goat",
  "tooth",
  "cry",
  "fart",
  "pig",
  "chicken",
  // 8 unlockable comic text stickers
  "mine",
  "ez",
  "bruh",
  "gg",
  "oof",
  "cooked",
  "innit",
  "mvp",
] as const;

export type QuickChatId = (typeof QUICK_CHAT_IDS)[number];
export type QuickChatKind = "icon" | "sticker";

export interface QuickChatEmote {
  id: QuickChatId;
  label: string;
  accent: string;
  price: number;
  kind: QuickChatKind;
}

export const QUICK_CHAT_EMOTES: readonly QuickChatEmote[] = [
  { id: "yoink", label: "YOINK!", accent: "#ffd60a", price: 0, kind: "icon" },
  { id: "rip", label: "RIP", accent: "#f472b6", price: 0, kind: "icon" },
  { id: "laugh", label: "Haha", accent: "#38bdf8", price: 0, kind: "icon" },
  { id: "fire", label: "On fire", accent: "#fb923c", price: 0, kind: "icon" },
  { id: "sorry", label: "Oops", accent: "#a78bfa", price: 0, kind: "icon" },
  { id: "beep", label: "BEEP!", accent: "#f87171", price: 0, kind: "icon" },
  { id: "crown", label: "Crown", accent: "#facc15", price: 0, kind: "icon" },
  { id: "tea", label: "Cuppa", accent: "#34d399", price: 0, kind: "icon" },
  { id: "salute", label: "Respect", accent: "#4ade80", price: 80, kind: "icon" },
  { id: "cool", label: "Too cool", accent: "#38bdf8", price: 100, kind: "icon" },
  { id: "mindblown", label: "Mind blown", accent: "#fb923c", price: 120, kind: "icon" },
  { id: "clown", label: "Clown", accent: "#f472b6", price: 120, kind: "icon" },
  { id: "heart", label: "Love it", accent: "#ff5c7a", price: 100, kind: "icon" },
  { id: "rocket", label: "Send it!", accent: "#38bdf8", price: 140, kind: "icon" },
  { id: "cash", label: "Ka-ching!", accent: "#3be37a", price: 160, kind: "icon" },
  { id: "goat", label: "G.O.A.T.", accent: "#facc15", price: 220, kind: "icon" },
  { id: "tooth", label: "Milky tooth", accent: "#7dd3fc", price: 100, kind: "icon" },
  { id: "cry", label: "Cry", accent: "#38bdf8", price: 80, kind: "icon" },
  { id: "fart", label: "Pffft!", accent: "#a3e635", price: 100, kind: "icon" },
  { id: "pig", label: "Oink!", accent: "#f472b6", price: 120, kind: "icon" },
  { id: "chicken", label: "Bawk!", accent: "#fb923c", price: 120, kind: "icon" },
  { id: "mine", label: "MINE!", accent: "#ffd60a", price: 80, kind: "sticker" },
  { id: "ez", label: "EZ", accent: "#4ade80", price: 100, kind: "sticker" },
  { id: "bruh", label: "BRUH", accent: "#a78bfa", price: 100, kind: "sticker" },
  { id: "gg", label: "GG!", accent: "#38bdf8", price: 80, kind: "sticker" },
  { id: "oof", label: "OOF!", accent: "#fb923c", price: 100, kind: "sticker" },
  { id: "cooked", label: "COOKED", accent: "#ff5722", price: 140, kind: "sticker" },
  { id: "innit", label: "INNIT", accent: "#34d399", price: 160, kind: "sticker" },
  { id: "mvp", label: "MVP", accent: "#facc15", price: 200, kind: "sticker" },
];

export const QUICK_CHAT_MAP: Readonly<Record<QuickChatId, QuickChatEmote>> = Object.fromEntries(
  QUICK_CHAT_EMOTES.map((entry) => [entry.id, entry]),
) as Readonly<Record<QuickChatId, QuickChatEmote>>;

export const DEFAULT_QUICK_CHAT_WHEEL: readonly QuickChatId[] = [
  "yoink",
  "rip",
  "laugh",
  "fire",
  "sorry",
  "beep",
  "crown",
  "tea",
];

export function isQuickChatId(value: string): value is QuickChatId {
  return Object.hasOwn(QUICK_CHAT_MAP, value);
}

export function ownsQuickChat(id: QuickChatId, owned: ReadonlySet<string>): boolean {
  return QUICK_CHAT_MAP[id].price === 0 || owned.has(id);
}

export const quickChatWheelSchema = z.array(z.enum(QUICK_CHAT_IDS)).length(QUICK_CHAT_WHEEL_SIZE);

/**
 * Returns an 8-slot wheel containing only distinct, valid emotes the owner may use.
 * Any invalid, duplicate, or unowned slot falls back to an unused free starter emote.
 */
export function sanitiseQuickChatWheel(
  input: readonly QuickChatId[] | null | undefined,
  owned: ReadonlySet<string>,
): QuickChatId[] {
  const result: (QuickChatId | undefined)[] = Array.from({ length: QUICK_CHAT_WHEEL_SIZE });
  const used = new Set<QuickChatId>();
  if (input && input.length === QUICK_CHAT_WHEEL_SIZE) {
    for (let i = 0; i < QUICK_CHAT_WHEEL_SIZE; i++) {
      const candidate = input[i];
      if (
        candidate &&
        isQuickChatId(candidate) &&
        ownsQuickChat(candidate, owned) &&
        !used.has(candidate)
      ) {
        result[i] = candidate;
        used.add(candidate);
      }
    }
  }
  let fallback = 0;
  for (let i = 0; i < QUICK_CHAT_WHEEL_SIZE; i++) {
    if (result[i] !== undefined) continue;
    while (
      fallback < DEFAULT_QUICK_CHAT_WHEEL.length &&
      used.has(DEFAULT_QUICK_CHAT_WHEEL[fallback]!)
    ) {
      fallback++;
    }
    const next = DEFAULT_QUICK_CHAT_WHEEL[fallback]!;
    result[i] = next;
    used.add(next);
    fallback++;
  }
  return result as QuickChatId[];
}

export const QUICK_CHAT_COOLDOWN_SECONDS = 1.2;
export const PODIUM_EMOTE_COOLDOWN_SECONDS = 0.25;
export const QUICK_CHAT_DURATION_SECONDS = 2.6;
