import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARTY_SETTINGS,
  PARTY_ERRORS,
  defaultPersona,
  encodePersona,
  PARTY_NOTICES,
  type PartyMemberView,
  type PartyResultsMessage,
  type PartyStateMessage,
  type RoundEndMessage,
  type RoundStartMessage,
  type WelcomeMessage,
} from "@taxiworld/shared";
import { PartyFlow, type PartyEffect } from "./partyFlow.ts";

function member(id: string, overrides: Partial<PartyMemberView> = {}): PartyMemberView {
  return {
    id,
    name: id,
    car: "cabbie",
    persona: encodePersona(defaultPersona("male")),
    connected: true,
    isHost: id === "me",
    inRound: false,
    driving: false,
    roundMoney: null,
    rounds: [],
    total: 0,
    ...overrides,
  };
}

function state(overrides: Partial<PartyStateMessage> = {}): PartyStateMessage {
  return {
    t: "partyState",
    code: "K7QX",
    hostId: "me",
    phase: "room",
    settings: DEFAULT_PARTY_SETTINGS,
    members: [member("me"), member("ann")],
    round: null,
    map: null,
    day: null,
    nextMap: null,
    endsInMs: null,
    ...overrides,
  };
}

const DAY = "2026-12-06";

function roundStart(round: number, map: RoundStartMessage["map"]): RoundStartMessage {
  return { t: "roundStart", round, map, day: DAY, startTick: 300, roundSeconds: 90 };
}

const welcome = { t: "welcome" } as WelcomeMessage;

const roundEnd: RoundEndMessage = {
  t: "roundEnd",
  round: 0,
  map: "london-soho",
  reason: "clock",
  standings: [],
};

const results: PartyResultsMessage = {
  t: "partyResults",
  standings: [
    {
      id: "me",
      name: "me",
      car: "cabbie",
      place: 1,
      total: 30,
      rounds: [10, 8, 12],
    },
  ],
};

const cutShortResults: PartyResultsMessage = {
  t: "partyResults",
  standings: [{ id: "me", name: "me", car: "cabbie", place: 1, total: 10, rounds: [10] }],
};

function playing(flow: PartyFlow): void {
  flow.receive(state({ phase: "countdown", round: 0, map: "london-soho" }), 0);
  flow.receive(roundStart(0, "london-soho"), 0);
}

function finished(flow: PartyFlow): void {
  playing(flow);
  flow.receive(roundEnd, 0);
  flow.receive(state({ phase: "results", round: 0, map: "london-soho" }), 0);
  flow.receive(results, 0);
}

describe("PartyFlow", () => {
  it("connects before the first state", () => {
    expect(new PartyFlow("me").screen()).toEqual({ kind: "connecting" });
  });

  it("shows the room in the room phase", () => {
    const flow = new PartyFlow("me");
    flow.receive(state(), 0);
    expect(flow.screen().kind).toBe("room");
  });

  describe("when a round starts", () => {
    it("mounts its map", () => {
      const flow = new PartyFlow("me");
      flow.receive(state({ phase: "countdown", round: 0, map: "london-soho" }), 0);
      expect(flow.receive(roundStart(0, "london-soho"), 0)).toEqual([
        { kind: "mount", round: { round: 0, map: "london-soho", day: DAY, startTick: 300 } },
      ]);
      expect(flow.screen()).toEqual({ kind: "round", waiting: undefined });
    });

    it("mounts the round on the day it carries", () => {
      const flow = new PartyFlow("me");
      flow.receive(state({ phase: "countdown", round: 0, map: "london-soho" }), 0);
      const later = { ...roundStart(0, "london-soho"), day: "2026-12-07" };
      expect(flow.receive(later, 0)).toEqual([
        {
          kind: "mount",
          round: { round: 0, map: "london-soho", day: "2026-12-07", startTick: 300 },
        },
      ]);
    });

    it("unmounts the last map first", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      expect(flow.receive(roundStart(1, "london"), 0)).toEqual([
        { kind: "unmount" },
        { kind: "mount", round: { round: 1, map: "london", day: DAY, startTick: 300 } },
      ]);
    });

    it("ignores a repeated roundStart", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      expect(flow.receive(roundStart(0, "london-soho"), 0)).toEqual([]);
    });

    it("never mounts again on a second welcome", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      expect(flow.receive(welcome, 0)).toEqual([]);
      expect(flow.receive(welcome, 0)).toEqual([]);
    });
  });

  describe("when a welcome comes without roundStart", () => {
    it("mounts the map of the state", () => {
      const flow = new PartyFlow("me");
      flow.receive(state({ phase: "round", round: 2, map: "london", day: DAY }), 0);
      expect(flow.receive(welcome, 0)).toEqual([
        { kind: "mount", round: { round: 2, map: "london", day: DAY, startTick: null } },
      ]);
    });

    it("does not mount when the state carries no day", () => {
      const flow = new PartyFlow("me");
      flow.receive(state({ phase: "round", round: 2, map: "london" }), 0);
      expect(flow.receive(welcome, 0)).toEqual([]);
    });

    it("ignores it in the room", () => {
      const flow = new PartyFlow("me");
      flow.receive(state(), 0);
      expect(flow.receive(welcome, 0)).toEqual([]);
    });
  });

  describe("without a cab in the round", () => {
    it("stays in the room view", () => {
      const flow = new PartyFlow("me");
      flow.receive(state({ phase: "round", round: 0, map: "london" }), 0);
      expect(flow.screen().kind).toBe("room");
    });
  });

  describe("when my clock runs out", () => {
    it("shows waiting with the members", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      const members = [member("me", { inRound: true }), member("ann", { inRound: true })];
      flow.receive(state({ phase: "round", round: 0, map: "london-soho", members }), 0);
      expect(flow.screen()).toEqual({ kind: "round", waiting: members });
    });

    it("not while I am still driving", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      const members = [member("me", { inRound: true, driving: true })];
      flow.receive(state({ phase: "round", round: 0, map: "london-soho", members }), 0);
      expect(flow.screen()).toEqual({ kind: "round", waiting: undefined });
    });

    it("not during the countdown", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      const members = [member("me", { inRound: true })];
      flow.receive(state({ phase: "countdown", round: 0, map: "london-soho", members }), 0);
      expect(flow.screen()).toEqual({ kind: "round", waiting: undefined });
    });
  });

  describe("when in the interlude", () => {
    it("shows the round end until the next GO", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      flow.receive(roundEnd, 0);
      flow.receive(
        state({
          phase: "interlude",
          round: 0,
          map: "london-soho",
          nextMap: "london",
          endsInMs: 10_000,
        }),
        5_000,
      );
      expect(flow.screen()).toEqual({
        kind: "interlude",
        roundEnd,
        nextMap: "london",
        endsAt: 15_000,
      });
    });

    it("prefetches the next map once", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      const interlude = state({
        phase: "interlude",
        round: 0,
        map: "london-soho",
        nextMap: "london",
      });
      expect(flow.receive(interlude, 0)).toContainEqual({ kind: "prefetch", map: "london" });
      expect(flow.receive(interlude, 0)).toEqual([]);
    });

    it("asks for a break once per interlude", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      const interlude = state({ phase: "interlude", round: 0, map: "london-soho" });
      expect(flow.receive(interlude, 0)).toEqual([{ kind: "midgame", moment: "partyInterlude" }]);
      expect(flow.receive(interlude, 0)).toEqual([]);
    });

    it("never asks for a break during a round", () => {
      const flow = new PartyFlow("me");
      const effects = [
        ...flow.receive(state({ phase: "countdown", round: 1, map: "london" }), 0),
        ...flow.receive(roundStart(1, "london"), 0),
        ...flow.receive(state({ phase: "round", round: 1, map: "london" }), 0),
      ];
      expect(effects).not.toContainEqual(expect.objectContaining({ kind: "midgame" }));
    });
  });

  describe("when the game ends", () => {
    it("shows the results", () => {
      const flow = new PartyFlow("me");
      finished(flow);
      expect(flow.screen()).toEqual({ kind: "results", results, notice: undefined });
    });

    it("keeps results after others leave", () => {
      const flow = new PartyFlow("me");
      finished(flow);
      expect(flow.receive(state(), 0)).toEqual([]);
      expect(flow.screen()).toEqual({ kind: "results", results, notice: undefined });
    });

    it("sends backToRoom from the results", () => {
      const flow = new PartyFlow("me");
      finished(flow);
      expect(flow.backToRoom()).toEqual([
        { kind: "send", message: { t: "backToRoom" } },
        { kind: "midgame", moment: "partyRoom" },
        { kind: "unmount" },
      ]);
      expect(flow.screen().kind).toBe("room");
    });

    it("sends nothing when not in the standings", () => {
      const flow = new PartyFlow("late");
      finished(flow);
      expect(flow.backToRoom()).toEqual([
        { kind: "midgame", moment: "partyRoom" },
        { kind: "unmount" },
      ]);
    });

    it("only unmounts once the room is back", () => {
      const flow = new PartyFlow("me");
      finished(flow);
      flow.receive(state(), 0);
      expect(flow.backToRoom()).toEqual([
        { kind: "midgame", moment: "partyRoom" },
        { kind: "unmount" },
      ]);
      expect(flow.screen().kind).toBe("room");
    });

    it("explains a game that ended early", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      flow.receive({ ...roundEnd, reason: "abandoned" }, 0);
      flow.receive(state({ phase: "results", round: 0, map: "london-soho" }), 0);
      flow.receive(results, 0);
      expect(flow.screen()).toEqual({
        kind: "results",
        results,
        notice: PARTY_NOTICES.endedEarly,
      });
    });

    it("shows no notice for a full game", () => {
      const flow = new PartyFlow("me");
      finished(flow);
      expect(flow.screen()).toMatchObject({ notice: undefined });
    });

    it("shows notice when rounds were cut short", () => {
      const flow = new PartyFlow("me");
      flow.receive(
        state({
          phase: "countdown",
          round: 0,
          map: "london-soho",
          settings: { ...DEFAULT_PARTY_SETTINGS, rounds: 3, maps: ["random", "random", "random"] },
        }),
        0,
      );
      flow.receive(roundStart(0, "london-soho"), 0);
      flow.receive(roundEnd, 0);
      flow.receive(
        state({
          phase: "results",
          round: 0,
          map: "london-soho",
          settings: { ...DEFAULT_PARTY_SETTINGS, rounds: 3, maps: ["random", "random", "random"] },
        }),
        0,
      );
      flow.receive(cutShortResults, 0);
      expect(flow.screen()).toEqual({
        kind: "results",
        results: cutShortResults,
        notice: PARTY_NOTICES.endedEarly,
      });
    });

    it("reports host and rematch availability in resultsContext", () => {
      const hostFlow = new PartyFlow("me");
      finished(hostFlow);
      expect(hostFlow.resultsContext()).toEqual({
        isHost: true,
        canPlayAgain: true,
        hostName: "me",
      });

      const guestFlow = new PartyFlow("ann");
      finished(guestFlow);
      expect(guestFlow.resultsContext()).toEqual({
        isHost: false,
        canPlayAgain: true,
        hostName: "me",
      });

      hostFlow.receive({ t: "partyError", code: "needPlayers", message: "need 2" }, 0);
      expect(hostFlow.screen()).toMatchObject({
        kind: "results",
        notice: PARTY_ERRORS.needPlayers.message,
      });
    });

    it("ignores Back to room without results", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      expect(flow.backToRoom()).toEqual([]);
    });
  });

  describe("when the same game is replayed", () => {
    function replayed(flow: PartyFlow): PartyEffect[] {
      finished(flow);
      flow.receive(state(), 0);
      flow.receive(state({ phase: "countdown", round: 0, map: "london-soho" }), 0);
      return flow.receive(roundStart(0, "london-soho"), 0);
    }

    it("mounts round 0 again over the podium", () => {
      const flow = new PartyFlow("me");
      expect(replayed(flow)).toEqual([
        { kind: "unmount" },
        { kind: "mount", round: { round: 0, map: "london-soho", day: DAY, startTick: 300 } },
      ]);
      expect(flow.screen()).toEqual({ kind: "round", waiting: undefined });
    });

    it("keeps the live round on Back to room", () => {
      const flow = new PartyFlow("me");
      replayed(flow);
      expect(flow.backToRoom()).toEqual([]);
      expect(flow.screen().kind).toBe("round");
    });

    it("mounts again after the room only", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      flow.receive(roundEnd, 0);
      flow.receive(state({ phase: "results", round: 0, map: "london-soho" }), 0);
      flow.receive(results, 0);
      flow.backToRoom();
      flow.receive(state(), 0);
      expect(flow.receive(roundStart(0, "london-soho"), 0)).toEqual([
        { kind: "mount", round: { round: 0, map: "london-soho", day: DAY, startTick: 300 } },
      ]);
    });
  });

  describe("when the room returns mid-round", () => {
    it("unmounts and returns to the room", () => {
      const flow = new PartyFlow("me");
      playing(flow);
      expect(flow.receive(state(), 0)).toEqual([{ kind: "unmount" }]);
      expect(flow.screen().kind).toBe("room");
    });
  });

  describe("with a party error", () => {
    it("turns a fatal one into an exit", () => {
      const flow = new PartyFlow("me");
      expect(flow.receive({ t: "partyError", code: "kicked", message: "server text" }, 0)).toEqual([
        { kind: "fatal", message: PARTY_ERRORS.kicked.message },
      ]);
    });

    it("shows others as a room notice", () => {
      const flow = new PartyFlow("me");
      flow.receive(state(), 0);
      flow.receive({ t: "partyError", code: "needPlayers", message: "server text" }, 0);
      expect(flow.screen()).toMatchObject({ notice: PARTY_ERRORS.needPlayers.message });
    });

    it("clears the notice on the next state", () => {
      const flow = new PartyFlow("me");
      flow.receive(state(), 0);
      flow.receive({ t: "partyError", code: "onlyHost", message: "server text" }, 0);
      flow.receive(state(), 0);
      expect(flow.screen()).toMatchObject({ notice: undefined });
    });
  });
});
