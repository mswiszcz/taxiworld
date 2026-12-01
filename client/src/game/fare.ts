import type { FareRating } from "@taxiworld/shared";

export const SPEEDY_FRACTION = 0.5;
export const NORMAL_FRACTION = 0.2;

export function ratingWindow(timeLeft: number, timeLimit: number): FareRating {
  if (timeLimit <= 0) return "slow";
  const fraction = timeLeft / timeLimit;
  if (fraction > SPEEDY_FRACTION) return "speedy";
  if (fraction > NORMAL_FRACTION) return "normal";
  return "slow";
}
