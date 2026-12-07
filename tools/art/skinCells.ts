import { ATLAS_FILL } from "./atlasCells.ts";
import type { Image } from "./imageDiff.ts";

export interface SkinSheet {
  sheet: string;
  rows: number;
  pieces: readonly string[];
}

const VIEWS = ["front", "back"] as const;

function unpainted(image: Image, left: number, top: number, right: number, bottom: number): number {
  let count = 0;
  for (let row = top; row < bottom; row++) {
    for (let column = left; column < right; column++) {
      const at = (row * image.width + column) * 4;
      if (ATLAS_FILL.every((channel, i) => image.data[at + i] === channel)) count++;
    }
  }
  return count;
}

/** Each piece's row of the skin sheet holds its front view on the left half and its back on the right. */
export function checkSkinCells(image: Image, { sheet, rows, pieces }: SkinSheet): string[] {
  if (pieces.length > rows) return [`${sheet}: ${pieces.length} skins for ${rows} rows`];
  const half = image.width / 2;
  return pieces.flatMap((piece, row) => {
    const top = Math.round((row * image.height) / rows);
    const bottom = Math.round(((row + 1) * image.height) / rows);
    return VIEWS.flatMap((view, column) => {
      const count = unpainted(image, column * half, top, (column + 1) * half, bottom);
      return count === half * (bottom - top)
        ? [`${sheet}: the ${view} of ${piece} holds only the unbaked fill colour`]
        : [];
    });
  });
}

export function checkSkinUvs(name: string, uvs: ArrayLike<number>): string[] {
  for (let i = 0; i < uvs.length; i++) {
    if (uvs[i]! < 0 || uvs[i]! > 1) return [`${name}.glb: UVs leave its row of the skin sheet`];
  }
  return [];
}
