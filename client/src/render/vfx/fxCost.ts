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
  readonly full?: boolean;
}

const NO_SHADOWS: CostOptions = { shadows: false };

function isDrawable(object: Object3D): object is Drawable {
  return object instanceof Mesh || object instanceof Points || object instanceof Sprite;
}

function shadowPasses(material: Material | Material[]): number {
  return Array.isArray(material) ? material.length : 1;
}

function allVertices(geometry: BufferGeometry): number {
  return (geometry.index ?? geometry.getAttribute("position")).count;
}

export function drawnVertices(geometry: BufferGeometry): number {
  const { start, count } = geometry.drawRange;
  return Math.min(allVertices(geometry) - start, count);
}

function materialPasses(material: Material): number {
  return material.transparent && material.side === DoubleSide && !material.forceSinglePass ? 2 : 1;
}

function passes(material: Material | Material[]): number {
  if (!Array.isArray(material)) return materialPasses(material);
  let total = 0;
  for (const one of material) total += materialPasses(one);
  return total;
}

export function instancesOf(object: Drawable): number {
  if (object instanceof InstancedMesh) return object.count;
  if (object instanceof Points) return drawnVertices(object.geometry);
  return 1;
}

export function addDrawn(object: Drawable, into: FxCost, { shadows, full }: CostOptions): void {
  if (object instanceof Sprite) {
    into.calls += 1;
    into.triangles += SPRITE_TRIANGLES;
    return;
  }
  const instanced = object instanceof InstancedMesh;
  if (instanced && !full && object.count === 0) return;
  const calls = passes(object.material);
  const casting = shadows && object.castShadow && !(object instanceof Points);
  into.calls += casting ? calls + shadowPasses(object.material) : calls;
  if (object instanceof Points) return;
  const copies = instanced ? (full ? object.instanceMatrix.count : object.count) : 1;
  const vertices = full ? allVertices(object.geometry) : drawnVertices(object.geometry);
  const sharing = Array.isArray(object.material) ? 1 : calls;
  const drawn = (copies * vertices) / 3;
  into.triangles += drawn * sharing + (casting ? drawn : 0);
}

export function visit(
  object: Object3D,
  into: FxCost,
  options: CostOptions,
  each?: (object: Drawable) => void,
): void {
  if (!object.visible && !options.full) return;
  if (isDrawable(object)) {
    addDrawn(object, into, options);
    each?.(object);
  }
  for (const child of object.children) visit(child, into, options, each);
}

export function liveCost(root: Object3D, into: FxCost, options: CostOptions = NO_SHADOWS): FxCost {
  into.calls = 0;
  into.triangles = 0;
  visit(root, into, options);
  return into;
}

export function fullCost(root: Object3D, into: FxCost, shadows: boolean): FxCost {
  into.calls = 0;
  into.triangles = 0;
  visit(root, into, { shadows, full: true });
  return into;
}
