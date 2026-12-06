import type { Image } from "./imageDiff.ts";

export interface AtlasCell {
  x: number;
  y: number;
  side: number;
}

export type AtlasLayout = Record<string, AtlasCell>;

export const ATLAS_FILL = [46, 46, 46] as const;

const UV_SLACK_PX = 0.5;
const UNBAKED_VERTEX_SHARE = 0.1;

function isFill(image: Image, x: number, y: number): boolean {
  const at = (y * image.width + x) * 4;
  return ATLAS_FILL.every((channel, i) => image.data[at + i] === channel);
}

function cellIsBlank(image: Image, { x, y, side }: AtlasCell): boolean {
  for (let row = y; row < y + side; row++) {
    for (let column = x; column < x + side; column++) {
      if (!isFill(image, column, row)) return false;
    }
  }
  return true;
}

function checkModel(image: Image, name: string, cell: AtlasCell, uvs: ArrayLike<number>): string[] {
  const problems: string[] = [];
  const texels: [number, number][] = [];
  let strayed = false;
  for (let i = 0; i < uvs.length; i += 2) {
    const column = uvs[i]! * image.width;
    const row = uvs[i + 1]! * image.height;
    strayed ||=
      column < cell.x - UV_SLACK_PX ||
      column > cell.x + cell.side + UV_SLACK_PX ||
      row < cell.y - UV_SLACK_PX ||
      row > cell.y + cell.side + UV_SLACK_PX;
    texels.push([
      Math.min(image.width - 1, Math.floor(column)),
      Math.min(image.height - 1, Math.floor(row)),
    ]);
  }
  if (strayed)
    problems.push(`${name}.glb: UVs leave its atlas cell ${cell.x},${cell.y} ${cell.side}px`);
  if (cellIsBlank(image, cell)) {
    problems.push(`${name}.glb: its atlas cell holds only the unbaked fill colour`);
  }
  const unbaked = texels.filter(([column, row]) => isFill(image, column, row)).length;
  if (unbaked > texels.length * UNBAKED_VERTEX_SHARE) {
    problems.push(`${name}.glb: ${unbaked} of ${texels.length} vertices sample unbaked texels`);
  }
  return problems;
}

export function checkAtlasCells(
  image: Image,
  layout: AtlasLayout,
  uvsByModel: Record<string, ArrayLike<number>>,
): string[] {
  return Object.entries(layout).flatMap(([name, cell]) => {
    const uvs = uvsByModel[name];
    if (!uvs) {
      return [`${name}: atlas cell has no model tools/art/source/props_atlas.json lists it`];
    }
    return checkModel(image, name, cell, uvs);
  });
}
