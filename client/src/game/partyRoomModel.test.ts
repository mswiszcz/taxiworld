import {
  PARTY,
  PARTY_MAPS,
  RANDOM_MAP,
  defaultPersona,
  encodePersona,
  type PartyMapChoice,
  type PartyMemberView,
  type PartySettings,
  type PartyStateMessage,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { formatMoney } from "./format.ts";
import {
  PARTY_PRESETS,
  activePartyPreset,
  applyPartyPreset,
  canStart,
  gameProgress,
  isHost,
  mapHint,
  memberRows,
  rulesSummary,
  timerName,
  withBots,
  withGps,
  withLiveEvents,
  withLocked,
  withMap,
  withRounds,
  withSharedClock,
} from "./partyRoomModel.ts";

const HOST_ID = "host";
const GUEST_ID = "guest";

function member(overrides: Partial<PartyMemberView> = {}): PartyMemberView {
  return {
    id: HOST_ID,
    name: "Ada",
    car: "cabbie",
    persona: encodePersona(defaultPersona("female")),
    connected: true,
    isHost: true,
    inRound: false,
    driving: false,
    roundMoney: null,
    rounds: [],
    total: 0,
    ...overrides,
  };
}

function settings(overrides: Partial<PartySettings> = {}): PartySettings {
  return {
    rounds: 3,
    maps: [RANDOM_MAP, RANDOM_MAP, RANDOM_MAP],
    bots: "few",
    sharedClock: null,
    locked: false,
    gps: true,
    ...overrides,
  };
}

function party(overrides: Partial<PartyStateMessage> = {}): PartyStateMessage {
  return {
    t: "partyState",
    code: "K7QX",
    hostId: HOST_ID,
    phase: "room",
    settings: settings(),
    members: [member(), member({ id: GUEST_ID, name: "Bea", isHost: false })],
    round: null,
    map: null,
    day: null,
    nextMap: null,
    endsInMs: null,
    ...overrides,
  };
}

describe("with a host and a guest", () => {
  it("reports the host as host", () => {
    expect(isHost(party(), HOST_ID)).toBe(true);
  });

  it("reports the guest as not host", () => {
    expect(isHost(party(), GUEST_ID)).toBe(false);
  });
});

describe("when checking whether to start", () => {
  it("refuses with one connected member", () => {
    const state = party({ members: [member()] });
    expect(canStart(state)).toBe(false);
  });

  it("allows with two connected members", () => {
    expect(canStart(party())).toBe(true);
  });

  it("ignores disconnected members", () => {
    const state = party({ members: [member(), member({ id: GUEST_ID, connected: false })] });
    expect(canStart(state)).toBe(false);
  });
});

describe("when changing the round count", () => {
  it("appends a random map on plus", () => {
    const next = withRounds(settings({ rounds: 3 }), 4);
    expect(next).toEqual(
      settings({ rounds: 4, maps: [RANDOM_MAP, RANDOM_MAP, RANDOM_MAP, RANDOM_MAP] }),
    );
  });

  it("keeps the existing maps when growing", () => {
    const current = settings({ rounds: 2, maps: ["london-soho", RANDOM_MAP] });
    expect(withRounds(current, 3)?.maps).toEqual(["london-soho", RANDOM_MAP, RANDOM_MAP]);
  });

  it("truncates maps when shrinking", () => {
    const current = settings({
      rounds: 3,
      maps: ["london-soho", "london-westminster", RANDOM_MAP],
    });
    expect(withRounds(current, 2)?.maps).toEqual(["london-soho", "london-westminster"]);
  });

  it("returns null below the minimum", () => {
    const current = settings({ rounds: PARTY.minRounds, maps: [RANDOM_MAP] });
    expect(withRounds(current, PARTY.minRounds - 1)).toBeNull();
  });

  it("returns null above the maximum", () => {
    const maps: PartyMapChoice[] = Array.from({ length: PARTY.maxRounds }, () => RANDOM_MAP);
    const current = settings({ rounds: PARTY.maxRounds, maps });
    expect(withRounds(current, PARTY.maxRounds + 1)).toBeNull();
  });
});

describe("when changing one round's map", () => {
  it("changes only that round", () => {
    const next = withMap(settings(), 1, "london-soho");
    expect(next.maps).toEqual([RANDOM_MAP, "london-soho", RANDOM_MAP]);
    expect(next.rounds).toBe(3);
  });

  it("leaves the original settings untouched", () => {
    const original = settings();
    withMap(original, 1, "london-soho");
    expect(original.maps).toEqual([RANDOM_MAP, RANDOM_MAP, RANDOM_MAP]);
  });
});

describe("when changing bots or lock", () => {
  it("changes only the bot level", () => {
    expect(withBots(settings(), "busy")).toEqual(settings({ bots: "busy" }));
  });

  it("changes only the lock", () => {
    expect(withLocked(settings(), true)).toEqual(settings({ locked: true }));
  });

  it("changes only GPS", () => {
    expect(withGps(settings({ locked: true }), false)).toEqual(
      settings({ locked: true, gps: false }),
    );
  });
});

describe("when choosing the timer", () => {
  it("changes only the shared clock", () => {
    expect(withSharedClock(settings(), 180)).toEqual(settings({ sharedClock: 180 }));
  });

  it("names personal clocks", () => {
    expect(timerName(null)).toBe("Personal clocks");
  });

  it("names a shared clock by its length", () => {
    expect(timerName(90)).toBe("Shared 1:30");
  });
});

describe("when describing a map", () => {
  it("says any map for random", () => {
    expect(mapHint(RANDOM_MAP)).toEqual(["Any map"]);
  });

  it("gives the blurb and cab range for a district", () => {
    const soho = PARTY_MAPS["london-soho"];
    expect(mapHint("london-soho")).toEqual([
      soho.blurb,
      `Best for ${soho.suggestedCabs[0]}–${soho.suggestedCabs[1]} cabs`,
    ]);
  });
});

describe("when listing members", () => {
  it("marks self and the host", () => {
    const rows = memberRows(party(), HOST_ID);
    expect(rows[0]).toMatchObject({ label: "Ada (you)", host: true });
    expect(rows[1]).toMatchObject({ label: "Bea", host: false });
  });

  it("shows the car display name", () => {
    expect(memberRows(party(), HOST_ID)[0]?.car).toBe("Hackney Classic");
  });

  it("carries the persona", () => {
    expect(memberRows(party(), HOST_ID)[0]?.persona).toBe(encodePersona(defaultPersona("female")));
  });

  it("makes others kickable for the host only", () => {
    const rows = memberRows(party(), HOST_ID);
    expect(rows.map((row) => row.kickable)).toEqual([false, true]);
  });

  it("makes nobody kickable for a guest", () => {
    const rows = memberRows(party(), GUEST_ID);
    expect(rows.map((row) => row.kickable)).toEqual([false, false]);
  });

  it("flags a disconnected member as reconnecting", () => {
    const state = party({
      members: [member(), member({ id: GUEST_ID, name: "Bea", connected: false })],
    });
    expect(memberRows(state, HOST_ID)[1]?.reconnecting).toBe(true);
  });
});

describe("when a game is in progress", () => {
  const playing = (overrides: Partial<PartyStateMessage> = {}) =>
    party({ phase: "round", round: 1, map: "london-soho", ...overrides });

  it("has no progress in the room", () => {
    expect(gameProgress(party(), HOST_ID)).toBeNull();
  });

  it("names the round being played", () => {
    expect(gameProgress(playing(), HOST_ID)?.title).toBe("Round 2 of 3 in progress");
    expect(gameProgress(playing({ phase: "countdown" }), HOST_ID)?.title).toBe(
      "Round 2 of 3 starting",
    );
    expect(gameProgress(playing({ phase: "interlude" }), HOST_ID)?.title).toBe("Round 2 of 3 done");
    expect(gameProgress(playing({ phase: "results" }), HOST_ID)?.title).toBe("Game over");
  });

  it("tells a sitting-out player when they join", () => {
    expect(gameProgress(playing(), GUEST_ID)?.detail).toBe("You'll join next round.");
  });

  it("says nothing more to a player in the round", () => {
    const members = [member({ inRound: true }), member({ id: GUEST_ID, inRound: true })];
    expect(gameProgress(playing({ members }), HOST_ID)?.detail).toBeUndefined();
  });

  it("ranks the live standings by total", () => {
    const members = [
      member({ name: "Ada", total: 10, roundMoney: 4, inRound: true }),
      member({ id: GUEST_ID, name: "Bea", total: 25, roundMoney: null }),
    ];
    expect(gameProgress(playing({ members }), GUEST_ID)?.standings).toEqual([
      { id: GUEST_ID, label: "Bea (you)", round: "—", total: formatMoney(25) },
      { id: HOST_ID, label: "Ada", round: formatMoney(4), total: formatMoney(10) },
    ]);
  });

  it("makes nobody kickable", () => {
    expect(memberRows(playing(), HOST_ID).some((row) => row.kickable)).toBe(false);
  });
});

describe("party presets and summary", () => {
  it("applies presets while keeping locked, gps, and liveEvents flags", () => {
    const base = settings({ locked: true, gps: false, liveEvents: false });
    const cup = applyPartyPreset(base, "cup");
    expect(cup).toEqual({
      rounds: 3,
      maps: [RANDOM_MAP, RANDOM_MAP, RANDOM_MAP],
      bots: "few",
      sharedClock: 180,
      locked: true,
      gps: false,
      liveEvents: false,
    });
    expect(activePartyPreset(cup)).toBe("cup");
    expect(withLiveEvents(cup, true).liveEvents).toBe(true);
  });

  it("matches quick and chaos presets and falls back to custom", () => {
    for (const preset of PARTY_PRESETS) {
      expect(activePartyPreset(applyPartyPreset(settings(), preset.id))).toBe(preset.id);
    }
    expect(activePartyPreset(settings({ sharedClock: null }))).toBe("custom");
  });

  it("formats a concise one-line rules summary", () => {
    expect(rulesSummary(applyPartyPreset(settings(), "quick"))).toBe(
      "1 round · 3:00 shared · Random map · Few bots",
    );
    expect(
      rulesSummary({
        rounds: 2,
        maps: ["london", "london-soho"],
        bots: "off",
        sharedClock: null,
        locked: true,
        gps: false,
        liveEvents: false,
      }),
    ).toBe("2 rounds · Personal clocks · Mixed maps · No bots · Events off · GPS off · Locked");
    expect(
      rulesSummary({
        rounds: 1,
        maps: ["london"],
        bots: "few",
        sharedClock: 180,
        locked: false,
        gps: true,
        mood: "sunset",
      }),
    ).toBe("1 round · 3:00 shared · All of Central London · Few bots · Golden Rush");
  });
});
