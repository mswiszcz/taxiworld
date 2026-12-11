import { CITIES, type CityId, type PublicCityId } from "./constants.ts";
import { RANDOM_MOOD, type PartyMoodChoice } from "./moods.ts";

export const PARTY = {
  maxHumans: 8,
  minHumans: 2,
  minRounds: 1,
  maxRounds: 5,
  defaultRounds: 1,
  roundSeconds: 90,
  hardCapSeconds: 240,
  interludeSeconds: 10,
  countdownSeconds: 3,
  expirySeconds: 600,
  standingsRefreshSeconds: 1,
  fewBotsCabs: 6,
  codeLength: 4,
  codeAlphabet: "23456789ABCDEFGHJKMNPQRSTUVWXYZ",
} as const;

export const SHARED_CLOCK_CHOICES = [60, 90, 120, 180, 240, 300] as const;
export type SharedClockSeconds = (typeof SHARED_CLOCK_CHOICES)[number];

export type PartyPhase = "room" | "countdown" | "round" | "interlude" | "results";

export const PARTY_BOT_LEVELS = ["off", "few", "busy"] as const;
export type PartyBotLevel = (typeof PARTY_BOT_LEVELS)[number];

export const RANDOM_MAP = "random";
export const PARTY_MAP_CHOICES = [...CITIES, RANDOM_MAP] as const;
export type PartyMapChoice = (typeof PARTY_MAP_CHOICES)[number];

export type RoundEndReason = "clock" | "hardCap" | "abandoned";

export interface PartyMap {
  id: CityId;
  name: string;
  blurb: string;
  parent: PublicCityId | null;
  suggestedCabs: readonly [min: number, max: number];
}

export const PARTY_MAPS: Record<CityId, PartyMap> = {
  "london-westminster": {
    id: "london-westminster",
    name: "Westminster & the Eye",
    blurb: "Big Ben is watching. Mind the tourists on the bridge.",
    parent: "london",
    suggestedCabs: [2, 8],
  },
  "london-covent-garden": {
    id: "london-covent-garden",
    name: "Covent Garden & the Strand",
    blurb: "Opera fans, street jugglers and very tight corners.",
    parent: "london",
    suggestedCabs: [2, 8],
  },
  "london-soho": {
    id: "london-soho",
    name: "Soho & Piccadilly",
    blurb: "Neon signs, noodle bars and pigeons with attitude.",
    parent: "london",
    suggestedCabs: [2, 8],
  },
  london: {
    id: "london",
    name: "All of Central London",
    blurb: "The whole patch. Bring snacks and a sense of direction.",
    parent: null,
    suggestedCabs: [4, 12],
  },
};

export const PARTY_NOTICES = { endedEarly: "Game ended early: not enough players left." } as const;

export const PARTY_ERRORS = {
  full: { message: `This party is full (${PARTY.maxHumans} players max).`, fatal: true },
  locked: { message: "The host has locked this party.", fatal: true },
  notFound: { message: "No room with that code. Double-check the 4 letters!", fatal: true },
  kicked: { message: "The host removed you from this party.", fatal: true },
  onlyHost: { message: "Only the host can do that.", fatal: false },
  needPlayers: {
    message: `You need at least ${PARTY.minHumans} players to start.`,
    fatal: false,
  },
  alreadyStarted: { message: "The game has already started.", fatal: false },
} as const satisfies Record<string, { message: string; fatal: boolean }>;
export type PartyErrorCode = keyof typeof PARTY_ERRORS;

export interface PartySettings {
  rounds: number;
  maps: PartyMapChoice[];
  bots: PartyBotLevel;
  sharedClock: SharedClockSeconds | null;
  locked: boolean;
  gps: boolean;
  mood?: PartyMoodChoice;
  liveEvents?: boolean;
}

export const DEFAULT_PARTY_SETTINGS: PartySettings = {
  rounds: PARTY.defaultRounds,
  maps: Array.from({ length: PARTY.defaultRounds }, () => RANDOM_MAP),
  bots: "few",
  sharedClock: 180,
  locked: false,
  gps: true,
  mood: RANDOM_MOOD,
  liveEvents: true,
};

function pickIndex(random: () => number, length: number): number {
  return Math.min(length - 1, Math.max(0, Math.floor(random() * length)));
}

export function generatePartyCode(random: () => number): string {
  const { codeAlphabet, codeLength } = PARTY;
  return Array.from(
    { length: codeLength },
    () => codeAlphabet[pickIndex(random, codeAlphabet.length)],
  ).join("");
}

export function parsePartyCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  if (code.length !== PARTY.codeLength) return null;
  return [...code].every((char) => PARTY.codeAlphabet.includes(char)) ? code : null;
}

const LOOKALIKE_CODE_CHARS = /[01ILO]/i;
const PARTY_PATH_RE = /(?:^|\/)p\/([0-9a-zA-Z]{4})(?:[/?#]|$)/;
const PARTY_QUERY_RE = /[?&]party=([0-9a-zA-Z]{4})(?:[&#]|$)/i;

export function hasLookalikeCodeChar(raw: string): boolean {
  return LOOKALIKE_CODE_CHARS.test(raw);
}

export function extractPartyCode(raw: string): string | null {
  const trimmed = raw.trim();
  const direct = parsePartyCode(trimmed);
  if (direct !== null) return direct;
  const fromPath = PARTY_PATH_RE.exec(trimmed)?.[1];
  if (fromPath !== undefined) return parsePartyCode(fromPath);
  const fromQuery = PARTY_QUERY_RE.exec(trimmed)?.[1];
  if (fromQuery !== undefined) return parsePartyCode(fromQuery);
  const compact = trimmed.replace(/[\s-]+/g, "");
  return compact === trimmed ? null : parsePartyCode(compact);
}

export function partyBotTarget(level: PartyBotLevel, map: CityId): number {
  if (level === "off") return 0;
  if (level === "few") return PARTY.fewBotsCabs;
  return PARTY_MAPS[map].suggestedCabs[1];
}

export function resolveRoundMap(choice: PartyMapChoice, random: () => number): CityId {
  if (choice !== RANDOM_MAP) return choice;
  return CITIES[pickIndex(random, CITIES.length)]!;
}
