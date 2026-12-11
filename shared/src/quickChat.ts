export const QUICK_CHAT_IDS = [
  "yoink",
  "rip",
  "laugh",
  "fire",
  "sorry",
  "beep",
  "crown",
  "tea",
] as const;

export type QuickChatId = (typeof QUICK_CHAT_IDS)[number];

export interface QuickChatEmote {
  id: QuickChatId;
  label: string;
  accent: string;
}

export const QUICK_CHAT_EMOTES: readonly QuickChatEmote[] = [
  { id: "yoink", label: "YOINK!", accent: "#ffd60a" },
  { id: "rip", label: "RIP", accent: "#f472b6" },
  { id: "laugh", label: "Haha", accent: "#38bdf8" },
  { id: "fire", label: "On fire", accent: "#fb923c" },
  { id: "sorry", label: "Oops", accent: "#a78bfa" },
  { id: "beep", label: "BEEP!", accent: "#f87171" },
  { id: "crown", label: "Crown", accent: "#facc15" },
  { id: "tea", label: "Cuppa", accent: "#34d399" },
];

export const QUICK_CHAT_MAP: Readonly<Record<QuickChatId, QuickChatEmote>> = Object.fromEntries(
  QUICK_CHAT_EMOTES.map((entry) => [entry.id, entry]),
) as Readonly<Record<QuickChatId, QuickChatEmote>>;

export const QUICK_CHAT_COOLDOWN_SECONDS = 1.2;
export const QUICK_CHAT_DURATION_SECONDS = 2.6;
