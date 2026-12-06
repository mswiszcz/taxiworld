import type { StampKind } from "@taxiworld/shared";

export interface PassportCount {
  stamped: number;
  gold: number;
}

export function stampLine(
  kind: StampKind,
  landmark: string,
  coins: number,
  before: PassportCount,
  after: PassportCount,
  total: number,
): string {
  const earned = `+${coins} coins`;
  if (after.gold === total && after.gold > before.gold) {
    return `ALL GOLD · ${earned} · ${total}/${total}`;
  }
  if (after.stamped === total && after.stamped > before.stamped) {
    return `PASSPORT COMPLETE · ${earned} · ${total}/${total}`;
  }
  const label = kind === "gold" ? "GOLD STAMP" : "NEW STAMP";
  return `${label} · ${landmark} · ${earned} · ${after.stamped}/${total}`;
}

export interface ShiftPassport {
  stamped: number;
  total: number;
  fresh: number;
  gold: number;
  coins: number;
}

export function resultsPassportLine(shift: ShiftPassport): string | undefined {
  if (shift.fresh === 0 && shift.gold === 0) return undefined;
  const parts = [`Passport ${shift.stamped}/${shift.total}`];
  if (shift.fresh > 0) parts.push(`+${shift.fresh} new`);
  if (shift.gold > 0) parts.push(`${shift.gold} gold`);
  if (shift.coins > 0) parts.push(`+${shift.coins} coins`);
  return parts.join(" · ");
}
