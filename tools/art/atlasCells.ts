import type { Image } from "./imageDiff.ts";

export interface AtlasCell {
  x: number;
  y: number;
  side: number;
}

export interface BakedCell extends AtlasCell {
  uvCentre: [number, number];
}

export type AtlasLayout = Record<string, BakedCell>;

export interface Surface {
  positions: ArrayLike<number>;
  uvs: ArrayLike<number>;
}

export const ATLAS_FILL = [46, 46, 46] as const;

const UV_SLACK_PX = 0.5;
const UV_CENTRE_SLACK_PX = 1;
const UNBAKED_VERTEX_SHARE = 0.1;
const TEXEL_FLOORS: readonly (readonly [RegExp, number])[] = [
  [/_far$/, 4],
  [/^tree_/, 8],
  [/./, 20],
];

function triangleArea(a: number[], b: number[], c: number[]): number {
  const u = a.map((value, i) => b[i]! - value);
  const v = a.map((value, i) => c[i]! - value);
  if (a.length === 2) return Math.abs(u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  const cross = [
    u[1]! * v[2]! - u[2]! * v[1]!,
    u[2]! * v[0]! - u[0]! * v[2]!,
    u[0]! * v[1]! - u[1]! * v[0]!,
  ];
  return Math.hypot(...cross) / 2;
}

function texelDensity({ positions, uvs }: Surface, atlasSize: number): number {
  const triangles: { density: number; area: number }[] = [];
  for (let t = 0; t < positions.length / 9; t++) {
    const corner = (k: number) =>
      Array.from({ length: 3 }, (_, i) => positions[t * 9 + k * 3 + i]!);
    const texel = (k: number) => [
      uvs[t * 6 + k * 2]! * atlasSize,
      uvs[t * 6 + k * 2 + 1]! * atlasSize,
    ];
    const area = triangleArea(corner(0), corner(1), corner(2));
    if (area > 0) {
      triangles.push({
        density: Math.sqrt(triangleArea(texel(0), texel(1), texel(2)) / area),
        area,
      });
    }
  }
  triangles.sort((a, b) => a.density - b.density);
  const half = triangles.reduce((sum, { area }) => sum + area, 0) / 2;
  let covered = 0;
  for (const { density, area } of triangles) {
    covered += area;
    if (covered >= half) return density;
  }
  return 0;
}

function uvCentre({ positions, uvs }: Surface, atlasSize: number): [number, number] {
  let total = 0;
  let x = 0;
  let y = 0;
  for (let t = 0; t < positions.length / 9; t++) {
    const corner = (k: number) =>
      Array.from({ length: 3 }, (_, i) => positions[t * 9 + k * 3 + i]!);
    const area = triangleArea(corner(0), corner(1), corner(2));
    total += area;
    x += (area * (uvs[t * 6]! + uvs[t * 6 + 2]! + uvs[t * 6 + 4]!)) / 3;
    y += (area * (uvs[t * 6 + 1]! + uvs[t * 6 + 3]! + uvs[t * 6 + 5]!)) / 3;
  }
  return [(x / total) * atlasSize, (y / total) * atlasSize];
}

function bakeProblem(image: Image, name: string, cell: BakedCell, surface: Surface): string[] {
  const [x, y] = uvCentre(surface, image.width);
  const [bakedX, bakedY] = cell.uvCentre;
  return Math.hypot(x - bakedX, y - bakedY) > UV_CENTRE_SLACK_PX
    ? [
        `${name}.glb: UVs centred at ${x.toFixed(1)},${y.toFixed(1)}, the atlas was baked for ${bakedX},${bakedY}; ship models and atlas from one bake`,
      ]
    : [];
}

function densityProblem(image: Image, name: string, surface: Surface): string[] {
  const floor = TEXEL_FLOORS.find(([pattern]) => pattern.test(name))![1];
  const density = texelDensity(surface, image.width);
  return density < floor
    ? [`${name}.glb: ${density.toFixed(1)} texels per metre on its median face, under ${floor}`]
    : [];
}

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

function checkModel(image: Image, name: string, cell: BakedCell, surface: Surface): string[] {
  const { uvs } = surface;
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
    problems.push(
      `${name}.glb: ${unbaked} of ${texels.length} triangle corners sample unbaked texels`,
    );
  }
  return [
    ...problems,
    ...bakeProblem(image, name, cell, surface),
    ...densityProblem(image, name, surface),
  ];
}

export function checkAtlasCells(
  image: Image,
  layout: AtlasLayout,
  surfaces: Record<string, Surface>,
): string[] {
  return Object.entries(layout).flatMap(([name, cell]) => {
    const surface = surfaces[name];
    if (!surface) {
      return [`${name}: atlas cell has no model tools/art/source/props_atlas.json lists it`];
    }
    return checkModel(image, name, cell, surface);
  });
}
