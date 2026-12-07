import { Box3, Mesh, type Object3D } from "three";
import { partNode } from "@taxiworld/shared";

export interface CabSize {
  height: number;
  halfWidth: number;
}

export interface CabBounds extends CabSize {
  halfLength: number;
}

export interface CabLabels {
  tag: number;
  bubbleHeight: number;
  bubbleSide: number;
}

interface Band {
  low: number;
  high: number;
}

export const STOCK_HEIGHTS: Band = { low: 2.05, high: 2.4 };
const STOCK_HALF_WIDTHS: Band = { low: 1.08, high: 1.16 };
const TAG_HEIGHT = 3.4;
const BUBBLE_HEIGHT = 1.9;
const BUBBLE_SIDE = 1.3;

export function stockScale(value: number, { low, high }: Band): number {
  return Math.max(1, value / high) * Math.min(1, value / low);
}

export function cabLabels({ height, halfWidth }: CabSize): CabLabels {
  const tall = stockScale(height, STOCK_HEIGHTS);
  return {
    tag: TAG_HEIGHT * tall,
    bubbleHeight: BUBBLE_HEIGHT * tall,
    bubbleSide: BUBBLE_SIDE * stockScale(halfWidth, STOCK_HALF_WIDTHS),
  };
}

function spareVariant(node: Object3D, model: Object3D): boolean {
  for (let at: Object3D | null = node; at && at !== model; at = at.parent) {
    const part = partNode(at.name);
    if (part) return part[1] !== 0;
  }
  return false;
}

export function cabBox(model: Object3D, include: (node: Object3D) => boolean = () => true): Box3 {
  model.updateMatrixWorld(true);
  const bounds = new Box3();
  const piece = new Box3();
  model.traverse((node) => {
    if (!(node instanceof Mesh) || spareVariant(node, model) || !include(node)) return;
    node.geometry.computeBoundingBox();
    bounds.union(piece.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld));
  });
  return bounds;
}

export function measureCab(model: Object3D): CabBounds {
  const bounds = cabBox(model);
  return {
    height: bounds.max.y,
    halfWidth: Math.max(bounds.max.z, -bounds.min.z),
    halfLength: Math.max(bounds.max.x, -bounds.min.x),
  };
}
