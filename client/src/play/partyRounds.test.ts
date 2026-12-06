import { describe, expect, it, vi } from "vitest";
import type { ClientRequest, ServerMessage, WelcomeMessage } from "@taxiworld/shared";
import type { PartyRound } from "../game/partyFlow.ts";
import {
  PartyRounds,
  type MatchConnector,
  type MatchLink,
  type MatchLinkHandlers,
} from "./partyRounds.ts";

const DAY = "2026-12-06";
const welcome = { t: "welcome", selfId: "me" } as WelcomeMessage;
const snapshot = { t: "snapshot", k: 1 } as Extract<ServerMessage, { t: "snapshot" }>;
const events: Extract<ServerMessage, { t: "events" }> = { t: "events", events: [] };

function round(map: PartyRound["map"], index = 0): PartyRound {
  return { round: index, map, day: DAY, startTick: 300 };
}

interface FakeMatch {
  connect: MatchConnector;
  link: MatchLink | undefined;
  received: ServerMessage[];
  handlers: MatchLinkHandlers;
  open: () => MatchLink;
}

function harness() {
  const log: string[] = [];
  const sent: ClientRequest[] = [];
  const matches: FakeMatch[] = [];
  const rounds = new PartyRounds(
    (party, connect) => {
      log.push(`create ${party.map}`);
      const fake: FakeMatch = {
        connect,
        link: undefined,
        received: [],
        handlers: {
          message: (message) => fake.received.push(message),
          status: (status) => log.push(`status ${status.kind}`),
        },
        open: () => (fake.link = connect(fake.handlers, DAY)),
      };
      matches.push(fake);
      return {
        start: () => {
          log.push(`start ${party.map}`);
          return Promise.resolve();
        },
        dispose: () => log.push(`dispose ${party.map}`),
      };
    },
    (message) => sent.push(message),
  );
  return { rounds, log, sent, matches };
}

describe("PartyRounds", () => {
  it("disposes the last map before the next", () => {
    const { rounds, log } = harness();
    rounds.mount(round("london-soho"));
    rounds.mount(round("london", 1));
    expect(log).toEqual([
      "create london-soho",
      "start london-soho",
      "dispose london-soho",
      "create london",
      "start london",
    ]);
  });

  it("disposes on unmount", () => {
    const { rounds, log } = harness();
    rounds.mount(round("london-soho"));
    rounds.unmount();
    rounds.unmount();
    expect(log.filter((line) => line.startsWith("dispose"))).toEqual(["dispose london-soho"]);
  });

  describe("when the map is loading", () => {
    it("holds the welcome until connected", () => {
      const { rounds, matches } = harness();
      rounds.mount(round("london-soho"));
      rounds.deliver(welcome);
      rounds.deliver(snapshot);
      rounds.deliver(events);
      expect(matches[0]!.received).toEqual([]);
      matches[0]!.open();
      expect(matches[0]!.received).toEqual([welcome, snapshot, events]);
    });

    it("replays every message in order", () => {
      const { rounds, matches } = harness();
      rounds.mount(round("london-soho"));
      const joined: Extract<ServerMessage, { t: "events" }> = {
        t: "events",
        events: [{ kind: "left", net: 4 }],
      };
      const later = { ...snapshot, k: 2 };
      const resumed = { ...welcome, resumed: true };
      for (const message of [welcome, events, snapshot, joined, resumed, later, events]) {
        rounds.deliver(message);
      }
      matches[0]!.open();
      expect(matches[0]!.received).toEqual([welcome, events, joined, resumed, later, events]);
    });

    it("replays ads buffered before attach after the welcome", () => {
      const { rounds, matches } = harness();
      rounds.mount(round("london-soho"));
      const ads: Extract<ServerMessage, { t: "ads" }> = { t: "ads", ads: [[1, "neon"]] };
      rounds.deliver(ads);
      rounds.deliver(welcome);
      matches[0]!.open();
      expect(matches[0]!.received).toEqual([ads, welcome]);
    });

    it("keeps every event of a slow load", () => {
      const { rounds, matches } = harness();
      rounds.mount(round("london-soho"));
      rounds.deliver(welcome);
      for (let i = 0; i < 500; i++) {
        rounds.deliver({ t: "events", events: [{ kind: "left", net: i }] });
        rounds.deliver({ ...snapshot, k: i });
      }
      matches[0]!.open();
      const received = matches[0]!.received;
      expect(received.filter((message) => message.t === "events")).toHaveLength(500);
      expect(received.at(-1)).toEqual({ ...snapshot, k: 499 });
    });
  });

  it("passes messages once connected", () => {
    const { rounds, matches } = harness();
    rounds.mount(round("london-soho"));
    matches[0]!.open();
    rounds.deliver(snapshot);
    expect(matches[0]!.received).toEqual([snapshot]);
  });

  it("drops messages with no round", () => {
    const { rounds, matches } = harness();
    rounds.deliver(welcome);
    rounds.mount(round("london-soho"));
    matches[0]!.open();
    expect(matches[0]!.received).toEqual([]);
  });

  it("replays the socket status on connect", () => {
    const { rounds, matches, log } = harness();
    rounds.setStatus({ kind: "open" });
    rounds.mount(round("london-soho"));
    matches[0]!.open();
    expect(log.at(-1)).toBe("status open");
  });

  describe("when the match sends", () => {
    it("forwards gameplay messages", () => {
      const { rounds, matches, sent } = harness();
      rounds.mount(round("london-soho"));
      matches[0]!.open().send({ t: "useItem" });
      expect(sent).toEqual([{ t: "useItem" }]);
    });

    it("never sends startShift", () => {
      const { rounds, matches, sent } = harness();
      rounds.mount(round("london-soho"));
      matches[0]!.open().send({ t: "startShift" });
      expect(sent).toEqual([]);
    });

    it("silences a disposed round", () => {
      const { rounds, matches, sent } = harness();
      rounds.mount(round("london-soho"));
      const link = matches[0]!.open();
      rounds.mount(round("london", 1));
      link.send({ t: "useItem" });
      rounds.deliver(snapshot);
      expect(sent).toEqual([]);
      expect(matches[0]!.received).toEqual([]);
    });

    it("stops delivery after close", () => {
      const { rounds, matches } = harness();
      rounds.mount(round("london-soho"));
      matches[0]!.open().close();
      rounds.deliver(snapshot);
      expect(matches[0]!.received).toEqual([]);
    });
  });

  it("ignores a stale connect", () => {
    const { rounds, matches } = harness();
    rounds.mount(round("london-soho"));
    rounds.mount(round("london", 1));
    const status = vi.fn();
    matches[0]!.connect({ message: vi.fn(), status }, DAY);
    expect(status).not.toHaveBeenCalled();
  });
});
