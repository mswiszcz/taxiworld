import { GROUND_FLOOR_METRES, storeyMetres } from "../facadeAtlas.ts";
import type { FacadeStyle } from "../facades.ts";

export interface StoreyGrid {
  origin: number;
  ground: 0 | typeof GROUND_FLOOR_METRES;
  storey: number;
  rows: number;
}

export function storeyGrid(
  style: FacadeStyle,
  origin: number,
  span: number,
  attic: number,
  snap: (storeys: number) => number,
): StoreyGrid {
  const ground = style.shops ? GROUND_FLOOR_METRES : 0;
  const storey = storeyMetres(style.windows);
  const rows = Math.max(style.shops ? 0 : 1, snap((span - ground - attic) / storey));
  return { origin, ground, storey, rows };
}

export function gridTop({ ground, storey, rows }: StoreyGrid): number {
  return ground + rows * storey;
}

export function bodyHeight(
  span: number,
  style: FacadeStyle,
  attic: number,
  snap: (storeys: number) => number,
): number {
  return gridTop(storeyGrid(style, 0, span, attic, snap)) + attic;
}

export function lineAbove({ origin, ground, storey }: StoreyGrid, h: number): number {
  const v = h - origin;
  return v <= ground ? ground : ground + Math.ceil((v - ground) / storey - 1e-6) * storey;
}

export function gridUv({ origin }: StoreyGrid, h: number): number {
  return h - origin;
}
