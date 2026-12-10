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
import { bumpSignParts } from "./cityGeometry.ts";
import { bakeSingle } from "./modelBake.ts";

type SmashablePaint = "atlas" | "pack" | "plain" | "sign" | "roadEndSign";

export const SMASHABLE_MODELS: Record<
  Exclude<SmashableKind, "bump_sign" | "road_end_sign">,
  { model: string; paint: SmashablePaint }
> = {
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
  parts: { mesh: InstancedMesh; slot: number }[];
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
      const parts = this.partsFor(kind, models, materials);
      parts.forEach(({ geometry, material }, partIndex) => {
        const mesh = new InstancedMesh(geometry, material, entries.length);
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        entries.forEach(([index, prop], slot) => {
          if (partIndex === 0) {
            const [x, y] = prop.position;
            const position = new Vector3(x, world.groundHeight(x, y), -y);
            const matrix = new Matrix4().compose(
              position,
              rotation.setFromAxisAngle(UP, prop.heading),
              scale,
            );
            this.slots.set(index, { parts: [], matrix });
            this.positions.set(index, position);
          }
          const entry = this.slots.get(index)!;
          mesh.setMatrixAt(slot, entry.matrix);
          entry.parts.push({ mesh, slot });
        });
        mesh.computeBoundingSphere();
        this.root.add(mesh);
      });
    }
  }

  setBroken(index: number, broken: boolean): void {
    const prop = this.slots.get(index);
    if (!prop) return;
    for (const part of prop.parts) {
      setInstanceMatrix(part.mesh, part.slot, broken ? HIDDEN : prop.matrix);
    }
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    this.root.clear();
  }

  private partsFor(
    kind: SmashableKind,
    models: ReadonlyMap<string, Object3D>,
    materials: Record<SmashablePaint, Material>,
  ): { geometry: BufferGeometry; material: Material }[] {
    if (kind === "bump_sign" || kind === "road_end_sign") {
      const { body, faces } = bumpSignParts();
      this.geometries.push(body, faces);
      return [
        { geometry: body, material: materials.plain },
        {
          geometry: faces,
          material: kind === "road_end_sign" ? materials.roadEndSign : materials.sign,
        },
      ];
    }
    const { model: name, paint } = SMASHABLE_MODELS[kind];
    const model = models.get(name);
    if (!model) return [];
    const geometry = bakeSingle(model);
    this.geometries.push(geometry);
    return [{ geometry, material: materials[paint] }];
  }
}
