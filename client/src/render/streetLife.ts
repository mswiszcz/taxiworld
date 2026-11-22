import {
  BatchedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from "three";
import { hash2 } from "./cityMath.ts";
import type { ScatterItem, ScatterKind } from "./scatter.ts";

const TREE_KINDS: ReadonlySet<ScatterKind> = new Set(["tree_round", "tree_tall", "tree_small"]);
const RECULL_DISTANCE = 8;
const UP = new Vector3(0, 1, 0);

export function batchFor(
  geometries: ReadonlyMap<string, BufferGeometry>,
  instances: number,
  material: MeshStandardMaterial,
): { mesh: BatchedMesh; ids: Map<string, number> } {
  let vertices = 0;
  for (const geometry of geometries.values()) vertices += geometry.getAttribute("position").count;
  const mesh = new BatchedMesh(Math.max(1, instances), Math.max(3, vertices), 0, material);
  const ids = new Map<string, number>();
  for (const [name, geometry] of geometries) ids.set(name, mesh.addGeometry(geometry));
  return { mesh, ids };
}

interface Placement {
  position: Vector3;
  heading: number;
  size: number;
}

export class StreetLife {
  readonly mesh: BatchedMesh;
  readonly items: readonly ScatterItem[];
  private readonly placements: Placement[] = [];
  private readonly near: boolean[] = [];
  private readonly broken = new Set<number>();
  private readonly lastCull = new Vector3(Infinity, 0, 0);
  private readonly radiusSq: number;
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();

  constructor(
    items: readonly ScatterItem[],
    geometries: ReadonlyMap<ScatterKind, BufferGeometry>,
    groundAt: (x: number, y: number) => number,
    { radius, shadows }: { radius: number; shadows: boolean },
  ) {
    const usable = items.filter((item) => geometries.has(item.kind));
    this.items = usable;
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      flatShading: true,
    });
    const { mesh, ids } = batchFor(geometries, usable.length, material);
    this.mesh = mesh;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = shadows;
    this.radiusSq = radius * radius;
    for (const item of usable) {
      const [x, y] = item.position;
      const position = new Vector3(x, groundAt(x, y), -y);
      const size = TREE_KINDS.has(item.kind) ? 0.85 + hash2(x, y, 81) * 0.35 : 1;
      const id = this.mesh.addInstance(ids.get(item.kind)!);
      this.placements.push({ position, heading: item.heading, size });
      this.near.push(true);
      this.setGrowth(id, 1);
    }
    this.mesh.computeBoundingSphere();
  }

  setBroken(id: number, broken: boolean): void {
    if (broken) this.broken.add(id);
    else this.broken.delete(id);
    this.mesh.setVisibleAt(id, this.near[id]! && !broken);
  }

  setGrowth(id: number, growth: number): void {
    const { position, heading, size } = this.placements[id]!;
    this.matrix.compose(
      position,
      this.rotation.setFromAxisAngle(UP, heading),
      this.scale.setScalar(size * growth),
    );
    this.mesh.setMatrixAt(id, this.matrix);
  }

  update(camera: Vector3): void {
    if (this.lastCull.distanceToSquared(camera) < RECULL_DISTANCE * RECULL_DISTANCE) return;
    this.lastCull.copy(camera);
    this.placements.forEach(({ position }, id) => {
      const dx = position.x - camera.x;
      const dz = position.z - camera.z;
      this.near[id] = dx * dx + dz * dz < this.radiusSq;
      this.mesh.setVisibleAt(id, this.near[id] && !this.broken.has(id));
    });
  }

  dispose(): void {
    this.mesh.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}
