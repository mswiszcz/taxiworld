import {
  CAB_TIERS,
  LICENCE_GRADES,
  LIVE_BOARD_SIZE,
  type BoardEntry,
  type CabTier,
  type LicenceGrade,
} from "@taxiworld/shared";
import type { Cab } from "./cab.ts";

export function cabTier(streak: number): CabTier {
  return CAB_TIERS.findLast((entry) => streak >= entry.minStreak)!.tier;
}

export function streakBonus(streak: number): number {
  return CAB_TIERS.findLast((entry) => streak >= entry.minStreak)!.bonus;
}

export function dropOneTier(streak: number): number {
  const index = CAB_TIERS.findLastIndex((entry) => streak >= entry.minStreak);
  return CAB_TIERS[Math.max(0, index - 1)]!.minStreak;
}

export function licenceGrade(money: number): LicenceGrade {
  return LICENCE_GRADES.find((entry) => money >= entry.minMoney)!.grade;
}

export class Standings {
  private order: Cab[] = [];
  private positions = new Map<number, number>();
  crown: Cab | null = null;

  update(cabs: Iterable<Cab>): void {
    this.order = [...cabs]
      .filter((cab) => cab.onShift)
      .sort((a, b) => b.money - a.money || a.net - b.net);
    this.positions = new Map(this.order.map((cab, index) => [cab.net, index + 1]));
    const leader = this.order[0];
    const holder = this.crown && this.positions.has(this.crown.net) ? this.crown : null;
    const holderKeeps = holder && leader && holder.money >= leader.money;
    if (!holderKeeps) this.crown = leader && leader.money > 0 ? leader : null;
  }

  get ranked(): number {
    return this.order.length;
  }

  positionOf(cab: Cab): number {
    return this.positions.get(cab.net) ?? this.order.length + 1;
  }

  positionByMoneyNow(cab: Cab): number {
    if (!this.positions.has(cab.net)) return this.order.length + 1;
    const ahead = this.order.filter(
      (other) => other.money > cab.money || (other.money === cab.money && other.net < cab.net),
    );
    return ahead.length + 1;
  }

  poorness(cab: Cab): number {
    if (this.order.length <= 1) return 0.5;
    return Math.min(1, (this.positionOf(cab) - 1) / (this.order.length - 1));
  }

  board(): BoardEntry[] {
    return this.order.slice(0, LIVE_BOARD_SIZE).map((cab) => ({ net: cab.net, money: cab.money }));
  }
}
