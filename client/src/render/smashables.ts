import {
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import type { CityData, SmashableKind, SmashableProp } from "@taxiworld/shared";
import { bakeSingle } from "./modelBake.ts";

type SmashablePaint = "atlas" | "pack";

export const SMASHABLE_MODELS: Record<SmashableKind, { model: string; paint: SmashablePaint }> = {
  stall: { model: "stall", paint: "atlas" },
  bin: { model: "bin", paint: "pack" },
  bollard: { model: "bollard", paint: "pack" },
  cone: { model: "traffic_cone", paint: "pack" },
  barrier: { model: "road_barrier", paint: "pack" },
};

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);

export function setInstanceMatrix(mesh: InstancedMesh, slot: number, matrix: Matrix4): void {
  mesh.setMatrixAt(slot, matrix);
  mesh.instanceMatrix.addUpdateRange(slot * 16, 16);
  mesh.instanceMatrix.needsUpdate = true;
}

interface PropSlot {
  mesh: InstancedMesh;
  slot: number;
  matrix: Matrix4;
}

export class Smashables {
  readonly root = new Group();
  readonly positions = new Map<number, Vector3>();
  private readonly slots = new Map<number, PropSlot>();
  private readonly geometries: BufferGeometry[] = [];

  constructor(
    props: CityData["props"],
    world: {
      hasSmashable(index: number): boolean;
      groundHeight(x: number, y: number): number;
    },
    models: ReadonlyMap<string, Object3D>,
    materials: Record<SmashablePaint, Material>,
    shadows: boolean,
  ) {
    const byKind = new Map<SmashableKind, [number, SmashableProp][]>();
    props.forEach((prop, index) => {
      if (prop.kind === "ramp" || prop.kind === "blockade") return;
      if (!world.hasSmashable(index)) return;
      const list = byKind.get(prop.kind) ?? [];
      list.push([index, prop]);
      byKind.set(prop.kind, list);
    });
    const rotation = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    for (const [kind, entries] of byKind) {
      const { model: name, paint } = SMASHABLE_MODELS[kind];
      const model = models.get(name);
      if (!model) continue;
      const geometry = bakeSingle(model);
      this.geometries.push(geometry);
      const mesh = new InstancedMesh(geometry, materials[paint], entries.length);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      entries.forEach(([index, prop], slot) => {
        const [x, y] = prop.position;
        const position = new Vector3(x, world.groundHeight(x, y), -y);
        const matrix = new Matrix4().compose(
          position,
          rotation.setFromAxisAngle(UP, prop.heading),
          scale,
        );
        mesh.setMatrixAt(slot, matrix);
        this.slots.set(index, { mesh, slot, matrix });
        this.positions.set(index, position);
      });
      mesh.computeBoundingSphere();
      this.root.add(mesh);
    }
  }

  setBroken(index: number, broken: boolean): void {
    const prop = this.slots.get(index);
    if (!prop) return;
    setInstanceMatrix(prop.mesh, prop.slot, broken ? HIDDEN : prop.matrix);
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    this.root.clear();
  }
}
