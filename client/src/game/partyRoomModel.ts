import {
  CARS,
  PARTY,
  PARTY_MAPS,
  RANDOM_MAP,
  type PartyBotLevel,
  type PartyMapChoice,
  type PartySettings,
  type PartyStateMessage,
  type SharedClockSeconds,
} from "@taxiworld/shared";
import { formatClock, formatMoney } from "./format.ts";

export interface MemberRow {
  id: string;
  label: string;
  car: string;
  persona: string;
  host: boolean;
  reconnecting: boolean;
  kickable: boolean;
}

export function isHost(state: PartyStateMessage, selfId: string): boolean {
  return state.hostId === selfId;
}

export function canStart(state: PartyStateMessage): boolean {
  return state.members.filter((member) => member.connected).length >= PARTY.minHumans;
}

export function withRounds(settings: PartySettings, rounds: number): PartySettings | null {
  const next = Math.min(PARTY.maxRounds, Math.max(PARTY.minRounds, rounds));
  if (next === settings.rounds) return null;
  const maps = Array.from({ length: next }, (_, index) => settings.maps[index] ?? RANDOM_MAP);
  return { ...settings, rounds: next, maps };
}

export function withMap(
  settings: PartySettings,
  index: number,
  choice: PartyMapChoice,
): PartySettings {
  const maps = [...settings.maps];
  maps[index] = choice;
  return { ...settings, maps };
}

export function withBots(settings: PartySettings, bots: PartyBotLevel): PartySettings {
  return { ...settings, bots };
}

export function withSharedClock(
  settings: PartySettings,
  sharedClock: SharedClockSeconds | null,
): PartySettings {
  return { ...settings, sharedClock };
}

export function timerName(sharedClock: SharedClockSeconds | null): string {
  return sharedClock === null ? "Personal clocks" : `Shared ${formatClock(sharedClock)}`;
}

export function timerHint(sharedClock: SharedClockSeconds | null): string {
  if (sharedClock === null) return "Each driver earns extra time with every drop-off.";
  const cut = Math.round(PARTY.overtimeFareCut * 100);
  return `Everyone stops together. Carrying a passenger? You get ${PARTY.overtimeSeconds} s of overtime to drop them off, at ${cut}% less fare.`;
}

export function withLocked(settings: PartySettings, locked: boolean): PartySettings {
  return { ...settings, locked };
}

export function withGps(settings: PartySettings, gps: boolean): PartySettings {
  return { ...settings, gps };
}

export function mapName(choice: PartyMapChoice): string {
  return choice === RANDOM_MAP ? "Random" : PARTY_MAPS[choice].name;
}

export function mapHint(choice: PartyMapChoice): string[] {
  if (choice === RANDOM_MAP) return ["Any map"];
  const { blurb, suggestedCabs } = PARTY_MAPS[choice];
  return [blurb, `Best for ${suggestedCabs[0]}–${suggestedCabs[1]} cabs`];
}

export function memberRows(state: PartyStateMessage, selfId: string): MemberRow[] {
  const host = isHost(state, selfId);
  return state.members.map((member) => ({
    id: member.id,
    label: member.id === selfId ? `${member.name} (you)` : member.name,
    car: CARS[member.car].name,
    persona: member.persona,
    host: member.id === state.hostId,
    reconnecting: !member.connected,
    kickable: host && member.id !== selfId && state.phase === "room",
  }));
}

export interface ProgressRow {
  id: string;
  label: string;
  round: string;
  total: string;
}

export interface GameProgress {
  title: string;
  detail: string | undefined;
  standings: ProgressRow[];
}

function progressTitle(state: PartyStateMessage): string {
  const of = `Round ${(state.round ?? 0) + 1} of ${state.settings.rounds}`;
  switch (state.phase) {
    case "countdown":
      return `${of} starting`;
    case "interlude":
      return `${of} done`;
    case "results":
      return "Game over";
    default:
      return `${of} in progress`;
  }
}

export function gameProgress(state: PartyStateMessage, selfId: string): GameProgress | null {
  if (state.phase === "room") return null;
  const self = state.members.find((member) => member.id === selfId);
  const sittingOut = state.phase !== "results" && !self?.inRound;
  return {
    title: progressTitle(state),
    detail: sittingOut ? "You'll join next round." : undefined,
    standings: state.members
      .toSorted(
        (a, b) =>
          b.total - a.total ||
          (b.roundMoney ?? 0) - (a.roundMoney ?? 0) ||
          a.name.localeCompare(b.name),
      )
      .map((member) => ({
        id: member.id,
        label: member.id === selfId ? `${member.name} (you)` : member.name,
        round: member.roundMoney === null ? "—" : formatMoney(member.roundMoney),
        total: formatMoney(member.total),
      })),
  };
}
