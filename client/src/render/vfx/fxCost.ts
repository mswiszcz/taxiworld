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

export interface MeshCost extends FxCost {
  name: string;
  instances: number;
}

type Drawable = Mesh | Points | Sprite;

const SPRITE_TRIANGLES = 2;

function isDrawable(object: Object3D): object is Drawable {
  return object instanceof Mesh || object instanceof Points || object instanceof Sprite;
}

function drawnVertices(geometry: BufferGeometry): number {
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

function instancesOf(object: Drawable): number {
  if (object instanceof InstancedMesh) return object.count;
  if (object instanceof Points) return drawnVertices(object.geometry);
  return 1;
}

function addDrawn(object: Drawable, into: FxCost, shadows: boolean): void {
  if (object instanceof Sprite) {
    into.calls += 1;
    into.triangles += SPRITE_TRIANGLES;
    return;
  }
  if (object instanceof InstancedMesh && object.count === 0) return;
  const calls = passes(object.material);
  const casting = shadows && object.castShadow && !(object instanceof Points);
  into.calls += casting ? calls * 2 : calls;
  if (object instanceof Points) return;
  const copies = object instanceof InstancedMesh ? object.count : 1;
  const sharing = Array.isArray(object.material) ? 1 : calls;
  const drawn = (copies * drawnVertices(object.geometry)) / 3;
  into.triangles += drawn * sharing + (casting ? drawn : 0);
}

function visit(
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

export function liveCost(
  root: Object3D,
  into: FxCost,
  { ignoreRootFlag = false, shadows = false } = {},
): FxCost {
  into.calls = 0;
  into.triangles = 0;
  if (!ignoreRootFlag) {
    visit(root, into, shadows);
    return into;
  }
  for (const child of root.children) visit(child, into, shadows);
  return into;
}

function describe(object: Drawable, shadows: boolean): MeshCost {
  const cost = { calls: 0, triangles: 0 };
  addDrawn(object, cost, shadows);
  if (object instanceof Sprite) return { ...cost, name: "sprite", instances: 1 };
  const material = Array.isArray(object.material) ? object.material[0]! : object.material;
  const vertices = drawnVertices(object.geometry);
  const kind = object instanceof Points ? "points " : "";
  const instanced = object instanceof InstancedMesh ? "instanced " : "";
  return {
    ...cost,
    name: `${kind}${instanced}${material.type} ${vertices}v`,
    instances: instancesOf(object),
  };
}

export function fxMeshes(root: Object3D, shadows = false): MeshCost[] {
  const found: MeshCost[] = [];
  visit(root, { calls: 0, triangles: 0 }, shadows, (object) => {
    const cost = describe(object, shadows);
    if (cost.calls > 0) found.push(cost);
  });
  return found;
}
