export interface ContactShade {
  reach: number;
  depth: number;
}

export const WALL_OCCLUSION: ContactShade = { reach: 0.85, depth: 0.18 };
export const GROUND_OCCLUSION: ContactShade = { reach: 1.6, depth: 0.38 };

export function contactOcclusion(distance: number, shade: ContactShade): number {
  const t = Math.min(1, Math.max(0, distance / shade.reach));
  return 1 - shade.depth * (1 - t * t * (3 - 2 * t));
}
