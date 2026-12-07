import { CAR_IDS, CARS, ownsCar, type CarId } from "@taxiworld/shared";
import { shiftPayoutLines } from "./wallet.ts";

export interface NextCab {
  car: CarId;
  name: string;
  price: number;
  short: number;
}

export function nextCab(balance: number, owned: ReadonlySet<string>): NextCab | null {
  const wanted = CAR_IDS.filter((car) => !ownsCar(owned, car)).sort(
    (a, b) => CARS[a].price - CARS[b].price,
  );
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

export function resultsBalance(
  start: number,
  shift: { walletEarned: number; payout: number },
  stampCoins: number,
): number {
  return start + shiftPayoutLines(shift.walletEarned, shift.payout).total + stampCoins;
}
