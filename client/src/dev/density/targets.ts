export const TARGETS = { people: 8, trees: 2, vehicles: 1, accents: 1 } as const;
export const SHARE_GOAL = 0.7;

export type Counts = Record<keyof typeof TARGETS, number>;
export type Met = Record<keyof Counts | "all", boolean>;

const KEYS = Object.keys(TARGETS) as (keyof Counts)[];

export function meetsTargets(counts: Counts): Met {
  const met = Object.fromEntries(KEYS.map((key) => [key, counts[key] >= TARGETS[key]]));
  return { ...met, all: KEYS.every((key) => met[key]) } as Met;
}

export function shares(frames: readonly Counts[]): Record<keyof Met, number> {
  const total: Record<keyof Met, number> = {
    people: 0,
    trees: 0,
    vehicles: 0,
    accents: 0,
    all: 0,
  };
  for (const frame of frames) {
    const met = meetsTargets(frame);
    for (const key of Object.keys(total) as (keyof Met)[]) if (met[key]) total[key]++;
  }
  for (const key of Object.keys(total) as (keyof Met)[]) {
    total[key] = frames.length === 0 ? 0 : total[key] / frames.length;
  }
  return total;
}
