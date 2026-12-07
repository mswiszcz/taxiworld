import {
  DoubleSide,
  InstancedMesh,
  Mesh,
  Points,
  Sprite,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import type { FxCost } from "./fxBudget.ts";

export type Drawable = Mesh | Points | Sprite;

const SPRITE_TRIANGLES = 2;

export interface CostOptions {
  readonly shadows: boolean;
}

const NO_SHADOWS: CostOptions = { shadows: false };

function isDrawable(object: Object3D): object is Drawable {
  return object instanceof Mesh || object instanceof Points || object instanceof Sprite;
}

function shadowPasses(material: Material | Material[]): number {
  return Array.isArray(material) ? material.length : 1;
}

export function drawnVertices(geometry: BufferGeometry): number {
  const total = (geometry.index ?? geometry.getAttribute("position")).count;
  const { start, count } = geometry.drawRange;
  return Math.min(total - start, count);
}

function passes(material: Material | Material[]): number {
  const list = Array.isArray(material) ? material : [material];
  let total = 0;
  for (const one of list) {
    total += one.transparent && one.side === DoubleSide && !one.forceSinglePass ? 2 : 1;
  }
  return total;
}

export function instancesOf(object: Drawable): number {
  if (object instanceof InstancedMesh) return object.count;
  if (object instanceof Points) return drawnVertices(object.geometry);
  return 1;
}

export function addDrawn(object: Drawable, into: FxCost, shadows: boolean): void {
  if (object instanceof Sprite) {
    into.calls += 1;
    into.triangles += SPRITE_TRIANGLES;
    return;
  }
  if (object instanceof InstancedMesh && object.count === 0) return;
  const calls = passes(object.material);
  const casting = shadows && object.castShadow && !(object instanceof Points);
  into.calls += casting ? calls + shadowPasses(object.material) : calls;
  if (object instanceof Points) return;
  const copies = object instanceof InstancedMesh ? object.count : 1;
  const sharing = Array.isArray(object.material) ? 1 : calls;
  const drawn = (copies * drawnVertices(object.geometry)) / 3;
  into.triangles += drawn * sharing + (casting ? drawn : 0);
}

export function visit(
  object: Object3D,
  into: FxCost,
  shadows: boolean,
  each?: (object: Drawable) => void,
): void {
  if (!object.visible) return;
  if (isDrawable(object)) {
    addDrawn(object, into, shadows);
    each?.(object);
  }
  for (const child of object.children) visit(child, into, shadows, each);
}

export function liveCost(root: Object3D, into: FxCost, options: CostOptions = NO_SHADOWS): FxCost {
  into.calls = 0;
  into.triangles = 0;
  visit(root, into, options.shadows);
  return into;
}
