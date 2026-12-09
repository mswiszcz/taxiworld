import { storeyMetres } from "../facadeAtlas.ts";
import type { FacadeStyle } from "../facades.ts";

export interface StoreyGrid {
  origin: number;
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
  const storey = storeyMetres(style.windows);
  const rows = Math.max(1, snap((span - attic) / storey));
  return { origin, storey, rows };
}

export function gridTop({ storey, rows }: StoreyGrid): number {
  return rows * storey;
}

export function bodyHeight(
  span: number,
  style: FacadeStyle,
  attic: number,
  snap: (storeys: number) => number,
): number {
  return gridTop(storeyGrid(style, 0, span, attic, snap)) + attic;
}

export function lineAbove({ origin, storey }: StoreyGrid, h: number): number {
  const v = h - origin;
  return v <= 0 ? 0 : Math.ceil(v / storey - 1e-6) * storey;
}

export function gridUv({ origin }: StoreyGrid, h: number): number {
  return h - origin;
}
