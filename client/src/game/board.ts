import type { BoardEntry } from "@taxiworld/shared";
import { formatMoney } from "./format.ts";

export interface BoardRow {
  position: number;
  name: string;
  money: string;
  me: boolean;
  crown: boolean;
  bot: boolean;
}

export interface BoardNames {
  name(net: number): string;
  get(net: number): { bot: boolean } | undefined;
}

export function boardRows(
  board: readonly BoardEntry[],
  names: BoardNames,
  selfNet: number,
  crownNet: number | undefined,
): BoardRow[] {
  return board.map((entry, index) => ({
    position: index + 1,
    name: entry.net === selfNet ? "You" : names.name(entry.net),
    money: formatMoney(entry.money),
    me: entry.net === selfNet,
    crown: entry.net === crownNet,
    bot: names.get(entry.net)?.bot ?? false,
  }));
}
