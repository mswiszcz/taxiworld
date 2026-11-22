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

export interface EdgePointer {
  onScreen: boolean;
  x: number;
  y: number;
  angle: number;
}

export function edgePointer(
  ndcX: number,
  ndcY: number,
  behind: boolean,
  margin = 0.88,
): EdgePointer {
  const onScreen = !behind && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1;
  let dx = behind ? -ndcX : ndcX;
  let dy = behind ? -ndcY : ndcY;
  if (behind && Math.hypot(dx, dy) < 1e-3) dy = -1;
  const extent = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
  const scale = onScreen ? 1 : margin / extent;
  dx *= scale;
  dy *= scale;
  return {
    onScreen,
    x: (dx + 1) / 2,
    y: (1 - dy) / 2,
    angle: Math.atan2(-dy, dx),
  };
}
