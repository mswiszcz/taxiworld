import { AD_FACE_ANGLE, AD_HEADING_ANGLE, AD_VIEW_DISTANCE, type AdSlot } from "@taxiworld/shared";

export interface Viewer {
  x: number;
  y: number;
  heading: number;
}

export type SightCheck = (ax: number, ay: number, bx: number, by: number) => boolean;

export function adVisible(slot: AdSlot, viewer: Viewer, sightBlocked: SightCheck): boolean {
  const [px, py] = slot.position;
  const ahead = (viewer.x - px) * Math.cos(slot.heading) + (viewer.y - py) * Math.sin(slot.heading);
  const side = slot.kind !== "wall" && ahead < 0 ? -1 : 1;
  const nx = Math.cos(slot.heading) * side;
  const ny = Math.sin(slot.heading) * side;
  const reach = slot.kind === "post" ? 0 : 0.5;
  const fx = px + reach * nx;
  const fy = py + reach * ny;
  const dx = viewer.x - fx;
  const dy = viewer.y - fy;
  const distance = Math.hypot(dx, dy);
  if (distance === 0 || distance > AD_VIEW_DISTANCE[slot.kind]) return false;
  const ux = dx / distance;
  const uy = dy / distance;
  if (angleBetween(nx, ny, ux, uy) >= AD_FACE_ANGLE) return false;
  const headingAngle = angleBetween(Math.cos(viewer.heading), Math.sin(viewer.heading), -ux, -uy);
  if (headingAngle >= AD_HEADING_ANGLE) return false;
  return !sightBlocked(viewer.x, viewer.y, fx, fy);
}

function angleBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.acos(Math.min(1, Math.max(-1, ax * bx + ay * by)));
}
