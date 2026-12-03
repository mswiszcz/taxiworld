import type { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES } from "../facadeAtlas.ts";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE } from "../facades.ts";
import type { Quad } from "../buildings/quads.ts";

const MIN_WIDTH = 1.5;
const MIN_HEIGHT = 2.2;

export interface BoxFace {
  a: Vec2;
  b: Vec2;
  base: number;
  top: number;
  color: Color;
}

export function louvreFace({ a, b, base, top, color }: BoxFace): Quad | undefined {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const height = top - base;
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return undefined;
  const [from, to] =
    width < BAY_METRES ? [0, BAY_METRES] : [-(width - BAY_METRES) / 2, (width + BAY_METRES) / 2];
  return {
    corners: [
      [a[0], base, -a[1]],
      [b[0], base, -b[1]],
      [b[0], top, -b[1]],
      [a[0], top, -a[1]],
    ],
    uv: [
      [from, 0],
      [to, 0],
      [to, height],
      [from, height],
    ],
    color,
    facade: [ATLAS_ROWS.louvre, NO_ATLAS],
    surface: WALL_SURFACE.stucco,
  };
}
