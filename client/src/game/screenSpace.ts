export const TAG_FULL_DISTANCE = 35;
export const TAG_HIDDEN_DISTANCE = 110;

export function tagOpacity(distance: number): number {
  if (distance <= TAG_FULL_DISTANCE) return 1;
  if (distance >= TAG_HIDDEN_DISTANCE) return 0;
  return 1 - (distance - TAG_FULL_DISTANCE) / (TAG_HIDDEN_DISTANCE - TAG_FULL_DISTANCE);
}

export function tagScale(distance: number): number {
  return Math.min(1, Math.max(0.55, 30 / Math.max(distance, 1)));
}
