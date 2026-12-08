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
import type { BakedModel } from "./modelBake.ts";
import { PropGrid } from "./propHits.ts";
import { farModelName, type ScatterItem } from "./scatter.ts";
import { SIGNAL_LAMPS, signalAspect, type SignalAspect, type SignalPlan } from "./signals.ts";
import { propVariation } from "./vegetation.ts";
import { withTintMask, withVertexAo } from "./vertexAo.ts";
import type { WaterfrontProp } from "./waterfrontProps.ts";

const RECULL_DISTANCE = 8;
const LOD_HYSTERESIS = RECULL_DISTANCE;
const SIGNAL_TICKS_PER_SECOND = 4;
const CELL_SIZE = 64;
const CELL_BIAS = 0x8000;
const CELL_STRIDE = 0x10000;
const UP = new Vector3(0, 1, 0);

function cellKey(cx: number, cz: number): number {
  return (cx + CELL_BIAS) * CELL_STRIDE + (cz + CELL_BIAS);
}

export function batchFor(
  geometries: ReadonlyMap<string, BufferGeometry>,
  instances: number,
  material: Material,
): { mesh: BatchedMesh; ids: Map<string, number> } {
  let vertices = 0;
  for (const geometry of geometries.values()) vertices += geometry.getAttribute("position").count;
  const mesh = new BatchedMesh(Math.max(1, instances), Math.max(3, vertices), 0, material);
  mesh.sortObjects = false;
  const ids = new Map<string, number>();
  for (const [name, geometry] of geometries) ids.set(name, mesh.addGeometry(geometry));
  return { mesh, ids };
}

interface Placement {
  position: Vector3;
  heading: number;
  size: number;
  nearGeometry: number;
  farGeometry: number | undefined;
}

function parts(
  models: ReadonlyMap<string, BakedModel>,
  part: keyof BakedModel,
): Map<string, BufferGeometry> {
  const found = new Map<string, BufferGeometry>();
  for (const [kind, model] of models) {
    const geometry = model[part];
    if (geometry) found.set(kind, geometry);
  }
  return found;
}

interface Signal {
  glowId: number;
  plan: SignalPlan;
  aspect: SignalAspect;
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
  private readonly far: boolean[] = [];
  private readonly broken = new Set<number>();
  private readonly signals: Signal[] = [];
  private readonly lamps: Partial<Record<SignalAspect, number>> = {};
  private readonly cells = new Map<number, number[]>();
  private readonly activeCells = new Set<number>();
  private readonly shown: boolean[] = [];
  private culledOnce = false;
  private lastSignalTick = NaN;
  private readonly lastCull = new Vector3(Infinity, 0, 0);
  private readonly radius: number;
  private readonly radiusSq: number;
  private readonly lodSq: number;
  private readonly farSq: number;
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();

  constructor(
    items: readonly ScatterItem[],
    models: ReadonlyMap<string, BakedModel>,
    atlas: Texture,
    groundAt: (x: number, y: number) => number,
    {
      radius,
      shadows,
      lodDistance,
      standing = [],
    }: {
      radius: number;
      shadows: boolean;
      lodDistance: number;
      standing?: readonly WaterfrontProp[];
    },
  ) {
    const usable = items.filter((item) => models.get(item.kind)?.solid);
    this.items = usable;
    const fixed = standing.filter((prop) => models.get(prop.kind)?.solid);
    const solids = parts(models, "solid");
    const glows = parts(models, "glow");
    const solid = batchFor(
      solids,
      usable.length + fixed.length,
      withTintMask(
        withVertexAo(new MeshStandardMaterial({ map: atlas, roughness: 0.8, flatShading: true })),
      ),
    );
    const glow = batchFor(
      glows,
      usable.filter((item) => glows.has(item.kind) || item.signal).length +
        fixed.filter((prop) => glows.has(prop.kind)).length,
      new MeshBasicMaterial({ map: atlas }),
    );
    for (const [aspect, name] of Object.entries(SIGNAL_LAMPS)) {
      this.lamps[aspect as SignalAspect] = glow.ids.get(name);
    }
    this.mesh = solid.mesh;
    this.glow = glow.mesh;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = shadows;
    this.root.add(this.mesh, this.glow);
    this.radius = radius;
    this.radiusSq = radius * radius;
    this.lodSq = lodDistance * lodDistance;
    this.farSq = (lodDistance + LOD_HYSTERESIS) ** 2;
    const place = (
      kind: string,
      position: Vector3,
      heading: number,
      size: number,
      farGeometry?: number,
    ): number => {
      const nearGeometry = solid.ids.get(kind)!;
      const id = this.mesh.addInstance(nearGeometry);
      const glowGeometry = glow.ids.get(kind);
      if (glowGeometry !== undefined) this.glowIds.set(id, this.glow.addInstance(glowGeometry));
      this.placements.push({ position, heading, size, nearGeometry, farGeometry });
      this.near.push(true);
      this.far.push(false);
      this.shown.push(true);
      const key = cellKey(Math.floor(position.x / CELL_SIZE), Math.floor(position.z / CELL_SIZE));
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = [];
        this.cells.set(key, bucket);
      }
      bucket.push(id);
      return id;
    };
    for (const item of usable) {
      const [x, y] = item.position;
      const { size, tint } = propVariation(item.kind, x, y);
      const id = place(
        item.kind,
        new Vector3(x, groundAt(x, y), -y),
        item.heading,
        size,
        solid.ids.get(farModelName(item.kind)),
      );
      if (tint) this.mesh.setColorAt(id, tint);
      if (item.signal && !this.glowIds.has(id)) this.addSignal(id, item.signal);
      this.setGrowth(id, 1);
    }
    for (const {
      kind,
      position: [x, y],
      base,
      heading,
    } of fixed) {
      this.setGrowth(place(kind, new Vector3(x, base, -y), heading, 1), 1);
    }
    this.grid = new PropGrid(usable, groundAt, (index) => this.sizeOf(index));
    this.mesh.computeBoundingSphere();
    this.glow.computeBoundingSphere();
  }

  sizeOf(id: number): number {
    return this.placements[id]!.size;
  }

  setBroken(id: number, broken: boolean): void {
    if (broken) this.broken.add(id);
    else this.broken.delete(id);
    this.show(id, this.near[id]! && !broken);
  }

  cycleSignals(time: number): void {
    const tick = Math.floor(time * SIGNAL_TICKS_PER_SECOND);
    if (tick === this.lastSignalTick) return;
    this.lastSignalTick = tick;
    for (const signal of this.signals) {
      const aspect = signalAspect(time, signal.plan);
      if (aspect === signal.aspect) continue;
      signal.aspect = aspect;
      this.glow.setGeometryIdAt(signal.glowId, this.lamps[aspect]!);
    }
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
    if (!this.culledOnce) {
      this.culledOnce = true;
      for (let id = 0; id < this.placements.length; id++) {
        this.near[id] = false;
        this.show(id, false);
      }
    }
    const minCx = Math.floor((camera.x - this.radius) / CELL_SIZE);
    const maxCx = Math.floor((camera.x + this.radius) / CELL_SIZE);
    const minCz = Math.floor((camera.z - this.radius) / CELL_SIZE);
    const maxCz = Math.floor((camera.z + this.radius) / CELL_SIZE);

    for (const key of this.activeCells) {
      const cx = Math.floor(key / CELL_STRIDE) - CELL_BIAS;
      const cz = (key % CELL_STRIDE) - CELL_BIAS;
      if (cx >= minCx && cx <= maxCx && cz >= minCz && cz <= maxCz) continue;
      const bucket = this.cells.get(key);
      if (bucket) {
        for (const id of bucket) {
          this.near[id] = false;
          this.show(id, false);
        }
      }
      this.activeCells.delete(key);
    }

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = cellKey(cx, cz);
        const bucket = this.cells.get(key);
        if (!bucket) continue;
        this.activeCells.add(key);
        for (const id of bucket) {
          const { position, nearGeometry, farGeometry } = this.placements[id]!;
          const dx = position.x - camera.x;
          const dz = position.z - camera.z;
          const distanceSq = dx * dx + dz * dz;
          this.near[id] = distanceSq < this.radiusSq;
          this.show(id, this.near[id]! && !this.broken.has(id));
          if (farGeometry === undefined) continue;
          const far = this.far[id] ? distanceSq >= this.lodSq : distanceSq > this.farSq;
          if (far === this.far[id]) continue;
          this.far[id] = far;
          this.mesh.setGeometryIdAt(id, far ? farGeometry : nearGeometry);
        }
      }
    }
  }

  dispose(): void {
    for (const mesh of [this.mesh, this.glow]) {
      mesh.dispose();
      (mesh.material as Material).dispose();
    }
  }

  private addSignal(id: number, plan: SignalPlan): void {
    const aspect = signalAspect(0, plan);
    const lamp = this.lamps[aspect];
    if (lamp === undefined) return;
    const glowId = this.glow.addInstance(lamp);
    this.glowIds.set(id, glowId);
    this.signals.push({ glowId, plan, aspect });
  }

  private show(id: number, visible: boolean): void {
    if (this.shown[id] === visible) return;
    this.shown[id] = visible;
    this.mesh.setVisibleAt(id, visible);
    const glowId = this.glowIds.get(id);
    if (glowId !== undefined) this.glow.setVisibleAt(glowId, visible);
  }
}
