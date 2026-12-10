import {
  CAR_IDS,
  CARS,
  EMPTY_PROGRESS,
  ownsCar,
  unlockStatus,
  type CarId,
  type OwnerProgress,
} from "@taxiworld/shared";
import { shiftPayoutLines } from "./wallet.ts";

export interface NextCab {
  car: CarId;
  name: string;
  price: number;
  short: number;
}

export function nextCab(
  balance: number,
  owned: ReadonlySet<string>,
  progress: OwnerProgress = EMPTY_PROGRESS,
): NextCab | null {
  const wanted = CAR_IDS.filter(
    (car) => !ownsCar(owned, car) && unlockStatus(car, progress, owned).unlocked,
  ).sort((a, b) => CARS[a].price - CARS[b].price);
  const car = wanted[0];
  if (car === undefined) return null;
  const { name, price } = CARS[car];
  return { car, name, price, short: Math.max(0, price - balance) };
}

export function nextCabLine(next: NextCab): string {
  return next.short > 0
    ? `${next.short} Cab Coins to the ${next.name}`
    : `You can afford the ${next.name}!`;
}

export function doubleCoinsGoalLabel(
  amount: number,
  balance: number,
  owned: ReadonlySet<string>,
  progress: OwnerProgress = EMPTY_PROGRESS,
): string {
  const next = nextCab(balance, owned, progress);
  if (next && next.short > 0 && next.short <= amount) {
    return `Double coins (+${amount}) · Unlocks ${next.name}!`;
  }
  return `Double coins (+${amount})`;
}

export function podiumBoostGoalLabel(
  amount: number,
  balance: number,
  owned: ReadonlySet<string>,
  progress: OwnerProgress = EMPTY_PROGRESS,
): string {
  const next = nextCab(balance, owned, progress);
  if (next && next.short > 0 && next.short <= amount) {
    return `Double coins (+${amount}) + Charged Start · Unlocks ${next.name}!`;
  }
  return `Double coins (+${amount}) + 2× Next Round & Rare Power`;
}

export function resultsBalance(
  start: number,
  shift: {
    walletEarned: number;
    payout: number;
    firstShiftBonus?: number;
    coinBoostBonus?: number;
  },
  stampCoins: number,
): number {
  return (
    start +
    shiftPayoutLines(shift.walletEarned, shift.payout, {
      firstShiftBonus: shift.firstShiftBonus,
      coinBoostBonus: shift.coinBoostBonus,
    }).total +
    stampCoins
  );
}
