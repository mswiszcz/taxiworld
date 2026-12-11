import {
  BatchedMesh,
  BufferAttribute,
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
import { groundFit, lowestGround, type FootBox } from "./groundFootprint.ts";
import type { BakedModel } from "./modelBake.ts";
import { PACK_PROP_MODELS } from "./propAtlas.ts";
import { PropGrid } from "./propHits.ts";
import { farModelName, type ScatterItem } from "./scatter.ts";
import { SIGNAL_LAMPS, signalAspect, type SignalAspect, type SignalPlan } from "./signals.ts";
import { FOLIAGE_MODELS, NEAR_ONLY, propVariation } from "./vegetation.ts";
import { withStylizedWrap } from "./stylizedLighting.ts";
import { withTintMask, withVertexAo } from "./vertexAo.ts";
import type { WaterfrontProp } from "./waterfrontProps.ts";

const RECULL_DISTANCE = 8;
const LOD_HYSTERESIS = RECULL_DISTANCE;
const SIGNAL_TICKS_PER_SECOND = 4;
const CELL_SIZE = 64;
const CELL_BIAS = 0x8000;
const CELL_STRIDE = 0x10000;
const UP = new Vector3(0, 1, 0);
const FOOT_BAND = 0.15;
const NO_FOOT: FootBox = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
const TILTED: ReadonlySet<string> = new Set(["bench"]);
const tilt = new Vector3();

export function footBox(geometry: BufferGeometry): FootBox {
  const position = geometry.getAttribute("position");
  let floor = Infinity;
  for (let i = 0; i < position.count; i++) floor = Math.min(floor, position.getY(i));
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > floor + FOOT_BAND) continue;
    box.minX = Math.min(box.minX, position.getX(i));
    box.maxX = Math.max(box.maxX, position.getX(i));
    box.minZ = Math.min(box.minZ, position.getZ(i));
    box.maxZ = Math.max(box.maxZ, position.getZ(i));
  }
  return box.minX <= box.maxX ? box : NO_FOOT;
}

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

export interface BusStopMount {
  id: number;
  position: Vector3;
  rotation: Quaternion;
}

export interface StreetAtlases {
  props: Texture;
  pack: Texture;
}

interface Layer {
  solid: BatchedMesh;
  glow: BatchedMesh;
  solidIds: Map<string, number>;
  glowIds: Map<string, number>;
}

interface Slot {
  mesh: BatchedMesh;
  instance: number;
}

interface Placement {
  solid: Slot;
  glow: Slot | undefined;
  position: Vector3;
  rotation: Quaternion;
  size: number;
  reachSq: number;
  nearGeometry: number;
  farGeometry: number | undefined;
}

function parts(
  models: ReadonlyMap<string, BakedModel>,
  part: keyof BakedModel,
  pack: boolean,
): Map<string, BufferGeometry> {
  const found = new Map<string, BufferGeometry>();
  for (const [kind, model] of models) {
    const geometry = model[part];
    if (geometry && PACK_PROP_MODELS.has(kind) === pack) found.set(kind, geometry);
  }
  return found;
}

function applyFoliageSway(material: MeshStandardMaterial, time: { value: number }): void {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${prevKey ? prevKey.call(material) : ""}|foliage-sway`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(material, shader, renderer);
    shader.uniforms.uFoliageTime = time;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float foliageSway;\nuniform float uFoliageTime;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if (foliageSway > 0.0) {
          vec4 swayWp = vec4(transformed, 1.0);
          #ifdef USE_BATCHING
            swayWp = batchingMatrix * swayWp;
          #endif
          swayWp = modelMatrix * swayWp;
          float swayAmp = 0.045 * foliageSway * smoothstep(0.4, 2.2, position.y);
          float swayWave = sin(uFoliageTime * 1.7 + swayWp.x * 0.35 + swayWp.z * 0.25);
          transformed.x += swayWave * swayAmp;
          transformed.z += swayWave * swayAmp * 0.6;
        }`,
      );
  };
}

function attachFoliageSway(
  mesh: BatchedMesh,
  ids: ReadonlyMap<string, number>,
  geometries: ReadonlyMap<string, BufferGeometry>,
): void {
  const position = mesh.geometry.getAttribute("position");
  if (!position) return;
  const sway = new Float32Array(position.count);
  for (const [kind, id] of ids) {
    if (!FOLIAGE_MODELS.has(kind)) continue;
    const { vertexStart, vertexCount } = mesh.getGeometryRangeAt(id);
    const mask = geometries.get(kind)?.getAttribute("tintMask");
    if (mask) {
      for (let i = 0; i < vertexCount; i++) sway[vertexStart + i] = mask.getX(i);
    } else {
      sway.fill(1, vertexStart, vertexStart + vertexCount);
    }
  }
  mesh.geometry.setAttribute("foliageSway", new BufferAttribute(sway, 1));
}

function layer(
  models: ReadonlyMap<string, BakedModel>,
  pack: boolean,
  atlas: Texture,
  kinds: readonly string[],
  extraGlows: number,
  foliageTime?: { value: number },
): Layer {
  const solids = parts(models, "solid", pack);
  const glows = parts(models, "glow", pack);
  let solidMaterial = withTintMask(
    withVertexAo(
      new MeshStandardMaterial({
        map: atlas,
        roughness: 0.8,
        flatShading: true,
        vertexColors: pack,
      }),
    ),
  );
  if (pack && foliageTime) {
    solidMaterial = withStylizedWrap(solidMaterial);
    applyFoliageSway(solidMaterial, foliageTime);
  }
  const solid = batchFor(solids, kinds.filter((kind) => solids.has(kind)).length, solidMaterial);
  if (pack && foliageTime) attachFoliageSway(solid.mesh, solid.ids, solids);
  const glow = batchFor(
    glows,
    kinds.filter((kind) => glows.has(kind)).length + extraGlows,
    new MeshBasicMaterial({ map: atlas }),
  );
  return { solid: solid.mesh, glow: glow.mesh, solidIds: solid.ids, glowIds: glow.ids };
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
  private readonly props: Layer;
  private readonly pack: Layer;
  private readonly placements: Placement[] = [];
  private readonly near: boolean[] = [];
  private readonly far: boolean[] = [];
  private readonly broken = new Set<number>();
  private readonly signals: Signal[] = [];
  private readonly lamps: Partial<Record<SignalAspect, number>> = {};
  private readonly cells = new Map<number, number[]>();
  private readonly activeCells = new Set<number>();
  private readonly shown: boolean[] = [];
  private readonly onBroken: ((id: number, broken: boolean) => void) | undefined;
  private culledOnce = false;
  private lastSignalTick = NaN;
  private readonly lastCull = new Vector3(Infinity, 0, 0);
  private readonly foliageTime = { value: 0 };
  private readonly radius: number;
  private readonly radiusSq: number;
  private readonly lodSq: number;
  private readonly farSq: number;
  private readonly matrix = new Matrix4();
  private readonly scale = new Vector3();

  constructor(
    items: readonly ScatterItem[],
    models: ReadonlyMap<string, BakedModel>,
    atlases: StreetAtlases,
    groundAt: (x: number, y: number) => number,
    {
      radius,
      shadows,
      lodDistance,
      standing = [],
      onBroken,
    }: {
      radius: number;
      shadows: boolean;
      lodDistance: number;
      standing?: readonly WaterfrontProp[];
      onBroken?: (id: number, broken: boolean) => void;
    },
  ) {
    this.onBroken = onBroken;
    const usable = items.filter((item) => models.get(item.kind)?.solid);
    this.items = usable;
    const fixed = standing.filter((prop) => models.get(prop.kind)?.solid);
    const kinds = [...usable, ...fixed].map(({ kind }) => kind);
    const signals = usable.filter((item) => item.signal).length;
    const props = layer(models, false, atlases.props, kinds, signals);
    const pack = layer(models, true, atlases.pack, kinds, 0, this.foliageTime);
    for (const [aspect, name] of Object.entries(SIGNAL_LAMPS)) {
      this.lamps[aspect as SignalAspect] = props.glowIds.get(name);
    }
    this.props = props;
    this.pack = pack;
    for (const { solid, glow } of [props, pack]) {
      solid.castShadow = shadows;
      solid.receiveShadow = shadows;
      this.root.add(solid, glow);
    }
    this.radius = radius;
    this.radiusSq = radius * radius;
    this.lodSq = lodDistance * lodDistance;
    this.farSq = (lodDistance + LOD_HYSTERESIS) ** 2;
    const place = (
      kind: string,
      position: Vector3,
      rotation: Quaternion,
      size: number,
      reachSq: number,
      farModel?: string,
    ): number => {
      const own = PACK_PROP_MODELS.has(kind) ? pack : props;
      const nearGeometry = own.solidIds.get(kind)!;
      const glowGeometry = own.glowIds.get(kind);
      const id = this.placements.length;
      this.placements.push({
        solid: { mesh: own.solid, instance: own.solid.addInstance(nearGeometry) },
        glow:
          glowGeometry === undefined
            ? undefined
            : { mesh: own.glow, instance: own.glow.addInstance(glowGeometry) },
        position,
        rotation,
        size,
        reachSq,
        nearGeometry,
        farGeometry: farModel === undefined ? undefined : own.solidIds.get(farModel),
      });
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
    const feet = new Map<string, FootBox>();
    for (const item of usable) {
      const [x, y] = item.position;
      const { size, tint } = propVariation(item.kind, x, y);
      let foot = feet.get(item.kind);
      if (!foot) {
        foot = footBox(models.get(item.kind)!.solid!);
        feet.set(item.kind, foot);
      }
      const yaw = new Quaternion().setFromAxisAngle(UP, item.heading);
      let height: number;
      if (TILTED.has(item.kind)) {
        const fit = groundFit(groundAt, item.position, item.heading, foot, size);
        height = fit.height;
        yaw.multiply(
          new Quaternion().setFromUnitVectors(
            UP,
            tilt.set(-fit.slopeX, 1, -fit.slopeZ).normalize(),
          ),
        );
      } else {
        height = lowestGround(groundAt, item.position, item.heading, foot, size);
      }
      const id = place(
        item.kind,
        new Vector3(x, height, -y),
        yaw,
        size,
        NEAR_ONLY.has(item.kind) ? this.lodSq : this.radiusSq,
        farModelName(item.kind),
      );
      const { solid, glow } = this.placements[id]!;
      if (tint) solid.mesh.setColorAt(solid.instance, tint);
      if (item.signal && !glow) this.addSignal(id, item.signal);
      this.setGrowth(id, 1);
    }
    for (const {
      kind,
      position: [x, y],
      base,
      heading,
    } of fixed) {
      const yaw = new Quaternion().setFromAxisAngle(UP, heading);
      this.setGrowth(place(kind, new Vector3(x, base, -y), yaw, 1, this.radiusSq), 1);
    }
    this.grid = new PropGrid(usable, groundAt, (index) => this.sizeOf(index));
    for (const { solid, glow } of [props, pack]) {
      solid.computeBoundingSphere();
      glow.computeBoundingSphere();
    }
  }

  sizeOf(id: number): number {
    return this.placements[id]!.size;
  }

  placementPosition(id: number): Vector3 | undefined {
    return this.placements[id]?.position;
  }

  animate(time: number): void {
    this.foliageTime.value = time;
  }

  setMoodGlow(boost: number): void {
    const scalar = Math.max(1, boost);
    for (const layer of [this.props, this.pack]) {
      const mat = layer.glow.material;
      if (mat instanceof MeshBasicMaterial) mat.color.setScalar(scalar);
    }
  }

  isBroken(id: number): boolean {
    return this.broken.has(id);
  }

  busStopMounts(): BusStopMount[] {
    const mounts: BusStopMount[] = [];
    for (let id = 0; id < this.items.length; id++) {
      if (this.items[id]!.kind !== "bus_stop") continue;
      const { position, rotation } = this.placements[id]!;
      mounts.push({ id, position: position.clone(), rotation: rotation.clone() });
    }
    return mounts;
  }

  setBroken(id: number, broken: boolean): void {
    if (broken) this.broken.add(id);
    else this.broken.delete(id);
    this.show(id, this.near[id]! && !broken);
    this.onBroken?.(id, broken);
  }

  cycleSignals(time: number): void {
    const tick = Math.floor(time * SIGNAL_TICKS_PER_SECOND);
    if (tick === this.lastSignalTick) return;
    this.lastSignalTick = tick;
    for (const signal of this.signals) {
      const aspect = signalAspect(time, signal.plan);
      if (aspect === signal.aspect) continue;
      signal.aspect = aspect;
      this.props.glow.setGeometryIdAt(signal.glowId, this.lamps[aspect]!);
    }
  }

  setGrowth(id: number, growth: number): void {
    const { solid, glow, position, rotation, size } = this.placements[id]!;
    this.matrix.compose(position, rotation, this.scale.setScalar(size * growth));
    solid.mesh.setMatrixAt(solid.instance, this.matrix);
    glow?.mesh.setMatrixAt(glow.instance, this.matrix);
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
          const { solid, position, reachSq, nearGeometry, farGeometry } = this.placements[id]!;
          const dx = position.x - camera.x;
          const dz = position.z - camera.z;
          const distanceSq = dx * dx + dz * dz;
          this.near[id] = distanceSq < reachSq;
          this.show(id, this.near[id]! && !this.broken.has(id));
          if (farGeometry === undefined) continue;
          const far = this.far[id] ? distanceSq >= this.lodSq : distanceSq > this.farSq;
          if (far === this.far[id]) continue;
          this.far[id] = far;
          solid.mesh.setGeometryIdAt(solid.instance, far ? farGeometry : nearGeometry);
        }
      }
    }
  }

  dispose(): void {
    for (const mesh of [this.props, this.pack].flatMap(({ solid, glow }) => [solid, glow])) {
      mesh.dispose();
      (mesh.material as Material).dispose();
    }
  }

  private addSignal(id: number, plan: SignalPlan): void {
    const aspect = signalAspect(0, plan);
    const lamp = this.lamps[aspect];
    if (lamp === undefined) return;
    const glowId = this.props.glow.addInstance(lamp);
    this.placements[id]!.glow = { mesh: this.props.glow, instance: glowId };
    this.signals.push({ glowId, plan, aspect });
  }

  private show(id: number, visible: boolean): void {
    if (this.shown[id] === visible) return;
    this.shown[id] = visible;
    const { solid, glow } = this.placements[id]!;
    solid.mesh.setVisibleAt(solid.instance, visible);
    glow?.mesh.setVisibleAt(glow.instance, visible);
  }
}
