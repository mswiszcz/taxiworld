import type { Vec2 } from "@taxiworld/shared";

type DoorSide = -1 | 1;
export type RiderTransfer = "board" | "alight";

export interface CabHeading {
  x: number;
  y: number;
  heading: number;
}

const REAR_DOOR = 0.68;
const DOOR_SIDE = 1.04;
const SILL_HEIGHT = 0.42;

export function riderSide(cab: CabHeading, kerb: Readonly<Vec2>): DoorSide {
  const side =
    (kerb[1] - cab.y) * Math.cos(cab.heading) - (kerb[0] - cab.x) * Math.sin(cab.heading);
  return side < 0 ? -1 : 1;
}

export function riderDoor(cab: CabHeading, side: DoorSide, across = DOOR_SIDE): Vec2 {
  const sin = Math.sin(cab.heading);
  const cos = Math.cos(cab.heading);
  return [
    cab.x - cos * REAR_DOOR - sin * across * side,
    cab.y - sin * REAR_DOOR + cos * across * side,
  ];
}

export function riderArc(
  from: Readonly<Vec2>,
  to: Readonly<Vec2>,
  t: number,
  height: number,
  transfer?: RiderTransfer,
) {
  const time = Math.max(0, Math.min(1, t));
  const along = transfer ? time * time * (3 - 2 * time) : time;
  const travel = Math.sin(time * Math.PI) * height;
  const sill = transfer === "board" ? along : transfer === "alight" ? 1 - along : 0;
  return {
    x: from[0] + (to[0] - from[0]) * along,
    y: from[1] + (to[1] - from[1]) * along,
    lift: travel + sill * SILL_HEIGHT,
  };
}
