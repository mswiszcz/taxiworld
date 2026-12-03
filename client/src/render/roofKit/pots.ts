import { MathUtils } from "three";
import type { Vec2 } from "@taxiworld/shared";

const POT_SPACING = 0.45;
const MAX_POTS = 4;
const POT_SINK = 0.03;

export interface ChimneyTop {
  at: Vec2;
  angle: number;
  size: [number, number];
  top: number;
}

export interface PotInstance {
  position: [number, number, number];
  yaw: number;
}

export function chimneyPots(tops: readonly ChimneyTop[]): PotInstance[] {
  return tops.flatMap(({ at, angle, size, top }) => {
    const count = MathUtils.clamp(Math.floor(size[0] / POT_SPACING), 1, MAX_POTS);
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    return Array.from({ length: count }, (_, i): PotInstance => {
      const offset = (i - (count - 1) / 2) * POT_SPACING;
      return {
        position: [at[0] + dx * offset, top - POT_SINK, -(at[1] + dy * offset)],
        yaw: angle,
      };
    });
  });
}
