import type { LicenceGrade, RoundEndReason } from "@taxiworld/shared";
import { licenceGrade } from "./rank.ts";
import type { RoundResult, RoundStanding } from "./simulation.ts";

function byStanding(a: RoundStanding, b: RoundStanding): number {
  return b.money - a.money || b.fares - a.fares || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export class PartyRound {
  started = false;
  private readonly rows = new Map<string, RoundStanding>();
  private result: RoundResult | null = null;
  private taken = false;

  constructor(
    readonly go: number,
    readonly end: number,
    readonly listed: readonly string[],
  ) {
    for (const id of listed) this.rows.set(id, { id, money: 0, fares: 0, grade: licenceGrade(0) });
  }

  get over(): boolean {
    return this.result !== null;
  }

  isListed(id: string): boolean {
    return this.rows.has(id);
  }

  record(id: string, money: number, fares: number, grade: LicenceGrade): void {
    if (this.rows.has(id) && !this.over) this.rows.set(id, { id, money, fares, grade });
  }

  finish(reason: RoundEndReason): void {
    if (this.over) return;
    this.result = { reason, standings: [...this.rows.values()].sort(byStanding) };
  }

  take(): RoundResult | null {
    if (!this.result || this.taken) return null;
    this.taken = true;
    return this.result;
  }
}
