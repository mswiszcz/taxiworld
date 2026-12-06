import { wrapAngle } from "@taxiworld/shared";

export function approachAngle(current: number, target: number, rate: number, dt: number): number {
  return wrapAngle(current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt)));
}
