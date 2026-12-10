import {
  PARTY_ERRORS,
  PARTY_NOTICES,
  type CityId,
  type PartyClientMessage,
  type PartyMemberView,
  type PartyResultsMessage,
  type PartyStateMessage,
  type RoundEndMessage,
  type ServerMessage,
} from "@taxiworld/shared";
import type { MidgameMoment } from "./midgame.ts";
import { canStart, isHost } from "./partyRoomModel.ts";

export interface PartyResultsContext {
  isHost: boolean;
  canPlayAgain: boolean;
  hostName: string;
}

export interface PartyRound {
  round: number;
  map: CityId;
  day: string;
  startTick: number | null;
}

export type PartyEffect =
  | { kind: "mount"; round: PartyRound }
  | { kind: "unmount" }
  | { kind: "prefetch"; map: CityId }
  | { kind: "midgame"; moment: MidgameMoment }
  | { kind: "fatal"; message: string }
  | { kind: "send"; message: PartyClientMessage };

export type PartyScreen =
  | { kind: "connecting" }
  | { kind: "room"; state: PartyStateMessage; notice: string | undefined }
  | { kind: "round"; waiting: PartyMemberView[] | undefined }
  | { kind: "interlude"; roundEnd: RoundEndMessage; nextMap: CityId | null; endsAt: number }
  | { kind: "results"; results: PartyResultsMessage; notice: string | undefined };

const PLAYING = new Set<PartyStateMessage["phase"]>(["countdown", "round"]);

function roundsPlayed(results: PartyResultsMessage): number {
  return Math.max(
    0,
    ...results.standings.map((entry) => entry.rounds.filter((r) => r !== null).length),
  );
}

export class PartyFlow {
  private state: PartyStateMessage | undefined;
  private endsAt = 0;
  private mounted: PartyRound | undefined;
  private mountedEnded = false;
  private roundEnd: RoundEndMessage | undefined;
  private results: PartyResultsMessage | undefined;
  private resultsNotice: string | undefined;
  private notice: string | undefined;
  private prefetched: CityId | undefined;

  constructor(private readonly selfId: string) {}

  get members(): readonly PartyMemberView[] {
    return this.state?.members ?? [];
  }

  receive(message: ServerMessage, now: number): PartyEffect[] {
    switch (message.t) {
      case "partyState":
        return this.onState(message, now);
      case "roundStart":
        return this.mount({
          round: message.round,
          map: message.map,
          day: message.day,
          startTick: message.startTick,
        });
      case "welcome":
        return this.onWelcome();
      case "roundEnd":
        this.roundEnd = message;
        this.mountedEnded = true;
        return [];
      case "partyResults":
        this.results = message;
        this.resultsNotice = this.endedEarly(message) ? PARTY_NOTICES.endedEarly : undefined;
        return [];
      case "partyError":
        if (PARTY_ERRORS[message.code].fatal) {
          return [{ kind: "fatal", message: PARTY_ERRORS[message.code].message }];
        }
        this.notice = PARTY_ERRORS[message.code].message;
        if (this.results) this.resultsNotice = PARTY_ERRORS[message.code].message;
        return [];
      default:
        return [];
    }
  }

  resultsContext(): PartyResultsContext {
    const state = this.state;
    if (!state) return { isHost: false, canPlayAgain: false, hostName: "the host" };
    const hostName = state.members.find((member) => member.id === state.hostId)?.name ?? "the host";
    return {
      isHost: isHost(state, this.selfId),
      canPlayAgain: canStart(state),
      hostName,
    };
  }

  backToRoom(): PartyEffect[] {
    const results = this.results;
    if (!results) return [];
    this.results = undefined;
    this.resultsNotice = undefined;
    this.roundEnd = undefined;
    const effects: PartyEffect[] = [];
    const standing = results.standings.some((entry) => entry.id === this.selfId);
    if (this.state?.phase === "results" && standing) {
      effects.push({ kind: "send", message: { t: "backToRoom" } });
    }
    return [...effects, { kind: "midgame", moment: "partyRoom" }, ...this.unmount()];
  }

  screen(): PartyScreen {
    if (this.results) {
      return { kind: "results", results: this.results, notice: this.resultsNotice };
    }
    const state = this.state;
    if (!state) return { kind: "connecting" };
    if (PLAYING.has(state.phase) && this.mounted) {
      return { kind: "round", waiting: this.waiting(state) };
    }
    if ((state.phase === "interlude" || state.phase === "results") && this.roundEnd) {
      return {
        kind: "interlude",
        roundEnd: this.roundEnd,
        nextMap: state.nextMap,
        endsAt: this.endsAt,
      };
    }
    return { kind: "room", state, notice: this.notice };
  }

  private onState(state: PartyStateMessage, now: number): PartyEffect[] {
    this.notice = undefined;
    const entersInterlude = state.phase === "interlude" && this.state?.phase !== "interlude";
    this.state = state;
    this.endsAt = state.endsInMs === null ? 0 : now + state.endsInMs;
    const effects: PartyEffect[] = [];
    if (state.phase === "interlude" && state.nextMap && state.nextMap !== this.prefetched) {
      this.prefetched = state.nextMap;
      effects.push({ kind: "prefetch", map: state.nextMap });
    }
    if (entersInterlude) effects.push({ kind: "midgame", moment: "partyInterlude" });
    if (state.phase === "room") {
      this.roundEnd = undefined;
      this.mountedEnded = true;
      if (!this.results) effects.push(...this.unmount());
    }
    return effects;
  }

  private onWelcome(): PartyEffect[] {
    const state = this.state;
    if (
      this.mounted ||
      !state ||
      !PLAYING.has(state.phase) ||
      !state.map ||
      state.round === null ||
      state.day === null
    ) {
      return [];
    }
    return this.mount({ round: state.round, map: state.map, day: state.day, startTick: null });
  }

  private mount(round: PartyRound): PartyEffect[] {
    const current = this.mounted;
    const live = current && !this.mountedEnded;
    if (
      live &&
      current.round === round.round &&
      current.map === round.map &&
      current.day === round.day
    ) {
      return [];
    }
    const effects = this.unmount();
    this.mounted = round;
    this.mountedEnded = false;
    this.roundEnd = undefined;
    this.results = undefined;
    this.resultsNotice = undefined;
    this.prefetched = undefined;
    return [...effects, { kind: "mount", round }];
  }

  private unmount(): PartyEffect[] {
    if (!this.mounted) return [];
    this.mounted = undefined;
    return [{ kind: "unmount" }];
  }

  private endedEarly(results: PartyResultsMessage): boolean {
    if (this.roundEnd?.reason === "abandoned") return true;
    const planned = this.state?.settings.rounds;
    return planned !== undefined && roundsPlayed(results) < planned;
  }

  private waiting(state: PartyStateMessage): PartyMemberView[] | undefined {
    if (state.phase !== "round") return undefined;
    const self = state.members.find((member) => member.id === this.selfId);
    return self?.inRound && !self.driving ? state.members : undefined;
  }
}
