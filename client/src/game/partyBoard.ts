import type { PartyMemberView } from "@taxiworld/shared";
import type { BoardRow } from "./board.ts";
import { formatMoney } from "./format.ts";

export function partyRank(rows: readonly BoardRow[]): { rank: number; ranked: number } {
  return { rank: rows.findIndex((row) => row.me) + 1, ranked: rows.length };
}

export function partyBoard(members: readonly PartyMemberView[], selfId: string): BoardRow[] {
  return members
    .filter((member) => member.inRound)
    .toSorted((a, b) => (b.roundMoney ?? 0) - (a.roundMoney ?? 0) || a.name.localeCompare(b.name))
    .map((member, index) => ({
      position: index + 1,
      name: member.id === selfId ? "You" : member.name,
      money: formatMoney(member.roundMoney ?? 0),
      me: member.id === selfId,
      crown: false,
      bot: false,
    }));
}
