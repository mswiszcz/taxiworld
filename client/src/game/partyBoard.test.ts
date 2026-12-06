import { describe, expect, it } from "vitest";
import { defaultPersona, encodePersona, type PartyMemberView } from "@taxiworld/shared";
import { formatMoney } from "./format.ts";
import { partyBoard, partyRank } from "./partyBoard.ts";

function member(id: string, roundMoney: number | null, inRound = true): PartyMemberView {
  return {
    id,
    name: id,
    car: "cabbie",
    persona: encodePersona(defaultPersona("male")),
    connected: true,
    isHost: false,
    inRound,
    driving: true,
    roundMoney,
    rounds: [],
    total: 0,
  };
}

describe("partyBoard", () => {
  it("ranks round money, richest first", () => {
    const rows = partyBoard([member("ann", 5), member("me", 12), member("bob", 5)], "me");
    expect(rows.map((row) => [row.position, row.name, row.me])).toEqual([
      [1, "You", true],
      [2, "ann", false],
      [3, "bob", false],
    ]);
    expect(rows[0]!.money).toBe(formatMoney(12));
  });

  it("leaves out members sitting out", () => {
    expect(partyBoard([member("ann", null, false), member("me", null)], "me")).toEqual([
      { position: 1, name: "You", money: formatMoney(0), me: true, crown: false, bot: false },
    ]);
  });

  it("is empty with no members", () => {
    expect(partyBoard([], "me")).toEqual([]);
  });
});

describe("partyRank", () => {
  it("ranks me among the humans only", () => {
    const rows = partyBoard([member("ann", 5), member("me", 3), member("bob", 9)], "me");
    expect(partyRank(rows)).toEqual({ rank: 3, ranked: 3 });
  });

  it("is unranked when I sit out", () => {
    expect(partyRank(partyBoard([member("ann", 5)], "me"))).toEqual({ rank: 0, ranked: 1 });
  });
});
