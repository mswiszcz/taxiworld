import {
  BatchedMesh,
  Group,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { hash2 } from "./cityMath.ts";
import type { BakedModel } from "./modelBake.ts";
import { PropGrid } from "./propHits.ts";
import type { ScatterItem, ScatterKind } from "./scatter.ts";
import { withVertexAo } from "./vertexAo.ts";
import type { WaterfrontProp } from "./waterfrontProps.ts";

export type StreetLifeKind = ScatterKind | WaterfrontProp["kind"];

const TREE_KINDS: ReadonlySet<StreetLifeKind> = new Set(["tree_round", "tree_tall", "tree_small"]);
const RECULL_DISTANCE = 8;
const UP = new Vector3(0, 1, 0);

export function batchFor(
  geometries: ReadonlyMap<string, BufferGeometry>,
  instances: number,
  material: Material,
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

function parts(
  models: ReadonlyMap<StreetLifeKind, BakedModel>,
  part: keyof BakedModel,
): Map<StreetLifeKind, BufferGeometry> {
  const found = new Map<StreetLifeKind, BufferGeometry>();
  for (const [kind, model] of models) {
    const geometry = model[part];
    if (geometry) found.set(kind, geometry);
  }
  return found;
}

export class StreetLife {
  readonly root = new Group();
  readonly items: readonly ScatterItem[];
  readonly grid: PropGrid;
  private readonly mesh: BatchedMesh;
  private readonly glow: BatchedMesh;
  private readonly glowIds = new Map<number, number>();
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
    models: ReadonlyMap<StreetLifeKind, BakedModel>,
    atlas: Texture,
    groundAt: (x: number, y: number) => number,
    {
      radius,
      shadows,
      standing = [],
    }: { radius: number; shadows: boolean; standing?: readonly WaterfrontProp[] },
  ) {
    const usable = items.filter((item) => models.get(item.kind)?.solid);
    this.items = usable;
    const fixed = standing.filter((prop) => models.get(prop.kind)?.solid);
    this.grid = new PropGrid(usable, groundAt);
    const solids = parts(models, "solid");
    const glows = parts(models, "glow");
    const solid = batchFor(
      solids,
      usable.length + fixed.length,
      withVertexAo(new MeshStandardMaterial({ map: atlas, roughness: 0.8, flatShading: true })),
    );
    const lit = [...usable, ...fixed].filter((item) => glows.has(item.kind)).length;
    const glow = batchFor(glows, lit, new MeshBasicMaterial({ map: atlas }));
    this.mesh = solid.mesh;
    this.glow = glow.mesh;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = shadows;
    this.root.add(this.mesh, this.glow);
    this.radiusSq = radius * radius;
    const place = (
      kind: StreetLifeKind,
      position: Vector3,
      heading: number,
      size: number,
    ): void => {
      const id = this.mesh.addInstance(solid.ids.get(kind)!);
      const glowGeometry = glow.ids.get(kind);
      if (glowGeometry !== undefined) this.glowIds.set(id, this.glow.addInstance(glowGeometry));
      this.placements.push({ position, heading, size });
      this.near.push(true);
      this.setGrowth(id, 1);
    };
    for (const {
      kind,
      position: [x, y],
      heading,
    } of usable) {
      const size = TREE_KINDS.has(kind) ? 0.85 + hash2(x, y, 81) * 0.35 : 1;
      place(kind, new Vector3(x, groundAt(x, y), -y), heading, size);
    }
    for (const {
      kind,
      position: [x, y],
      base,
      heading,
    } of fixed) {
      place(kind, new Vector3(x, base, -y), heading, 1);
    }
    this.mesh.computeBoundingSphere();
    this.glow.computeBoundingSphere();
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
    const glowId = this.glowIds.get(id);
    if (glowId !== undefined) this.glow.setMatrixAt(glowId, this.matrix);
  }

  update(camera: Vector3): void {
    if (this.lastCull.distanceToSquared(camera) < RECULL_DISTANCE * RECULL_DISTANCE) return;
    this.lastCull.copy(camera);
    this.placements.forEach(({ position }, id) => {
      const dx = position.x - camera.x;
      const dz = position.z - camera.z;
      this.near[id] = dx * dx + dz * dz < this.radiusSq;
      this.show(id, this.near[id] && !this.broken.has(id));
    });
  }

  dispose(): void {
    for (const mesh of [this.mesh, this.glow]) {
      mesh.dispose();
      (mesh.material as Material).dispose();
    }
  }

  private show(id: number, visible: boolean): void {
    this.mesh.setVisibleAt(id, visible);
    const glowId = this.glowIds.get(id);
    if (glowId !== undefined) this.glow.setVisibleAt(glowId, visible);
  }
}
