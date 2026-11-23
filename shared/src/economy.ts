import type { LicenceGrade } from "./constants.ts";

export const WALLET = {
  currency: "Cab Coins",
  coin: 1,
  trailBonus: 5,
  gradePayout: { S: 40, A: 30, B: 20, C: 12, D: 8, E: 4 },
  placementPayout: [
    { maxRank: 1, coins: 20 },
    { maxRank: 3, coins: 10 },
    { maxRank: 10, coins: 5 },
  ],
  minRankedForPlacement: 5,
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
