export const MAX_REACH = 10;
export const FAST_REACH = 5;
const EARNED_AIR_SECONDS = 0.35;
const FAST_FROM = 0.8;
const FAST_FULL = 1;

export interface TrailInput {
  ratio: number;
  boost: boolean;
  airTime: number;
}

export function trailReach({ ratio, boost, airTime }: TrailInput): number {
  if (boost || airTime > EARNED_AIR_SECONDS) return MAX_REACH;
  const fast = Math.min(1, Math.max(0, (ratio - FAST_FROM) / (FAST_FULL - FAST_FROM)));
  return fast * FAST_REACH;
}
