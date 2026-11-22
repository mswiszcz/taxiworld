import { describe, expect, it } from "vitest";
import { boardRows } from "./board.ts";

const names = {
  name: (net: number) => ["", "Me", "Ada", "Bot Bob"][net] ?? `Cab ${net}`,
  get: (net: number) => (net === 3 ? { bot: true } : net < 3 ? { bot: false } : undefined),
};

const board = [
  { net: 2, money: 120.5 },
  { net: 1, money: 80 },
  { net: 3, money: 12 },
];

describe("boardRows", () => {
  const rows = boardRows(board, names, 1, 2);

  it("numbers rows from one", () => {
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3]);
  });

  it("formats money", () => {
    expect(rows[0]!.money).toBe("£120.50");
  });

  it("marks your own row", () => {
    expect(rows[1]).toMatchObject({ name: "You", me: true });
  });

  it("marks the crown holder", () => {
    expect(rows.filter((row) => row.crown).map((row) => row.name)).toEqual(["Ada"]);
  });

  it("flags bots", () => {
    expect(rows[2]!.bot).toBe(true);
  });

  describe("without a crown", () => {
    it("marks nobody", () => {
      expect(boardRows(board, names, 1, undefined).some((row) => row.crown)).toBe(false);
    });
  });
});
