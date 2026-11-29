import type { PartyMemberView, PartyResultEntry } from "@taxiworld/shared";

export function byRoundMoney(a: PartyMemberView, b: PartyMemberView): number {
  const am = a.roundMoney;
  const bm = b.roundMoney;
  if (am !== bm) {
    if (am === null) return 1;
    if (bm === null) return -1;
    return bm - am;
  }
  return a.name.localeCompare(b.name);
}

export function waitingRows(members: PartyMemberView[]): PartyMemberView[] {
  return members.filter((member) => member.inRound).sort(byRoundMoney);
}

export function placesByMoney(standings: { money: number }[]): number[] {
  return standings.map(
    (standing) => 1 + standings.filter((other) => other.money > standing.money).length,
  );
}

export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function podium(results: PartyResultEntry[]): PartyResultEntry[] {
  return results.filter((entry) => entry.place <= 3);
}

export function soleWinner(results: PartyResultEntry[]): string | null {
  const first = results.filter((entry) => entry.place === 1);
  return first.length === 1 ? first[0]!.id : null;
}

export function rest(results: PartyResultEntry[]): PartyResultEntry[] {
  return results.filter((entry) => entry.place > 3);
}

export function once(fn: () => void): () => void {
  let called = false;
  return () => {
    if (called) return;
    called = true;
    fn();
  };
}
