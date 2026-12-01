import { AD_FACE_ANGLE, AD_HEADING_ANGLE, AD_VIEW_DISTANCE, type AdSlot } from "@taxiworld/shared";

export interface Viewer {
  x: number;
  y: number;
  heading: number;
}

export type SightCheck = (ax: number, ay: number, bx: number, by: number) => boolean;

export function adVisible(slot: AdSlot, viewer: Viewer, sightBlocked: SightCheck): boolean {
  const nx = Math.cos(slot.heading);
  const ny = Math.sin(slot.heading);
  const isPost = slot.kind === "post";
  const reach = isPost ? 0 : 0.5;
  const fx = slot.position[0] + reach * nx;
  const fy = slot.position[1] + reach * ny;
  const dx = viewer.x - fx;
  const dy = viewer.y - fy;
  const distance = Math.hypot(dx, dy);
  if (distance === 0 || distance > AD_VIEW_DISTANCE[slot.kind]) return false;
  const ux = dx / distance;
  const uy = dy / distance;
  const facing = angleBetween(nx, ny, ux, uy);
  const faceAngle = isPost ? Math.min(facing, Math.PI - facing) : facing;
  if (faceAngle >= AD_FACE_ANGLE) return false;
  const headingAngle = angleBetween(Math.cos(viewer.heading), Math.sin(viewer.heading), -ux, -uy);
  if (headingAngle >= AD_HEADING_ANGLE) return false;
  return !sightBlocked(viewer.x, viewer.y, fx, fy);
}

function angleBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.acos(Math.min(1, Math.max(-1, ax * bx + ay * by)));
}
