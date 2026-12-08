import { Vector3, type Mesh } from "three";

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

export interface BarkVertices {
  heights: ArrayLike<number>;
  tint: ArrayLike<number> | undefined;
}

const MAX_GAP = 0.02;
const FOOT = 0.5;
const CROWN_TOP_SHARE = 0.9;
const MIN_SINK = 0.05;

export function checkCrownSupport(name: string, { heights, tint }: BarkVertices): string[] {
  if (!tint) return [];
  let barkTop = -Infinity;
  let crownBottom = Infinity;
  for (let i = 0; i < heights.length; i++) {
    if (tint[i] === 0) barkTop = Math.max(barkTop, heights[i]!);
    else crownBottom = Math.min(crownBottom, heights[i]!);
  }
  const gap = crownBottom - barkTop;
  if (crownBottom === Infinity || gap <= MAX_GAP) return [];
  return [`${name}.glb: the crown starts ${gap.toFixed(2)} m above the highest bark, so it floats`];
}

export function checkTrunkFoot(name: string, { heights, tint }: BarkVertices): string[] {
  if (!tint) return [];
  let foot = Infinity;
  for (let i = 0; i < heights.length; i++) {
    if (tint[i] === 0) foot = Math.min(foot, heights[i]!);
  }
  if (foot === Infinity || foot <= -MIN_SINK) return [];
  return [
    `${name}.glb: the trunk foot ends ${foot.toFixed(2)} m from the ground, so the tree floats`,
  ];
}

export function barkVertices(meshes: readonly Mesh[]): BarkVertices {
  const heights: number[] = [];
  const tint: number[] = [];
  const point = new Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position");
    const mask = mesh.geometry.getAttribute("_tint");
    if (!mask) return { heights, tint: undefined };
    for (let i = 0; i < position.count; i++) {
      heights.push(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y);
      tint.push(mask.getX(i));
    }
  }
  return { heights, tint };
}

export function checkTrunks(meshesOf: (name: string) => readonly Mesh[]): string[] {
  return TREE_MODELS.flatMap((name) => {
    const bark = barkVertices(meshesOf(name));
    return [...checkCrownSupport(name, bark), ...checkTrunkFoot(name, bark)];
  });
}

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
