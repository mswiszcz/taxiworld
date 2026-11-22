import type { QualityProfile } from "../quality.ts";

export const SPECIES = [
  "dog",
  "cat",
  "fox",
  "squirrel",
  "pigeon",
  "duck",
  "swan",
  "horse",
  "ball",
] as const;
export type Species = (typeof SPECIES)[number];

export interface FaunaBudget {
  radius: number;
  density: number;
  leashRate: number;
  caps: Record<Species, number>;
}

const DESKTOP_CAPS: Record<Species, number> = {
  dog: 36,
  cat: 16,
  fox: 6,
  squirrel: 16,
  pigeon: 150,
  duck: 40,
  swan: 12,
  horse: 12,
  ball: 6,
};

function scaled(factor: number): Record<Species, number> {
  return Object.fromEntries(
    SPECIES.map((species) => [species, Math.max(1, Math.round(DESKTOP_CAPS[species] * factor))]),
  ) as Record<Species, number>;
}

const BUDGETS: Record<QualityProfile["name"], FaunaBudget> = {
  desktop: { radius: 120, density: 1, leashRate: 0.14, caps: DESKTOP_CAPS },
  phone: { radius: 90, density: 0.6, leashRate: 0.1, caps: scaled(0.5) },
  low: { radius: 60, density: 0.35, leashRate: 0.07, caps: scaled(0.25) },
};

export function faunaBudget(profile: QualityProfile["name"]): FaunaBudget {
  return BUDGETS[profile];
}

export function nearest<T>(
  items: Iterable<T>,
  at: (item: T) => readonly [number, number],
  x: number,
  y: number,
  radius: number,
  limit: number,
): T[] {
  const found: { item: T; distance: number }[] = [];
  for (const item of items) {
    const [ix, iy] = at(item);
    const distance = Math.hypot(ix - x, iy - y);
    if (distance <= radius) found.push({ item, distance });
  }
  found.sort((a, b) => a.distance - b.distance);
  return found.slice(0, limit).map((entry) => entry.item);
}
