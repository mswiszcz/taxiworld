import {
  DoubleSide,
  InstancedMesh,
  Mesh,
  Points,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";

export interface MeshCost {
  name: string;
  calls: number;
  triangles: number;
  instances: number;
}

function drawnVertices(geometry: BufferGeometry): number {
  const total = (geometry.index ?? geometry.getAttribute("position")).count;
  const { start, count } = geometry.drawRange;
  return Math.min(total - start, count);
}

function passes(material: Material | Material[]): number {
  const list = Array.isArray(material) ? material : [material];
  return list.reduce(
    (sum, one) =>
      sum + (one.transparent && one.side === DoubleSide && !one.forceSinglePass ? 2 : 1),
    0,
  );
}

function costOf(object: Mesh | Points): MeshCost | undefined {
  const instanced = object instanceof InstancedMesh;
  if (instanced && object.count === 0) return undefined;
  const vertices = drawnVertices(object.geometry);
  const material = Array.isArray(object.material) ? object.material[0]! : object.material;
  const calls = passes(object.material);
  if (object instanceof Points) {
    return { name: `points ${material.type}`, calls, triangles: 0, instances: vertices };
  }
  const instances = instanced ? object.count : 1;
  return {
    name: `${instanced ? "instanced " : ""}${material.type} ${vertices}v`,
    calls,
    triangles: (calls * instances * vertices) / 3,
    instances,
  };
}

export function fxCost(root: Object3D): MeshCost[] {
  const found: MeshCost[] = [];
  const visit = (object: Object3D): void => {
    if (!object.visible) return;
    if (object instanceof Mesh || object instanceof Points) {
      const cost = costOf(object);
      if (cost) found.push(cost);
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return found;
}
