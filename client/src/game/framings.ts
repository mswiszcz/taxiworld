export interface ChaseFraming {
  distance: number;
  lag: number;
  height: number;
  airHeight: number;
  lookAhead: number;
  lookHeight: number;
}

export const CHASE_FRAMINGS = {
  close: { distance: 7.6, lag: 1.1, height: 2.65, airHeight: 1.9, lookAhead: 12, lookHeight: 1.35 },
  far: { distance: 14, lag: 1.5, height: 5, airHeight: 3.6, lookAhead: 14, lookHeight: 1 },
  further: { distance: 22, lag: 2, height: 10.5, airHeight: 8, lookAhead: 18, lookHeight: 0 },
} as const satisfies Record<string, ChaseFraming>;
