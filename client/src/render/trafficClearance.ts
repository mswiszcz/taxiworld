import type { Footprint } from "./contactShadows.ts";

export interface Placed {
  x: number;
  y: number;
  heading: number;
}

export interface Shove {
  x: number;
  y: number;
}

export const CLEARANCE_FADE = 1.5;
export const SHOVE_LIFT = 0.5;

export function clearance(
  car: Placed,
  carSize: Footprint,
  cab: Placed,
  cabSize: Footprint,
  lift: number,
  out: Shove,
): void {
  out.x = 0;
  out.y = 0;
  const dx = car.x - cab.x;
  const dy = car.y - cab.y;
  const distance = Math.hypot(dx, dy);
  if (distance > halfDiagonal(carSize) + halfDiagonal(cabSize) + CLEARANCE_FADE) return;
  const nx = distance > 1e-6 ? dx / distance : Math.cos(cab.heading);
  const ny = distance > 1e-6 ? dy / distance : Math.sin(cab.heading);
  let depth = Infinity;
  for (let axis = 0; axis < 4; axis++) {
    const heading = axis < 2 ? cab.heading : car.heading;
    const ax = axis % 2 === 0 ? Math.cos(heading) : -Math.sin(heading);
    const ay = axis % 2 === 0 ? Math.sin(heading) : Math.cos(heading);
    const overlap =
      halfSpan(cabSize, cab.heading, ax, ay) +
      halfSpan(carSize, car.heading, ax, ay) -
      Math.abs(dx * ax + dy * ay);
    const along = Math.abs(nx * ax + ny * ay);
    const needed = along > 1e-6 ? overlap / along : overlap > 0 ? Infinity : -Infinity;
    depth = Math.min(depth, needed);
  }
  const push = eased(depth) * liftFade(lift);
  if (push <= 0) return;
  out.x = nx * push;
  out.y = ny * push;
}

function halfDiagonal(size: Footprint): number {
  return Math.hypot(size.length, size.width) / 2;
}

function halfSpan(size: Footprint, heading: number, ax: number, ay: number): number {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return (
    (size.length / 2) * Math.abs(cos * ax + sin * ay) +
    (size.width / 2) * Math.abs(-sin * ax + cos * ay)
  );
}

function eased(depth: number): number {
  if (depth <= -CLEARANCE_FADE) return 0;
  if (depth >= CLEARANCE_FADE) return depth;
  return (depth + CLEARANCE_FADE) ** 2 / (4 * CLEARANCE_FADE);
}

function liftFade(lift: number): number {
  return Math.min(1, Math.max(0, 1 - lift / SHOVE_LIFT));
}
