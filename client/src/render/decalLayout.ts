import type { Road, Vec2 } from "@taxiworld/shared";

export const DECAL_ATLAS_SIZE = 512;
export const DECAL_GRID = 8;

export type DecalKind =
  | "solid"
  | "arrow"
  | "arrowTurn"
  | "manhole"
  | "gully"
  | "tactile"
  | "zigzag"
  | "hatch"
  | "lookRight";

export interface DecalSpec {
  col: number;
  row: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
}

export const DECALS: Record<DecalKind, DecalSpec> = {
  solid: { col: 0, row: 0, cols: 1, rows: 1, width: 1, height: 1 },
  arrow: { col: 1, row: 0, cols: 1, rows: 1, width: 1, height: 3 },
  arrowTurn: { col: 2, row: 0, cols: 1, rows: 1, width: 1.6, height: 3 },
  manhole: { col: 3, row: 0, cols: 1, rows: 1, width: 0.8, height: 0.8 },
  gully: { col: 4, row: 0, cols: 1, rows: 1, width: 0.4, height: 0.6 },
  tactile: { col: 5, row: 0, cols: 1, rows: 1, width: 1.2, height: 0.5 },
  zigzag: { col: 6, row: 0, cols: 1, rows: 1, width: 0.5, height: 4 },
  hatch: { col: 7, row: 0, cols: 1, rows: 1, width: 2, height: 2 },
  lookRight: { col: 0, row: 1, cols: 4, rows: 1, width: 3.6, height: 0.9 },
};

export interface UvRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export function uvRect(kind: DecalKind, inset = 0): UvRect {
  const { col, row, cols, rows } = DECALS[kind];
  const texel = inset / DECAL_ATLAS_SIZE;
  return {
    u0: col / DECAL_GRID + texel,
    v0: row / DECAL_GRID + texel,
    u1: (col + cols) / DECAL_GRID - texel,
    v1: (row + rows) / DECAL_GRID - texel,
  };
}

export type DecalTint = "white" | "yellow" | "none";

export type DecalRoad = Pick<Road, "kind" | "width" | "bridge">;

export interface DecalPlacement {
  kind: DecalKind;
  centre: Vec2;
  up: Vec2;
  tint: DecalTint;
  mirror?: true;
  road: DecalRoad;
}

type Quad<T> = [T, T, T, T];

export interface DecalQuad {
  corners: Quad<Vec2>;
  uvs: Quad<Vec2>;
}

const TEXEL_INSET = 0.5;

export function decalQuad({ kind, centre, up, mirror }: DecalPlacement): DecalQuad {
  const { width, height } = DECALS[kind];
  const right: Vec2 = [up[1], -up[0]];
  const corner = (across: number, along: number): Vec2 => [
    centre[0] + right[0] * across * width + up[0] * along * height,
    centre[1] + right[1] * across * width + up[1] * along * height,
  ];
  const { u0, v0, u1, v1 } = uvRect(kind, TEXEL_INSET);
  const [uLeft, uRight] = mirror ? [u1, u0] : [u0, u1];
  return {
    corners: [corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)],
    uvs: [
      [uLeft, v1],
      [uRight, v1],
      [uRight, v0],
      [uLeft, v0],
    ],
  };
}
