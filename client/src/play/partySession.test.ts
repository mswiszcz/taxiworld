import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PARTY_SETTINGS,
  PARTY_ERRORS,
  defaultPersona,
  encodePersona,
  type ClientRequest,
  type PartyMemberView,
  type PartyResultsMessage,
  type PartyStateMessage,
  type ServerMessage,
} from "@taxiworld/shared";
import {
  ANOTHER_TAB_NOTICE,
  CAR_LOCKED_NOTICE,
  CLOSE_CAR_LOCKED,
  CLOSE_REPLACED,
  type GameSocketHandlers,
} from "../net/socket.ts";
import { midgameThen } from "../ui/adBreak.ts";
import { renderPartyResults, renderWaitingForOthers } from "../ui/partyCards.ts";
import { renderPartyRoom, type PartyRoomActions } from "../ui/partyRoom.ts";
import { PartySession, type PartySessionOptions } from "./partySession.ts";

vi.mock("../ui/partyRoom.ts", () => ({
  renderPartyRoom: vi.fn(() => ({ element: { id: "room" }, update: vi.fn(), dispose: vi.fn() })),
}));

vi.mock("../ui/adBreak.ts", () => ({
  midgameThen: vi.fn((_moment: string, show: () => void) => show()),
}));

vi.mock("../ui/partyCards.ts", () => {
  const card = (id: string) => () => ({ element: { id }, update: vi.fn(), dispose: vi.fn() });
  return {
    renderWaitingForOthers: vi.fn(card("waiting")),
    renderInterlude: vi.fn(card("interlude")),
    renderPartyResults: vi.fn(card("results")),
  };
});

const PERSONA = encodePersona(defaultPersona("male"));

function member(id: string, overrides: Partial<PartyMemberView> = {}): PartyMemberView {
  return {
    id,
    name: id,
    car: "cabbie",
    persona: PERSONA,
    connected: true,
    isHost: false,
    inRound: true,
    driving: false,
    roundMoney: 0,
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

const results: PartyResultsMessage = { t: "partyResults", standings: [] };

function harness(link: Promise<string | null> = Promise.resolve("https://taxi.example/p/K7QX")) {
  let handlers: GameSocketHandlers | undefined;
  const sent: ClientRequest[] = [];
  const socket = { send: vi.fn((message: ClientRequest) => sent.push(message)), close: vi.fn() };
  const callbacks = {
    leave: vi.fn(),
    fatal: vi.fn(),
    unauthorized: vi.fn(),
    carLocked: vi.fn(),
  };
  const host = { show: vi.fn(), overlay: vi.fn() };
  const match = { start: vi.fn(() => Promise.resolve()), dispose: vi.fn() };
  const rounds = vi.fn<PartySessionOptions["rounds"]>(() => match);
  const options: PartySessionOptions = {
    code: "K7QX",
    link,
    session: { token: "t0k", user: { id: "me", username: "me", guest: true } },
    loadout: { car: "cabbie", persona: PERSONA, body: "hackney" },
    platform: "poki",
    host,
    connect: (next) => {
      handlers = next;
      return socket;
    },
    rounds,
    prefetch: vi.fn(),
    copy: vi.fn(() => Promise.resolve()),
    badge: vi.fn(() => Promise.resolve("data:image/png;base64,")),
    now: () => 0,
    callbacks,
  };
  const session = new PartySession(options);
  const receive = (message: ServerMessage) => handlers!.message(message);
  return {
    session,
    handlers: handlers!,
    receive,
    sent,
    socket,
    callbacks,
    host,
    match,
    rounds,
    copy: options.copy,
  };
}

function roomActions(): PartyRoomActions {
  return vi.mocked(renderPartyRoom).mock.calls.at(-1)![1];
}

function holdResultsAd(): () => void {
  let finish: (() => void) | undefined;
  vi.mocked(midgameThen).mockImplementation((moment, show) => {
    if (moment === "partyResults") finish = show;
    else show();
  });
  return () => finish?.();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(midgameThen).mockImplementation((_moment, show) => show());
});

describe("PartySession", () => {
  it("joins with the party code", () => {
    const { handlers } = harness();
    expect(handlers.hello()).toEqual({
      t: "hello",
      token: "t0k",
      party: "K7QX",
      car: "cabbie",
      persona: PERSONA,
      body: "hackney",
      platform: "poki",
    });
  });

  describe("with a pending invite link", () => {
    it("shows the room without a link", () => {
      const { receive } = harness(new Promise(() => undefined));
      receive(state());
      expect(vi.mocked(renderPartyRoom).mock.calls.at(-1)![0].link).toBeNull();
    });

    it("adds the link once it resolves", async () => {
      const { receive } = harness();
      receive(state());
      await Promise.resolve();
      const room = vi.mocked(renderPartyRoom).mock.results.at(-1)!.value;
      expect(room.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ link: "https://taxi.example/p/K7QX" }),
      );
    });
  });

  it("shows the room on the first state", () => {
    const { receive, host } = harness();
    receive(state());
    expect(host.show).toHaveBeenLastCalledWith({ id: "room" });
  });

  it("sends the host's room actions and copies the room code", async () => {
    const { receive, sent, copy } = harness();
    receive(state());
    roomActions().start();
    roomActions().kick("ann");
    await roomActions().copyCode("K7QX");
    expect(sent).toEqual([{ t: "startParty" }, { t: "kick", id: "ann" }]);
    expect(copy).toHaveBeenCalledWith("K7QX");
  });

  describe("when a round starts", () => {
    it("mounts the map on the stage", () => {
      const { receive, host, rounds } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      expect(rounds).toHaveBeenCalledWith(
        { round: 0, map: "london-soho", day: "2026-12-06", startTick: 90 },
        expect.any(Function),
      );
      expect(host.show).toHaveBeenLastCalledWith("stage");
    });

    it("never breaks as it mounts", () => {
      const { receive } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      expect(midgameThen).not.toHaveBeenCalled();
    });

    it("breaks when the interlude starts", () => {
      const { receive } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      receive(state({ phase: "interlude", round: 0, map: "london-soho", nextMap: "london" }));
      expect(midgameThen).toHaveBeenCalledWith("partyInterlude", expect.any(Function));
    });

    it("never sends startShift", () => {
      const { receive, rounds, sent } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      const connect = rounds.mock.calls[0]![1];
      connect({ message: vi.fn(), status: vi.fn() }, "2026-12-06").send({ t: "startShift" });
      expect(sent).toEqual([]);
    });

    it("updates the waiting card in place", () => {
      const { receive } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      const round = state({ phase: "round", round: 0, map: "london-soho" });
      receive(round);
      receive({ t: "events", events: [] });
      receive({ ...round, members: [member("me", { roundMoney: 5 })] });
      expect(renderWaitingForOthers).toHaveBeenCalledTimes(1);
      const view = vi.mocked(renderWaitingForOthers).mock.results[0]!.value as {
        update: ReturnType<typeof vi.fn>;
      };
      expect(view.update).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the game is over", () => {
    it("keeps the podium until Back to room", () => {
      const { receive, host, sent, match } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      receive(state({ phase: "results", round: 0, map: "london-soho" }));
      receive(results);
      receive(state());
      expect(host.overlay).toHaveBeenLastCalledWith({ id: "results" });
      expect(match.dispose).not.toHaveBeenCalled();
      vi.mocked(renderPartyResults).mock.calls[0]![3].backToRoom();
      expect(midgameThen).toHaveBeenCalledWith("partyRoom", expect.any(Function));
      expect(sent).toEqual([]);
      expect(match.dispose).toHaveBeenCalledTimes(1);
      expect(host.overlay).toHaveBeenLastCalledWith(undefined);
      expect(host.show).toHaveBeenLastCalledWith({ id: "room" });
    });

    it("runs a midgame ad and sends playAgain on Play Again", () => {
      let finishRematchAd: (() => void) | undefined;
      vi.mocked(midgameThen).mockImplementation((moment, show) => {
        if (moment === "partyRoom") finishRematchAd = show;
        else show();
      });
      const { receive, sent } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      receive(state({ phase: "results", round: 0, map: "london-soho" }));
      receive(results);
      vi.mocked(renderPartyResults).mock.calls[0]![3].playAgain();
      expect(midgameThen).toHaveBeenCalledWith("partyRoom", expect.any(Function));
      expect(sent).toEqual([]);
      finishRematchAd?.();
      expect(sent).toEqual([{ t: "playAgain" }]);
    });
  });

  describe("with an ad before the podium", () => {
    const finishRound = (receive: (message: ServerMessage) => void) => {
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      receive(state({ phase: "results", round: 0, map: "london-soho" }));
      receive(results);
    };

    it("shows the podium after the ad", () => {
      const finish = holdResultsAd();
      const { receive, host } = harness();
      finishRound(receive);
      expect(host.overlay).not.toHaveBeenCalledWith({ id: "results" });
      finish();
      expect(host.overlay).toHaveBeenLastCalledWith({ id: "results" });
    });

    it("asks for one ad per podium", () => {
      const { receive } = harness();
      finishRound(receive);
      receive(state());
      expect(midgameThen).toHaveBeenCalledWith("partyResults", expect.any(Function));
      expect(
        vi.mocked(midgameThen).mock.calls.filter(([moment]) => moment === "partyResults"),
      ).toHaveLength(1);
    });

    it("drops the podium after leaving", () => {
      const finish = holdResultsAd();
      const { receive, host, session } = harness();
      finishRound(receive);
      session.dispose();
      finish();
      expect(host.overlay).not.toHaveBeenCalledWith({ id: "results" });
    });
  });

  describe("with a card on screen", () => {
    it("reports the HUD as covered", () => {
      const { receive, session } = harness();
      receive(state({ phase: "countdown", round: 0, map: "london-soho" }));
      receive({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: "2026-12-06",
        startTick: 90,
        roundSeconds: 90,
      });
      expect(session.covered()).toBe(false);
      receive(state({ phase: "results", round: 0, map: "london-soho" }));
      receive(results);
      expect(session.covered()).toBe(true);
    });
  });

  describe("with party settings", () => {
    it("has none before the first state", () => {
      expect(harness().session.settings()).toBeUndefined();
    });

    it("follows the latest state", () => {
      const { receive, session } = harness();
      receive(state());
      receive(state({ settings: { ...DEFAULT_PARTY_SETTINGS, gps: false } }));
      expect(session.settings()?.gps).toBe(false);
    });
  });

  describe("with a fatal party error", () => {
    it("stops reconnecting and exits", () => {
      const { receive, socket, callbacks } = harness();
      receive({ t: "partyError", code: "full", message: "full" });
      expect(socket.close).toHaveBeenCalledTimes(1);
      expect(callbacks.fatal).toHaveBeenCalledWith(PARTY_ERRORS.full.message);
    });

    it("ignores messages afterwards", () => {
      const { receive, host } = harness();
      receive({ t: "partyError", code: "kicked", message: "kicked" });
      receive(state());
      expect(host.show).not.toHaveBeenCalledWith({ id: "room" });
    });
  });

  describe("with a non-fatal party error", () => {
    it("keeps the socket and shows a notice", () => {
      const { receive, socket } = harness();
      receive(state());
      receive({ t: "partyError", code: "needPlayers", message: "x" });
      expect(socket.close).not.toHaveBeenCalled();
      const room = vi.mocked(renderPartyRoom).mock.results[0]!.value as {
        update: ReturnType<typeof vi.fn>;
      };
      expect(room.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ notice: PARTY_ERRORS.needPlayers.message }),
      );
    });
  });

  describe("when another tab takes over", () => {
    it("exits with the other-tab notice", () => {
      const { handlers, callbacks, socket } = harness();
      handlers.ended!(CLOSE_REPLACED);
      expect(socket.close).toHaveBeenCalledTimes(1);
      expect(callbacks.fatal).toHaveBeenCalledWith(ANOTHER_TAB_NOTICE);
    });
  });

  describe("when the session expires", () => {
    it("closes and reports it", () => {
      const { receive, socket, callbacks } = harness();
      receive({ t: "error", code: "unauthorized", message: "nope" });
      expect(socket.close).toHaveBeenCalledTimes(1);
      expect(callbacks.unauthorized).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the cab is locked", () => {
    it("closes and passes the message on", () => {
      const { receive, handlers, socket, callbacks } = harness();
      receive({ t: "error", code: "carLocked", message: "You don't own that cab" });
      handlers.ended!(CLOSE_CAR_LOCKED);
      expect(socket.close).toHaveBeenCalledTimes(1);
      expect(callbacks.carLocked).toHaveBeenCalledExactlyOnceWith("You don't own that cab");
      expect(callbacks.unauthorized).not.toHaveBeenCalled();
      expect(callbacks.fatal).not.toHaveBeenCalled();
    });

    it("reports a bare locked close", () => {
      const { handlers, callbacks } = harness();
      handlers.ended!(CLOSE_CAR_LOCKED);
      expect(callbacks.carLocked).toHaveBeenCalledWith(CAR_LOCKED_NOTICE);
    });
  });

  it("leaves from the room", () => {
    const { receive, socket, callbacks } = harness();
    receive(state());
    roomActions().leave();
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(callbacks.leave).toHaveBeenCalledTimes(1);
  });
});
