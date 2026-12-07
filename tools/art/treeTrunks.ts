import { DoubleSide, Raycaster, Vector3, type Material, type Mesh } from "three";

export const TREE_MODELS = [
  "tree_autumn",
  "tree_autumn_far",
  "tree_round",
  "tree_round_far",
  "tree_small",
  "tree_small_far",
  "tree_tall",
  "tree_tall_far",
] as const;

export type Span = readonly [bottom: number, top: number];

const AXIS_OFFSETS: readonly (readonly [number, number])[] = [
  [0.031, 0.017],
  [-0.043, 0.029],
  [0.022, -0.037],
];
const RAY_START = -1;
const RAY_LENGTH = 100;
const MAX_GAP = 0.02;

export function axisSpans(meshes: readonly Mesh[], x: number, z: number): Span[] {
  const sides = meshes.map((mesh) => {
    const material = mesh.material as Material;
    const side = material.side;
    material.side = DoubleSide;
    return side;
  });
  const ray = new Raycaster(new Vector3(x, RAY_START, z), new Vector3(0, 1, 0), 0, RAY_LENGTH);
  const hits = ray.intersectObjects([...meshes], false).sort((a, b) => a.distance - b.distance);
  meshes.forEach((mesh, i) => ((mesh.material as Material).side = sides[i]!));
  const spans: Span[] = [];
  let depth = 0;
  let enteredAt = 0;
  for (const hit of hits) {
    const height = RAY_START + hit.distance;
    if (hit.face!.normal.y < 0) {
      if (depth++ === 0) enteredAt = height;
    } else if (--depth === 0) spans.push([enteredAt, height]);
  }
  return spans;
}

export function checkTrunk(name: string, spans: readonly Span[]): string[] {
  const gap = spans.slice(1).find(([bottom], i) => bottom - spans[i]![1] > MAX_GAP);
  if (!gap) return [];
  const below = spans[spans.indexOf(gap) - 1]![1];
  return [
    `${name}.glb: the crown starts ${(gap[0] - below).toFixed(2)} m above the trunk top, so it floats on the axis`,
  ];
}

export function checkTrunks(meshesOf: (name: string) => readonly Mesh[]): string[] {
  return TREE_MODELS.flatMap((name) => {
    const meshes = meshesOf(name);
    const problems = AXIS_OFFSETS.flatMap(([x, z]) => checkTrunk(name, axisSpans(meshes, x, z)));
    return problems.slice(0, 1);
  });
}

export interface BarkVertices {
  heights: ArrayLike<number>;
  tint: ArrayLike<number> | undefined;
}

const FOOT = 0.5;
const CROWN_TOP_SHARE = 0.9;

export function checkBark(name: string, { heights, tint }: BarkVertices): string[] {
  if (!tint) return [`${name}.glb: lacks the _tint attribute that keeps its trunk bark-coloured`];
  const top = Math.max(...Array.from(heights));
  const problems: string[] = [];
  for (let i = 0; i < heights.length; i++) {
    if (heights[i]! < FOOT && tint[i] !== 0) {
      problems.push(`${name}.glb: a trunk vertex at the foot takes the instance tint`);
      break;
    }
  }
  for (let i = 0; i < heights.length; i++) {
    if (heights[i]! > top * CROWN_TOP_SHARE && tint[i] !== 1) {
      problems.push(`${name}.glb: a crown vertex near the top ignores the instance tint`);
      break;
    }
  }
  return problems;
}
