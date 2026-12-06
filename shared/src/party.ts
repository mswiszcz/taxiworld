import { CITIES, type CityId, type PublicCityId } from "./constants.ts";

export const PARTY = {
  maxHumans: 8,
  minHumans: 2,
  minRounds: 1,
  maxRounds: 5,
  defaultRounds: 3,
  roundSeconds: 210,
  hardCapSeconds: 420,
  interludeSeconds: 10,
  countdownSeconds: 3,
  expirySeconds: 600,
  standingsRefreshSeconds: 1,
  fewBotsCabs: 6,
  codeLength: 4,
  codeAlphabet: "23456789ABCDEFGHJKMNPQRSTUVWXYZ",
  overtimeSeconds: 15,
  overtimeFareCut: 0.25,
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
  notFound: { message: "No party with that code. Check the link?", fatal: true },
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
}

export const DEFAULT_PARTY_SETTINGS: PartySettings = {
  rounds: PARTY.defaultRounds,
  maps: Array.from({ length: PARTY.defaultRounds }, () => RANDOM_MAP),
  bots: "few",
  sharedClock: null,
  locked: false,
  gps: true,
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

export function partyBotTarget(level: PartyBotLevel, map: CityId): number {
  if (level === "off") return 0;
  if (level === "few") return PARTY.fewBotsCabs;
  return PARTY_MAPS[map].suggestedCabs[1];
}

export function resolveRoundMap(choice: PartyMapChoice, random: () => number): CityId {
  if (choice !== RANDOM_MAP) return choice;
  return CITIES[pickIndex(random, CITIES.length)]!;
}
