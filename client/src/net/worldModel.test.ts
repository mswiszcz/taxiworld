import { describe, expect, it } from "vitest";
import {
  defaultPersona,
  encodeBuild,
  encodePersona,
  encodeSnapshot,
  type CarView,
  type CosmeticLoadout,
  type RosterEntry,
  type SelfState,
} from "@taxiworld/shared";
import { DEFAULT_LOOK } from "../game/cabLook.ts";
import { Roster, readSnapshot } from "./worldModel.ts";

const SELF: SelfState = {
  net: 1,
  timeLeft: 60,
  money: 0,
  fares: 0,
  poaches: 0,
  onShift: true,
  fare: null,
  item: null,
  effects: [],
  streak: 0,
  tier: "plain",
  rank: 1,
  ranked: 1,
  lastInputSeq: 0,
  nitro: 1,
  boosting: false,
  wallet: 0,
  mission: null,
};

function car(net: number, overrides: Partial<CarView> = {}): CarView {
  return {
    net,
    x: net * 10,
    y: 0,
    z: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    drifting: false,
    hasFare: false,
    onShift: true,
    parked: false,
    airborne: false,
    vip: false,
    immune: false,
    boosting: false,
    tier: "plain",
    effects: [],
    ...overrides,
  };
}

function message(cars: CarView[]) {
  return encodeSnapshot({
    tick: 1,
    cars,
    traffic: [],
    customers: [],
    parcels: [],
    coins: [],
    board: [],
    crown: null,
    self: SELF,
  });
}

function entry(
  net: number,
  name: string,
  bot = false,
  cosmetics: CosmeticLoadout = {},
): RosterEntry {
  const build = encodeBuild({ body: "hackney", cosmetics, plate: undefined });
  return { net, name, car: "hatch", persona: encodePersona(defaultPersona("female")), bot, build };
}

describe("readSnapshot", () => {
  const roster = new Roster();
  roster.reset([
    entry(1, "me"),
    entry(2, "Rival", false, { paint: "paintPillarBoxRed" }),
    entry(3, "Robo", true),
  ]);

  it("splits the own cab from remotes", () => {
    const frame = readSnapshot(message([car(1), car(2)]), roster, 1);
    expect(frame.own?.net).toBe(1);
    expect([...frame.remotes.keys()]).toEqual([2]);
  });

  it("maps roster names and looks", () => {
    const frame = readSnapshot(message([car(3, { tier: "gold" })]), roster, 1);
    expect(frame.remotes.get(3)).toMatchObject({ name: "Robo", bot: true, car: "hatch" });
    expect(frame.remotes.get(3)?.tier).toBe("gold");
  });

  it("dresses cabs in their cosmetics", () => {
    const frame = readSnapshot(message([car(2), car(3)]), roster, 1);
    expect(frame.remotes.get(2)?.look.paint).toBe("#d50a0a");
    expect(frame.remotes.get(3)?.look).toEqual(DEFAULT_LOOK);
  });

  it("decodes effect bits", () => {
    const frame = readSnapshot(
      message([car(2, { effects: ["juggernaut", "overdrive"] })]),
      roster,
      1,
    );
    expect(frame.remotes.get(2)?.effects).toEqual(["juggernaut", "overdrive"]);
  });

  it("drops cabs missing from the frame", () => {
    readSnapshot(message([car(2), car(3)]), roster, 1);
    const next = readSnapshot(message([car(2)]), roster, 1);
    expect(next.remotes.has(3)).toBe(false);
  });

  describe("with a net missing from the roster", () => {
    it("falls back to a generic cab", () => {
      const frame = readSnapshot(message([car(9)]), roster, 1);
      expect(frame.remotes.get(9)).toMatchObject({ name: "Cab 9", bot: false, car: "cabbie" });
      expect(frame.remotes.get(9)?.look).toEqual(DEFAULT_LOOK);
    });
  });

  describe("without the own cab in range", () => {
    it("leaves own undefined", () => {
      expect(readSnapshot(message([car(2)]), roster, 1).own).toBeUndefined();
    });
  });
});

describe("Roster", () => {
  it("adds joined cabs", () => {
    const roster = new Roster();
    roster.apply({ kind: "joined", net: 5, player: entry(5, "Newbie") });
    expect(roster.name(5)).toBe("Newbie");
  });

  it("forgets cabs that left", () => {
    const roster = new Roster();
    roster.reset([entry(5, "Gone")]);
    roster.apply({ kind: "left", net: 5 });
    expect(roster.get(5)).toBeUndefined();
  });

  it("resolves a cab's look", () => {
    const roster = new Roster();
    roster.apply({
      kind: "joined",
      net: 5,
      player: entry(5, "Flash", false, { horn: "hornFoghorn" }),
    });
    expect(roster.look(5).horn).toBe("foghorn");
  });

  describe("with a malformed build", () => {
    it("shows the stock look", () => {
      const roster = new Roster();
      roster.reset([{ ...entry(5, "Odd"), build: "<script>" }]);
      expect(roster.look(5)).toEqual(DEFAULT_LOOK);
    });
  });

  it("replaces everything on reset", () => {
    const roster = new Roster();
    roster.reset([entry(5, "Old")]);
    roster.reset([entry(6, "New")]);
    expect(roster.size).toBe(1);
  });
});
