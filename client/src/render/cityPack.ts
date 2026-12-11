import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  Float16BufferAttribute,
  Matrix4,
  RedFormat,
  Sphere,
  Vector3,
  type Material,
} from "three";
import {
  CITY_PACK_MAGIC,
  CITY_PACK_VERSION,
  CollisionWorld,
  SCHOOL_LEVEL_ID,
  decodeHeights,
  isStreetPropExcluded,
  type CityData,
  type CityPackQuality,
  type Vec2,
} from "@taxiworld/shared";
import { RoadIndex } from "./buildings/envelope.ts";
import type { WallAdMount } from "./buildings/wallAds.ts";
import { WATER_LIFT, buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { ShutZones } from "./eventLayout.ts";
import { partitionByChunk } from "./groundChunks.ts";
import { groundOcclusionGeometry } from "./groundOcclusion.ts";
import {
  LONDON_LANDMARKS,
  planLandmarks,
  type LandmarkCutout,
  type LandmarkPlan,
  type Restyle,
} from "./landmarks.ts";
import { mainRiver, riverPath, riverTerrainMask, waterExits, type RiverPath } from "./river.ts";
import type { RoadMask } from "./roadSink.ts";
import { SCATTER_KINDS, standOff, type ScatterItem, type ScatterKind } from "./scatter.ts";
import type { SignalPlan } from "./signals.ts";
import {
  blocksGeometry,
  exitRects,
  hazeRings,
  outskirtBlocks,
  rectsGeometry,
  setHaze,
} from "./skyline.ts";
import { inPodiumKeepout, podiumKeepouts } from "../game/podiumLayout.ts";
import { placeStreetLife } from "./streetPlacement.ts";
import { buildTerrainGeometry, createWaterLevel, meshHeight } from "./terrainGeometry.ts";
import { waterfrontProps, type WaterfrontProp } from "./waterfrontProps.ts";
import { setShoreUvs, type ShoreAtlas } from "./shoreField.ts";
import { TRIM_PIECES, type TrimPlacement } from "./buildings/decor/streetTrims.ts";

const TERRAIN_MARGIN = 900;
const LAMP_SPACING = 18;
const PIER_SEED = 6;
const HEADER_ALIGN = 8;
const BUFFER_ALIGN = 4;

export const BATCH_LAYER_NAMES = [
  "terrain",
  "occlusion",
  "areas",
  "grass",
  "bankPaving",
  "banks",
  "kerbs",
  "roads",
  "markings",
  "bridges",
] as const;
export type BatchLayerName = (typeof BATCH_LAYER_NAMES)[number];

export const SINGLE_LAYER_NAMES = ["water", "outerWater", "ramps"] as const;
export type SingleLayerName = (typeof SINGLE_LAYER_NAMES)[number];

const POSITION_SNAP = 1024;
const MAX_U16_VERTS = 65535;

type AttrEncoding = "f32" | "u8" | "u8n" | "i8n";

interface PackedAttrDesc {
  name: string;
  itemSize: number;
  type: AttrEncoding;
  offset: number;
}

interface BuildingChunkDesc {
  minX: number;
  minY: number;
  minZ: number;
  scale: number;
  vertexCount: number;
  indexCount: number;
  indexType: "u16" | "u32";
  bs: [number, number, number, number];
  posOffset: number;
  normOffset: number;
  colOffset: number;
  uvOffset: number;
  facadeIdxBits: 8 | 16;
  facadeIdxOffset: number;
  surfOffset: number;
  pavOffset?: number;
  hazeOffset?: number;
  idxOffset: number;
}

interface GenericGeometryDesc {
  vertexCount: number;
  indexCount: number;
  indexType: "u16" | "u32";
  bs: [number, number, number, number];
  idxOffset: number;
  attrs: PackedAttrDesc[];
  groups?: { start: number; count: number; materialIndex: number }[];
}

interface PackHeader {
  cityId: string;
  cityHash: string;
  quality: CityPackQuality;
  facadePalette: [number, number][];
  buildings: BuildingChunkDesc[];
  outskirts: BuildingChunkDesc[];
  batches: Partial<Record<BatchLayerName, GenericGeometryDesc[]>>;
  singles: Partial<Record<SingleLayerName, GenericGeometryDesc>>;
  riverMask?: {
    cols: number;
    rows: number;
    origin: number[];
    size: number[];
    offset: number;
    length: number;
  };
  roadMask?: {
    cols: number;
    rows: number;
    origin: [number, number];
    cell: number;
    offset: number;
  };
  shore: { cols: number; rows: number; offset: number };
  riverPath: RiverPath;
  plan: {
    models: LandmarkPlan["models"];
    hidden: number[];
    restyled: [number, Restyle][];
    cutouts: LandmarkCutout[];
  };
  drawnTops: [number, number][];
  wallAdMounts: [number, WallAdMount][];
  streetCount: number;
  streetKindOffset: number;
  streetNumsOffset: number;
  streetSignalIdxOffset: number;
  waterfrontLampCount: number;
  waterfrontLampKindOffset: number;
  waterfrontLampNumsOffset: number;
  waterfrontLampSignalIdxOffset: number;
  signals: SignalPlan[];
  waterfrontStanding: WaterfrontProp[];
  trims: { count: number; numsOffset: number; metaOffset: number };
}

export interface PackedBuildingChunk {
  minX: number;
  minY: number;
  minZ: number;
  scale: number;
  geometry: BufferGeometry;
}

export interface BakedCityPack {
  cityId: string;
  cityHash: string;
  quality: CityPackQuality;
  buildingChunks: PackedBuildingChunk[];
  outskirtsChunks: PackedBuildingChunk[];
  batches: Partial<Record<BatchLayerName, BufferGeometry[]>>;
  singles: Partial<Record<SingleLayerName, BufferGeometry>>;
  riverMask:
    { data: Uint8Array; cols: number; rows: number; origin: number[]; size: number[] } | undefined;
  roadMask: RoadMask | undefined;
  shore: ShoreAtlas;
  riverPath: RiverPath;
  plan: LandmarkPlan;
  drawnTops: ReadonlyMap<number, number>;
  wallAdMounts: ReadonlyMap<number, WallAdMount>;
  streetItems: ScatterItem[];
  waterfrontLamps: ScatterItem[];
  waterfrontStanding: WaterfrontProp[];
  trims: TrimPlacement[];
}

const TRIM_NUMS = 7;
const COLOR_BITS = 24;

class BinaryArena {
  private readonly chunks: Uint8Array[] = [];
  private offset = 0;

  append(bytes: Uint8Array): number {
    const pad = (BUFFER_ALIGN - (this.offset % BUFFER_ALIGN)) % BUFFER_ALIGN;
    if (pad > 0) {
      this.chunks.push(new Uint8Array(pad));
      this.offset += pad;
    }
    const start = this.offset;
    this.chunks.push(bytes);
    this.offset += bytes.byteLength;
    return start;
  }

  appendTyped(array: ArrayBufferView): number {
    return this.append(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.offset);
    let pos = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, pos);
      pos += chunk.byteLength;
    }
    return out;
  }
}

const SCATTER_KIND_INDEX = new Map<string, number>(
  SCATTER_KINDS.map((kind, index) => [kind, index]),
);

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value * 255)));
}

function clampSByte(value: number): number {
  return Math.max(-127, Math.min(127, Math.round(value * 127)));
}

function sphereOf(geometry: BufferGeometry): [number, number, number, number] {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const sphere = geometry.boundingSphere;
  if (!sphere) return [0, 0, 0, 0];
  return [sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius];
}

function packFacetedRange(
  chunk: BufferGeometry,
  startDraw: number,
  endDraw: number,
  arena: BinaryArena,
  facadePalette: [number, number][],
  facadeMap: Map<string, number>,
  out: BuildingChunkDesc[],
): void {
  const pos = chunk.getAttribute("position").array as Float32Array;
  const norm = chunk.getAttribute("normal").array as Float32Array;
  const col = chunk.getAttribute("color").array as Float32Array;
  const uv = chunk.getAttribute("uv").array as Float32Array;
  const fac = chunk.getAttribute("facade").array as Float32Array;
  const surf = chunk.getAttribute("wallSurface").array as Float32Array;
  const pavAttr = chunk.getAttribute("pavement") as BufferAttribute | undefined;
  const hazeAttr = chunk.getAttribute("haze") as BufferAttribute | undefined;
  const pav = pavAttr?.array as Float32Array | undefined;
  const haze = hazeAttr?.array as Float32Array | undefined;
  const srcIdx = chunk.getIndex()?.array;
  const drawCount = endDraw - startDraw;
  if (drawCount <= 0) return;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let d = startDraw; d < endDraw; d++) {
    const vIdx = srcIdx ? srcIdx[d]! : d;
    const x = pos[vIdx * 3]!;
    const y = pos[vIdx * 3 + 1]!;
    const z = pos[vIdx * 3 + 2]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const scale = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6);

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  let radiusSq = 0;
  for (let d = startDraw; d < endDraw; d++) {
    const vIdx = srcIdx ? srcIdx[d]! : d;
    const dx = pos[vIdx * 3]! - cx;
    const dy = pos[vIdx * 3 + 1]! - cy;
    const dz = pos[vIdx * 3 + 2]! - cz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq > radiusSq) radiusSq = dSq;
  }
  const bs: [number, number, number, number] = [
    (cx - minX) / scale,
    (cy - minY) / scale,
    (cz - minZ) / scale,
    Math.sqrt(radiusSq) / scale + 1e-3,
  ];

  const dedup = new Map<string, number>();
  const indices = new Uint16Array(drawCount);
  const qPos: number[] = [];
  const qNorm: number[] = [];
  const qCol: number[] = [];
  const qUv: number[] = [];
  const qFacIdx: number[] = [];
  const qSurf: number[] = [];
  const qPav: number[] = [];
  const qHaze: number[] = [];

  let unique = 0;
  for (let d = startDraw; d < endDraw; d++) {
    const i = srcIdx ? srcIdx[d]! : d;
    const px = Math.max(0, Math.min(65535, Math.round(((pos[i * 3]! - minX) / scale) * 65535)));
    const py = Math.max(0, Math.min(65535, Math.round(((pos[i * 3 + 1]! - minY) / scale) * 65535)));
    const pz = Math.max(0, Math.min(65535, Math.round(((pos[i * 3 + 2]! - minZ) / scale) * 65535)));
    const nx = clampSByte(norm[i * 3]!);
    const ny = clampSByte(norm[i * 3 + 1]!);
    const nz = clampSByte(norm[i * 3 + 2]!);
    const cr = clampByte(col[i * 3]!);
    const cg = clampByte(col[i * 3 + 1]!);
    const cb = clampByte(col[i * 3 + 2]!);
    const u = uv[i * 2]!;
    const v = uv[i * 2 + 1]!;
    const fx = fac[i * 2]!;
    const fy = fac[i * 2 + 1]!;
    const ws = Math.max(0, Math.min(255, Math.round(surf[i]!)));
    const pv = pav ? DataUtils.toHalfFloat(pav[i]!) : 0;
    const hz = haze ? clampByte(haze[i]!) : 0;

    const fKey = `${fx},${fy}`;
    let fIdx = facadeMap.get(fKey);
    if (fIdx === undefined) {
      fIdx = facadePalette.length;
      facadePalette.push([fx, fy]);
      facadeMap.set(fKey, fIdx);
    }

    const tail = pav ? pv : hz;
    const vKey = `${px},${py},${pz}|${nx},${ny},${nz}|${cr},${cg},${cb}|${u},${v}|${fIdx}|${ws}|${tail}`;
    let id = dedup.get(vKey);
    if (id === undefined) {
      if (unique >= MAX_U16_VERTS && drawCount >= 6) {
        const triCount = Math.floor(drawCount / 3);
        const midDraw = startDraw + Math.floor(triCount / 2) * 3;
        packFacetedRange(chunk, startDraw, midDraw, arena, facadePalette, facadeMap, out);
        packFacetedRange(chunk, midDraw, endDraw, arena, facadePalette, facadeMap, out);
        return;
      }
      id = unique++;
      dedup.set(vKey, id);
      qPos.push(px, py, pz);
      qNorm.push(nx, ny, nz);
      qCol.push(cr, cg, cb);
      qUv.push(u, v);
      qFacIdx.push(fIdx);
      qSurf.push(ws);
      if (pav) qPav.push(pv);
      if (haze) qHaze.push(hz);
    }
    indices[d - startDraw] = id;
  }

  const facadeIdxBits: 8 | 16 = facadePalette.length <= 255 ? 8 : 16;
  out.push({
    minX,
    minY,
    minZ,
    scale,
    vertexCount: unique,
    indexCount: drawCount,
    indexType: "u16",
    bs,
    posOffset: arena.appendTyped(new Uint16Array(qPos)),
    normOffset: arena.appendTyped(new Int8Array(qNorm)),
    colOffset: arena.appendTyped(new Uint8Array(qCol)),
    uvOffset: arena.appendTyped(new Float32Array(qUv)),
    facadeIdxBits,
    facadeIdxOffset: arena.appendTyped(
      facadeIdxBits === 8 ? new Uint8Array(qFacIdx) : new Uint16Array(qFacIdx),
    ),
    surfOffset: arena.appendTyped(new Uint8Array(qSurf)),
    ...(pav && { pavOffset: arena.appendTyped(new Uint16Array(qPav)) }),
    ...(haze && { hazeOffset: arena.appendTyped(new Uint8Array(qHaze)) }),
    idxOffset: arena.appendTyped(indices),
  });
}

function packFacetedChunks(
  chunk: BufferGeometry,
  arena: BinaryArena,
  facadePalette: [number, number][],
  facadeMap: Map<string, number>,
): BuildingChunkDesc[] {
  const srcIdx = chunk.getIndex();
  const drawCount = srcIdx ? srcIdx.count : chunk.getAttribute("position").count;
  const out: BuildingChunkDesc[] = [];
  packFacetedRange(chunk, 0, drawCount, arena, facadePalette, facadeMap, out);
  return out;
}

function packGenericGeometry(geometry: BufferGeometry, arena: BinaryArena): GenericGeometryDesc {
  const vertexCount = geometry.getAttribute("position").count;
  const index = geometry.getIndex();
  const indexCount = index ? index.count : 0;
  const indexType: "u16" | "u32" = vertexCount <= 65535 ? "u16" : "u32";
  let idxOffset = 0;
  if (index) {
    const raw = index.array;
    const typed =
      indexType === "u16"
        ? raw instanceof Uint16Array
          ? raw
          : new Uint16Array(raw)
        : raw instanceof Uint32Array
          ? raw
          : new Uint32Array(raw);
    idxOffset = arena.appendTyped(typed);
  }

  const attrs: PackedAttrDesc[] = [];
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const { itemSize, array } = attr as BufferAttribute;
    if (name === "color" && array instanceof Float32Array) {
      const packed = new Uint8Array(array.length);
      for (let i = 0; i < array.length; i++) packed[i] = clampByte(array[i]!);
      attrs.push({ name, itemSize, type: "u8n", offset: arena.appendTyped(packed) });
    } else if (name === "normal" && array instanceof Float32Array) {
      const packed = new Int8Array(array.length);
      for (let i = 0; i < array.length; i++) packed[i] = clampSByte(array[i]!);
      attrs.push({ name, itemSize, type: "i8n", offset: arena.appendTyped(packed) });
    } else if (name === "haze" && array instanceof Float32Array) {
      const packed = new Uint8Array(array.length);
      for (let i = 0; i < array.length; i++) packed[i] = clampByte(array[i]!);
      attrs.push({ name, itemSize, type: "u8n", offset: arena.appendTyped(packed) });
    } else if (name === "wallSurface" && array instanceof Float32Array) {
      const packed = new Uint8Array(array.length);
      for (let i = 0; i < array.length; i++) {
        packed[i] = Math.max(0, Math.min(255, Math.round(array[i]!)));
      }
      attrs.push({ name, itemSize, type: "u8", offset: arena.appendTyped(packed) });
    } else if (name === "position" && array instanceof Float32Array) {
      const snapped = new Float32Array(array.length);
      for (let i = 0; i < array.length; i++) {
        snapped[i] = Math.round(array[i]! * POSITION_SNAP) / POSITION_SNAP;
      }
      attrs.push({ name, itemSize, type: "f32", offset: arena.appendTyped(snapped) });
    } else if (array instanceof Uint8Array) {
      attrs.push({
        name,
        itemSize,
        type: attr.normalized ? "u8n" : "u8",
        offset: arena.appendTyped(array),
      });
    } else {
      const f32 = array instanceof Float32Array ? array : new Float32Array(array);
      attrs.push({ name, itemSize, type: "f32", offset: arena.appendTyped(f32) });
    }
  }

  const groups =
    geometry.groups.length > 0
      ? geometry.groups.map((g) => ({
          start: g.start,
          count: g.count,
          materialIndex: g.materialIndex ?? 0,
        }))
      : undefined;

  return {
    vertexCount,
    indexCount,
    indexType,
    bs: sphereOf(geometry),
    idxOffset,
    attrs,
    ...(groups ? { groups } : {}),
  };
}

function packBatchLayer(
  geometry: BufferGeometry | undefined,
  arena: BinaryArena,
): GenericGeometryDesc[] | undefined {
  if (!geometry) return undefined;
  const partition = partitionByChunk(geometry);
  geometry.dispose();
  if (partition.count === 0) return undefined;
  const list: GenericGeometryDesc[] = [];
  for (const chunk of partition.chunks()) {
    list.push(packGenericGeometry(chunk.geometry, arena));
    chunk.geometry.dispose();
  }
  return list;
}

function packScatterItems(
  items: readonly ScatterItem[],
  arena: BinaryArena,
  signals: SignalPlan[],
): { count: number; kindOffset: number; numsOffset: number; signalIdxOffset: number } {
  const count = items.length;
  const kinds = new Uint8Array(count);
  const nums = new Float32Array(count * 3);
  const sigIdx = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const item = items[i]!;
    const k = SCATTER_KIND_INDEX.get(item.kind);
    if (k === undefined) throw new Error(`Unknown scatter kind: ${item.kind}`);
    kinds[i] = k;
    nums[i * 3] = item.position[0];
    nums[i * 3 + 1] = item.position[1];
    nums[i * 3 + 2] = item.heading;
    if (item.signal) {
      sigIdx[i] = signals.length;
      signals.push(item.signal);
    } else {
      sigIdx[i] = -1;
    }
  }
  return {
    count,
    kindOffset: arena.appendTyped(kinds),
    numsOffset: arena.appendTyped(nums),
    signalIdxOffset: arena.appendTyped(sigIdx),
  };
}

/**
 * Serializes all event-invariant static geometry, partitioned ground chunks,
 * landmark plans, river data, and street-life placements into a binary pack.
 */
export function bakeCityPack(
  city: CityData,
  quality: CityPackQuality,
  cityHash: string,
): Uint8Array {
  const settings = CITY_QUALITY[quality];
  const world = new CollisionWorld(city);
  const heights = decodeHeights(city.terrain.heights);
  const grid = city.terrain;
  const waterLevel = createWaterLevel(grid, heights, city.areas, grid.waterLevel);
  const surface: CitySurface = {
    waterfront: world.waterfront,
    surfaceHeight: (x, y) => meshHeight(grid, heights, x, y),
    terrainHeight: (x, y) => world.terrainHeight(x, y),
    deckHeight: (x, y) => world.deckHeight(x, y),
    waterLevel,
  };
  const plan = planLandmarks(city, LONDON_LANDMARKS, surface.surfaceHeight);
  const geometry = buildCityGeometry(city, surface, {
    hidden: plan.hidden,
    restyled: plan.restyled,
    cutouts: plan.cutouts,
    detail: settings.detail,
  });

  const river = mainRiver(city.areas);
  const riverEdges = river ? waterExits(river.polygon, city.bounds) : [];
  const maskInfo =
    river && geometry.banks ? riverTerrainMask(river.polygon, city.bounds, true) : undefined;
  const terrain = buildTerrainGeometry(
    grid,
    heights,
    city.areas.filter((area) => area.kind === "water"),
    [...hazeRings(settings.outskirts), TERRAIN_MARGIN],
  );
  setHaze(terrain, city.bounds, settings.outskirts);

  const occlusion = groundOcclusionGeometry(
    city.buildings.filter((_, index) => !geometry.skippedBuildings.has(index)),
    surface.surfaceHeight,
    quality === "desktop" ? "full" : "simple",
  );

  const exits = exitRects(riverEdges, city.bounds, settings.outskirts);
  const outerWater = rectsGeometry(exits, grid.waterLevel + WATER_LIFT);
  const outskirts = blocksGeometry(
    outskirtBlocks(city.bounds, settings.outskirts, exits),
    surface.surfaceHeight,
    settings.outskirtRoofs,
  );
  if (outskirts) setHaze(outskirts, city.bounds, settings.outskirts);

  const dressed = city.id !== SCHOOL_LEVEL_ID;
  const shut = new ShutZones([]);
  const podiumZones = podiumKeepouts(city);
  const items = placeStreetLife(city, plan, world, shut, geometry, settings.density, dressed);
  const streetGround = { height: 0, gx: 0, gy: 0 };
  const streetHeight = (x: number, y: number) =>
    world.waterfront?.sample(x, y, streetGround)
      ? streetGround.height
      : surface.surfaceHeight(x, y);
  const roads = new RoadIndex(city.roads);
  const rawWaterfront = waterfrontProps(geometry.parapetRuns, {
    lampSpacing: LAMP_SPACING,
    density: settings.density,
    piers: settings.piers,
    waterLevel: (river ? surface.waterLevel(river.polygon) : grid.waterLevel) + WATER_LIFT,
    seed: PIER_SEED,
    river: river?.polygon ?? [],
    groundAt: streetHeight,
    blocked: (x, y) =>
      roads.near(x, y, standOff("lamp_post")) ||
      world.insideBuilding(x, y) ||
      inPodiumKeepout(x, y, 0.5, podiumZones),
    streetLamps: items.filter(({ kind }) => kind === "lamp_post").map(({ position }) => position),
  });
  const streetExcludes = city.streetProps?.exclude ?? [];
  const lamps =
    streetExcludes.length === 0
      ? rawWaterfront.lamps
      : rawWaterfront.lamps.filter((lamp) => !isStreetPropExcluded(lamp, streetExcludes));
  const standing = rawWaterfront.standing;

  const arena = new BinaryArena();
  const facadePalette: [number, number][] = [];
  const facadeMap = new Map<string, number>();

  const buildings = geometry.buildingChunks.flatMap((chunk) => {
    const descs = packFacetedChunks(chunk, arena, facadePalette, facadeMap);
    chunk.dispose();
    return descs;
  });

  const packedOutskirts = outskirts
    ? packFacetedChunks(outskirts, arena, facadePalette, facadeMap)
    : [];
  outskirts?.dispose();

  const batches: Partial<Record<BatchLayerName, GenericGeometryDesc[]>> = {};
  const setBatch = (name: BatchLayerName, src: BufferGeometry | undefined) => {
    const packed = packBatchLayer(src, arena);
    if (packed) batches[name] = packed;
  };
  setBatch("terrain", terrain);
  setBatch("occlusion", occlusion);
  setBatch("areas", geometry.areas);
  setBatch("grass", geometry.grass);
  setBatch("bankPaving", geometry.bankPaving);
  setBatch("banks", geometry.banks);
  setBatch("kerbs", geometry.kerbs);
  setBatch("roads", geometry.roads);
  setBatch("markings", geometry.markings);
  setBatch("bridges", geometry.bridges);

  const singles: Partial<Record<SingleLayerName, GenericGeometryDesc>> = {};
  const setSingle = (name: SingleLayerName, src: BufferGeometry | undefined) => {
    if (!src) return;
    singles[name] = packGenericGeometry(src, arena);
    src.dispose();
  };
  setSingle("water", geometry.water);
  if (outerWater) setShoreUvs(outerWater, geometry.shore);
  setSingle("outerWater", outerWater);
  setSingle("ramps", geometry.ramps);

  let riverMaskHeader: PackHeader["riverMask"];
  if (maskInfo) {
    const img = maskInfo.texture.image as { data: Uint8Array; width: number; height: number };
    riverMaskHeader = {
      cols: img.width,
      rows: img.height,
      origin: maskInfo.origin,
      size: maskInfo.size,
      offset: arena.appendTyped(img.data),
      length: img.data.byteLength,
    };
    maskInfo.texture.dispose();
  }

  const roadMask = geometry.roadMask && {
    cols: geometry.roadMask.cols,
    rows: geometry.roadMask.rows,
    origin: geometry.roadMask.origin,
    cell: geometry.roadMask.cell,
    offset: arena.appendTyped(geometry.roadMask.data),
  };

  const signals: SignalPlan[] = [];
  const streetPacked = packScatterItems(items, arena, signals);
  const lampsPacked = packScatterItems(lamps, arena, signals);

  const header: PackHeader = {
    cityId: city.id,
    cityHash,
    quality,
    facadePalette,
    buildings,
    outskirts: packedOutskirts,
    batches,
    singles,
    ...(riverMaskHeader && { riverMask: riverMaskHeader }),
    ...(roadMask && { roadMask }),
    shore: {
      cols: geometry.shore.cols,
      rows: geometry.shore.rows,
      offset: arena.appendTyped(geometry.shore.data),
    },
    riverPath: river ? riverPath(river.polygon, city.bounds) : { points: [], halfWidths: [] },
    plan: {
      models: plan.models,
      hidden: [...plan.hidden],
      restyled: [...plan.restyled],
      cutouts: plan.cutouts,
    },
    drawnTops: [...geometry.drawnTops],
    wallAdMounts: [...geometry.wallAdMounts],
    streetCount: streetPacked.count,
    streetKindOffset: streetPacked.kindOffset,
    streetNumsOffset: streetPacked.numsOffset,
    streetSignalIdxOffset: streetPacked.signalIdxOffset,
    waterfrontLampCount: lampsPacked.count,
    waterfrontLampKindOffset: lampsPacked.kindOffset,
    waterfrontLampNumsOffset: lampsPacked.numsOffset,
    waterfrontLampSignalIdxOffset: lampsPacked.signalIdxOffset,
    signals,
    waterfrontStanding: standing,
    trims: packTrims(geometry.trims, arena),
  };

  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const rawPrefix = 12 + headerBytes.byteLength;
  const alignedPrefix = Math.ceil(rawPrefix / HEADER_ALIGN) * HEADER_ALIGN;
  const payload = arena.toUint8Array();
  const output = new Uint8Array(alignedPrefix + payload.byteLength);
  const view = new DataView(output.buffer);
  view.setUint32(0, CITY_PACK_MAGIC, true);
  view.setUint32(4, CITY_PACK_VERSION, true);
  view.setUint32(8, headerBytes.byteLength, true);
  output.set(headerBytes, 12);
  output.set(payload, alignedPrefix);
  return output;
}

function unpackGenericGeometry(
  desc: GenericGeometryDesc,
  buffer: ArrayBuffer,
  baseOffset: number,
): BufferGeometry {
  const geometry = new BufferGeometry();
  const n = desc.vertexCount;
  for (const attr of desc.attrs) {
    const start = baseOffset + attr.offset;
    const len = n * attr.itemSize;
    switch (attr.type) {
      case "f32":
        geometry.setAttribute(
          attr.name,
          new BufferAttribute(new Float32Array(buffer, start, len), attr.itemSize),
        );
        break;
      case "u8":
        geometry.setAttribute(
          attr.name,
          new BufferAttribute(new Uint8Array(buffer, start, len), attr.itemSize, false),
        );
        break;
      case "u8n":
        geometry.setAttribute(
          attr.name,
          new BufferAttribute(new Uint8Array(buffer, start, len), attr.itemSize, true),
        );
        break;
      case "i8n":
        geometry.setAttribute(
          attr.name,
          new BufferAttribute(new Int8Array(buffer, start, len), attr.itemSize, true),
        );
        break;
    }
  }
  if (desc.indexCount > 0) {
    const start = baseOffset + desc.idxOffset;
    const idxArray =
      desc.indexType === "u16"
        ? new Uint16Array(buffer, start, desc.indexCount)
        : new Uint32Array(buffer, start, desc.indexCount);
    geometry.setIndex(new BufferAttribute(idxArray, 1));
  }
  for (const group of desc.groups ?? []) {
    geometry.addGroup(group.start, group.count, group.materialIndex);
  }
  geometry.boundingSphere = new Sphere(new Vector3(desc.bs[0], desc.bs[1], desc.bs[2]), desc.bs[3]);
  return geometry;
}

function unpackBuildingChunk(
  desc: BuildingChunkDesc,
  facadePalette: readonly [number, number][],
  buffer: ArrayBuffer,
  baseOffset: number,
): PackedBuildingChunk {
  const geometry = new BufferGeometry();
  const v = desc.vertexCount;

  geometry.setAttribute(
    "position",
    new BufferAttribute(new Uint16Array(buffer, baseOffset + desc.posOffset, v * 3), 3, true),
  );
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Int8Array(buffer, baseOffset + desc.normOffset, v * 3), 3, true),
  );
  geometry.setAttribute(
    "color",
    new BufferAttribute(new Uint8Array(buffer, baseOffset + desc.colOffset, v * 3), 3, true),
  );
  geometry.setAttribute(
    "uv",
    new BufferAttribute(new Float32Array(buffer, baseOffset + desc.uvOffset, v * 2), 2),
  );
  geometry.setAttribute(
    "wallSurface",
    new BufferAttribute(new Uint8Array(buffer, baseOffset + desc.surfOffset, v), 1, false),
  );
  if (desc.pavOffset !== undefined) {
    geometry.setAttribute(
      "pavement",
      new Float16BufferAttribute(new Uint16Array(buffer, baseOffset + desc.pavOffset, v), 1),
    );
  }
  if (desc.hazeOffset !== undefined) {
    geometry.setAttribute(
      "haze",
      new BufferAttribute(new Uint8Array(buffer, baseOffset + desc.hazeOffset, v), 1, true),
    );
  }

  const facIndices =
    desc.facadeIdxBits === 8
      ? new Uint8Array(buffer, baseOffset + desc.facadeIdxOffset, v)
      : new Uint16Array(buffer, baseOffset + desc.facadeIdxOffset, v);
  const facadeAttr = new Float32Array(v * 2);
  for (let i = 0; i < v; i++) {
    const pair = facadePalette[facIndices[i]!]!;
    facadeAttr[i * 2] = pair[0];
    facadeAttr[i * 2 + 1] = pair[1];
  }
  geometry.setAttribute("facade", new BufferAttribute(facadeAttr, 2));

  const idxStart = baseOffset + desc.idxOffset;
  const idxArray =
    desc.indexType === "u16"
      ? new Uint16Array(buffer, idxStart, desc.indexCount)
      : new Uint32Array(buffer, idxStart, desc.indexCount);
  geometry.setIndex(new BufferAttribute(idxArray, 1));
  geometry.boundingSphere = new Sphere(new Vector3(desc.bs[0], desc.bs[1], desc.bs[2]), desc.bs[3]);

  return {
    minX: desc.minX,
    minY: desc.minY,
    minZ: desc.minZ,
    scale: desc.scale,
    geometry,
  };
}

function unpackScatterItems(
  count: number,
  kindOffset: number,
  numsOffset: number,
  signalIdxOffset: number,
  signals: readonly SignalPlan[],
  buffer: ArrayBuffer,
  baseOffset: number,
): ScatterItem[] {
  const kinds = new Uint8Array(buffer, baseOffset + kindOffset, count);
  const nums = new Float32Array(buffer, baseOffset + numsOffset, count * 3);
  const sigIdx = new Int16Array(buffer, baseOffset + signalIdxOffset, count);
  const items: ScatterItem[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const kind = SCATTER_KINDS[kinds[i]!] as ScatterKind;
    const position: Vec2 = [nums[i * 3]!, nums[i * 3 + 1]!];
    const heading = nums[i * 3 + 2]!;
    const si = sigIdx[i]!;
    items[i] =
      si >= 0 ? { kind, position, heading, signal: signals[si]! } : { kind, position, heading };
  }
  return items;
}

/**
 * Unpacks a binary `.twcity` buffer into zero-copy Three.js BufferGeometries and metadata.
 */
export function unpackCityPack(buffer: ArrayBuffer): BakedCityPack {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== CITY_PACK_MAGIC) throw new Error(`Invalid city pack magic: ${magic.toString(16)}`);
  const version = view.getUint32(4, true);
  if (version !== CITY_PACK_VERSION) throw new Error(`Unsupported city pack version: ${version}`);
  const headerLength = view.getUint32(8, true);
  const header = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 12, headerLength)),
  ) as PackHeader;
  const baseOffset = Math.ceil((12 + headerLength) / HEADER_ALIGN) * HEADER_ALIGN;

  const buildingChunks = header.buildings.map((desc) =>
    unpackBuildingChunk(desc, header.facadePalette, buffer, baseOffset),
  );
  const outskirtsChunks = header.outskirts.map((desc) =>
    unpackBuildingChunk(desc, header.facadePalette, buffer, baseOffset),
  );

  const batches: Partial<Record<BatchLayerName, BufferGeometry[]>> = {};
  for (const name of BATCH_LAYER_NAMES) {
    const list = header.batches[name];
    if (list) batches[name] = list.map((desc) => unpackGenericGeometry(desc, buffer, baseOffset));
  }

  const singles: Partial<Record<SingleLayerName, BufferGeometry>> = {};
  for (const name of SINGLE_LAYER_NAMES) {
    const desc = header.singles[name];
    if (desc) singles[name] = unpackGenericGeometry(desc, buffer, baseOffset);
  }

  const riverMask = header.riverMask
    ? {
        data: new Uint8Array(buffer, baseOffset + header.riverMask.offset, header.riverMask.length),
        cols: header.riverMask.cols,
        rows: header.riverMask.rows,
        origin: header.riverMask.origin,
        size: header.riverMask.size,
      }
    : undefined;
  const roadMask = header.roadMask && {
    data: new Uint8Array(
      buffer,
      baseOffset + header.roadMask.offset,
      header.roadMask.cols * header.roadMask.rows,
    ),
    cols: header.roadMask.cols,
    rows: header.roadMask.rows,
    origin: header.roadMask.origin,
    cell: header.roadMask.cell,
  };

  return {
    cityId: header.cityId,
    cityHash: header.cityHash,
    quality: header.quality,
    buildingChunks,
    outskirtsChunks,
    batches,
    singles,
    riverMask,
    roadMask,
    shore: {
      data: new Uint8Array(
        buffer,
        baseOffset + header.shore.offset,
        header.shore.cols * header.shore.rows,
      ),
      cols: header.shore.cols,
      rows: header.shore.rows,
    },
    riverPath: header.riverPath,
    plan: {
      models: header.plan.models,
      hidden: new Set(header.plan.hidden),
      restyled: new Map(header.plan.restyled),
      cutouts: header.plan.cutouts,
    },
    drawnTops: new Map(header.drawnTops),
    wallAdMounts: new Map(header.wallAdMounts),
    streetItems: unpackScatterItems(
      header.streetCount,
      header.streetKindOffset,
      header.streetNumsOffset,
      header.streetSignalIdxOffset,
      header.signals,
      buffer,
      baseOffset,
    ),
    waterfrontLamps: unpackScatterItems(
      header.waterfrontLampCount,
      header.waterfrontLampKindOffset,
      header.waterfrontLampNumsOffset,
      header.waterfrontLampSignalIdxOffset,
      header.signals,
      buffer,
      baseOffset,
    ),
    waterfrontStanding: header.waterfrontStanding,
    trims: unpackTrims(header.trims, buffer, baseOffset),
  };
}

function packTrims(trims: readonly TrimPlacement[], arena: BinaryArena): PackHeader["trims"] {
  const nums = new Float32Array(trims.length * TRIM_NUMS);
  const meta = new Uint32Array(trims.length);
  trims.forEach(({ piece, x, y, h, yaw, scale, color }, i) => {
    nums.set([x, y, h, yaw, ...scale], i * TRIM_NUMS);
    meta[i] = TRIM_PIECES.indexOf(piece) * 2 ** COLOR_BITS + color;
  });
  return {
    count: trims.length,
    numsOffset: arena.appendTyped(nums),
    metaOffset: arena.appendTyped(meta),
  };
}

function unpackTrims(
  { count, numsOffset, metaOffset }: PackHeader["trims"],
  buffer: ArrayBuffer,
  baseOffset: number,
): TrimPlacement[] {
  const nums = new Float32Array(buffer, baseOffset + numsOffset, count * TRIM_NUMS);
  const meta = new Uint32Array(buffer, baseOffset + metaOffset, count);
  return Array.from({ length: count }, (_, i) => {
    const [x, y, h, yaw, out, up, along] = nums.subarray(i * TRIM_NUMS, (i + 1) * TRIM_NUMS);
    return {
      piece: TRIM_PIECES[Math.floor(meta[i]! / 2 ** COLOR_BITS)]!,
      x: x!,
      y: y!,
      h: h!,
      yaw: yaw!,
      scale: [out!, up!, along!],
      color: meta[i]! % 2 ** COLOR_BITS,
    };
  });
}

/**
 * Reconstructs a BatchedMesh directly from pre-partitioned BufferGeometries without re-partitioning.
 */
export function buildBatchedLayer(
  chunks: readonly BufferGeometry[],
  material: Material,
): BatchedMesh {
  let vertices = 0;
  let indices = 0;
  for (const chunk of chunks) {
    vertices += chunk.getAttribute("position").count;
    indices += chunk.index ? chunk.index.count : 0;
  }
  const batch = new BatchedMesh(
    Math.max(1, chunks.length),
    Math.max(3, vertices),
    indices,
    material,
  );
  batch.sortObjects = false;
  for (const geometry of chunks) {
    batch.addInstance(batch.addGeometry(geometry));
    geometry.dispose();
  }
  return batch;
}

export interface TransformedChunk {
  geometry: BufferGeometry;
  minX?: number;
  minY?: number;
  minZ?: number;
  scale?: number;
}

/**
 * Packs pre-built chunks (with optional per-chunk scale/translation) into one BatchedMesh,
 * preserving Float16 attributes such as `pavement` on unpacked building geometry.
 */
export function buildTransformedBatchedLayer(
  chunks: readonly TransformedChunk[],
  material: Material,
): BatchedMesh {
  let vertices = 0;
  let indices = 0;
  for (const { geometry } of chunks) {
    vertices += geometry.getAttribute("position").count;
    indices += geometry.index ? geometry.index.count : 0;
  }
  const batch = new BatchedMesh(
    Math.max(1, chunks.length),
    Math.max(3, vertices),
    indices,
    material,
  );
  batch.sortObjects = false;
  const matrix = new Matrix4();
  let checkedFloat16 = false;
  for (const { geometry, minX = 0, minY = 0, minZ = 0, scale = 1 } of chunks) {
    const geoId = batch.addGeometry(geometry);
    if (!checkedFloat16) {
      checkedFloat16 = true;
      const sourcePav = geometry.getAttribute("pavement") as
        (BufferAttribute & { isFloat16BufferAttribute?: boolean }) | undefined;
      const batchPav = batch.geometry.getAttribute("pavement");
      if (sourcePav?.isFloat16BufferAttribute && batchPav?.array instanceof Uint16Array) {
        batch.geometry.setAttribute(
          "pavement",
          new Float16BufferAttribute(batchPav.array, batchPav.itemSize),
        );
      }
    }
    const instId = batch.addInstance(geoId);
    if (scale !== 1 || minX !== 0 || minY !== 0 || minZ !== 0) {
      matrix.makeScale(scale, scale, scale).setPosition(minX, minY, minZ);
      batch.setMatrixAt(instId, matrix);
    }
    geometry.dispose();
  }
  batch.computeBoundingSphere();
  return batch;
}

/**
 * Wraps unpacked river terrain mask bytes into a WebGL DataTexture.
 */
export function riverMaskTexture(mask: NonNullable<BakedCityPack["riverMask"]>): {
  texture: DataTexture;
  origin: number[];
  size: number[];
} {
  const texture = new DataTexture(mask.data, mask.cols, mask.rows, RedFormat);
  texture.needsUpdate = true;
  return { texture, origin: mask.origin, size: mask.size };
}
