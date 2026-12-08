import type { LicenceGrade } from "./constants.ts";

export const WALLET = {
  currency: "Cab Coins",
  coin: 1,
  trailBonus: 5,
  gradePayout: { S: 60, A: 45, B: 30, C: 18, D: 12, E: 6 },
  placementPayout: [
    { maxRank: 1, coins: 30 },
    { maxRank: 3, coins: 15 },
    { maxRank: 10, coins: 8 },
  ],
  minRankedForPlacement: 5,
  firstShiftBonus: 100,
  coinBoostShifts: 2,
} as const satisfies { gradePayout: Record<LicenceGrade, number>; [key: string]: unknown };

export function shiftPayout(
  grade: LicenceGrade,
  rank: number,
  ranked: number,
  fares: number,
): number {
  if (fares < 1) return 0;
  const gradeCoins = WALLET.gradePayout[grade];
  if (ranked < WALLET.minRankedForPlacement || rank < 1) return gradeCoins;
  const placement = WALLET.placementPayout.find((tier) => rank <= tier.maxRank);
  return gradeCoins + (placement?.coins ?? 0);
}
