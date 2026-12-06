import { Color, MathUtils } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { FLAT_UV, PLAIN, type Quad } from "../buildings/quads.ts";

const POT_SPACING = 0.45;
const MAX_POTS = 4;
const POT_SINK = 0.03;
const POT_HEIGHT = 0.5;
const POT_FOOT = 0.17;
const POT_LIP = 0.14;
const TERRACOTTA = new Color("#B8643A");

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

export function potQuads({ position: [x, h, z], yaw }: PotInstance): Quad[] {
  const [dx, dy] = [Math.cos(yaw), Math.sin(yaw)];
  const ring = (half: number, height: number): [number, number, number][] =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => [x + (dx * u! - dy * v!) * half, height, z - (dy * u! + dx * v!) * half]);
  const foot = ring(POT_FOOT, h);
  const lip = ring(POT_LIP, h + POT_HEIGHT);
  return foot.map((_, i) => {
    const j = (i + 1) % foot.length;
    return {
      corners: [foot[i]!, foot[j]!, lip[j]!, lip[i]!],
      uv: FLAT_UV,
      color: TERRACOTTA,
      facade: PLAIN,
    };
  });
}
