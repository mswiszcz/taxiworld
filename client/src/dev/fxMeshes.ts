import { InstancedMesh, Points, Sprite } from "three";
import type { Object3D } from "three";
import type { FxCost } from "../render/vfx/fxBudget.ts";
import {
  addDrawn,
  drawnVertices,
  instancesOf,
  visit,
  type Drawable,
} from "../render/vfx/fxCost.ts";

export interface MeshCost extends FxCost {
  name: string;
  instances: number;
}

function describe(object: Drawable, shadows: boolean): MeshCost {
  const cost = { calls: 0, triangles: 0 };
  addDrawn(object, cost, { shadows });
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
  visit(root, { calls: 0, triangles: 0 }, { shadows }, (object) => {
    const cost = describe(object, shadows);
    if (cost.calls > 0) found.push(cost);
  });
  return found;
}
