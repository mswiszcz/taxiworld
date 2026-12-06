import {
  defaultPersona,
  encodePersona,
  type PartyMemberView,
  type PartyResultEntry,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import {
  once,
  placesByMoney,
  podium,
  rest,
  secondsLeft,
  soleWinner,
  waitingRows,
} from "./partyCardsModel.ts";

function member(overrides: Partial<PartyMemberView> & Pick<PartyMemberView, "id" | "name">) {
  return {
    car: "hatch",
    persona: encodePersona(defaultPersona("male")),
    connected: true,
    isHost: false,
    inRound: true,
    driving: false,
    roundMoney: 0,
    rounds: [],
    total: 0,
    ...overrides,
  } as PartyMemberView;
}

function entry(id: string, place: number) {
  return {
    id,
    name: id.toUpperCase(),
    car: "hatch",
    place,
    total: 0,
    rounds: [],
  } as PartyResultEntry;
}

describe("waitingRows", () => {
  it("when members are out of the round, drops them", () => {
    const rows = waitingRows([
      member({ id: "a", name: "Ann", roundMoney: 5 }),
      member({ id: "b", name: "Bob", roundMoney: 9, inRound: false }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["a"]);
  });

  it("when money differs, sorts by round money descending", () => {
    const rows = waitingRows([
      member({ id: "a", name: "Ann", roundMoney: 1 }),
      member({ id: "b", name: "Bob", roundMoney: 7 }),
      member({ id: "c", name: "Cy", roundMoney: 4 }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["b", "c", "a"]);
  });

  it("when round money is null, places it last", () => {
    const rows = waitingRows([
      member({ id: "a", name: "Ann", roundMoney: null }),
      member({ id: "b", name: "Bob", roundMoney: 0 }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["b", "a"]);
  });

  it("when money is equal, sorts by name", () => {
    const rows = waitingRows([
      member({ id: "a", name: "Zed", roundMoney: 3 }),
      member({ id: "b", name: "Amy", roundMoney: 3 }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["b", "a"]);
  });

  it("when given no members, returns an empty list", () => {
    expect(waitingRows([])).toEqual([]);
  });
});

describe("placesByMoney", () => {
  it("when money is tied, shares a place and skips the next", () => {
    expect(placesByMoney([{ money: 100 }, { money: 100 }, { money: 50 }])).toEqual([1, 1, 3]);
  });

  it("when money is all different, numbers places in order", () => {
    expect(placesByMoney([{ money: 30 }, { money: 20 }, { money: 10 }])).toEqual([1, 2, 3]);
  });

  it("when given no standings, returns an empty list", () => {
    expect(placesByMoney([])).toEqual([]);
  });
});

describe("secondsLeft", () => {
  it("when time remains, rounds up to whole seconds", () => {
    expect(secondsLeft(10_000, 4_500)).toBe(6);
  });

  it("when the end is in the past, never goes below zero", () => {
    expect(secondsLeft(10_000, 13_000)).toBe(0);
  });

  it("when the end is exactly now, returns zero", () => {
    expect(secondsLeft(10_000, 10_000)).toBe(0);
  });
});

describe("podium and rest", () => {
  const results = [entry("a", 1), entry("b", 1), entry("c", 3), entry("d", 4)];

  it("when first place is tied, puts both on the podium", () => {
    expect(podium(results).map((row) => row.id)).toEqual(["a", "b", "c"]);
  });

  it("when places are above three, lists them as the rest", () => {
    expect(rest(results).map((row) => row.id)).toEqual(["d"]);
  });

  it("when a tie straddles third place, keeps it on the podium", () => {
    const tied = [entry("a", 1), entry("b", 2), entry("c", 3), entry("d", 3), entry("e", 5)];
    expect(podium(tied).map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
    expect(rest(tied).map((row) => row.id)).toEqual(["e"]);
  });

  it("when there are no results, both lists are empty", () => {
    expect(podium([])).toEqual([]);
    expect(rest([])).toEqual([]);
  });
});

describe("once", () => {
  it("when called twice, runs the function once", () => {
    const fn = vi.fn();
    const guarded = once(fn);
    guarded();
    guarded();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("when never called, does not run the function", () => {
    const fn = vi.fn();
    once(fn);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("soleWinner", () => {
  it("names the only first place", () => {
    expect(soleWinner([entry("a", 1), entry("b", 2)])).toBe("a");
  });

  describe("with a tie at first", () => {
    it("names nobody", () => {
      expect(soleWinner([entry("a", 1), entry("b", 1)])).toBeNull();
    });
  });

  describe("without standings", () => {
    it("names nobody", () => {
      expect(soleWinner([])).toBeNull();
    });
  });
});
