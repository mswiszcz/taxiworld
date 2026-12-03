import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Matrix4,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
  Vector3,
  type ExtrudeGeometryOptions,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BRIDGE,
  bridgeSpans,
  pointInPolygon,
  type Area,
  type BridgeSpan,
  type BridgeStation,
  type Building,
  type CityData,
  type RampProp,
  type Road,
  type RoadKind,
  type Vec2,
} from "@taxiworld/shared";
import {
  SpatialGrid,
  dedupe,
  direction,
  distanceToSegment,
  hash2,
  longestEdgeAngle,
  miterNormal,
  offsetEdges,
  ringCentroid,
  signedArea,
} from "./cityMath.ts";
import {
  ATLAS_ROWS,
  KIND_SURFACE,
  NO_ATLAS,
  WALL_SURFACE,
  encodeBlankLine,
  facadeStyle,
  groundRow,
  roofSurface,
  type FacadeStyle,
  type WallSurface,
} from "./facades.ts";
import {
  BAY_METRES,
  FLOOR_METRES,
  GOTHIC_STOREY_METRES,
  GROUND_FLOOR_METRES,
  wallSpan,
} from "./facadeAtlas.ts";
import { surfaceWeights, type Surface } from "./groundDetail.ts";
import type { Restyle } from "./landmarks.ts";
import { junctionPatches } from "./junctionPatches.ts";
import { roadMarkings, type MarkingColor } from "./streetMarkings.ts";

export const CHUNK_SIZE = 256;
export const MIN_BUILDING_HEIGHT = 3;
export const DRAPE_STEP = 3;
export const WATER_LIFT = 0.35;
export const KERB_RISE = 0.1;
export const KERB_BEVEL = 0.03;
export const KERB_WIDTH = 0.45;
export const KERB_FOOT = 0.02;
export const KERB_STEP = 4;
export const ROAD_SPAN = 2.5;
export const MARKING_LIFT = 0.03;
export const PARAPET_DROP = 0.6;
export const PARAPET_RISE = 0.45;
export const PARAPET_OVERHANG = 0.35;
export const PLINTH_SINK = 0.3;
export const GROUND_STEP = 1;
export const PLINTH_MIN = 0.15;
export const BASEMENT_SILL = 0.6;
const SHOP_PLINTH = 1.2;
const STEEP_DROP = 1.5;
const SLICE_DROP = 1;
const MAX_SLICES = 8;
const MIN_SLICE_WIDTH = 4;
const SPLIT_DEPTH = 2;
const COPING_OVERHANG = 0.12;
const COPING_DEPTH = 0.18;
const COPING_TONE = 1.15;
const ABUT_PROBES = [COPING_OVERHANG / PARAPET_OVERHANG / 2, 0.5];
const CUT = -1;
const PLINTH_STONE = new Color("#8E8577");
const FELT = new Color("#566078");
const FELT_ROOF_SHARE = 0.3;
const PARAPET_HEIGHT = 1.1;
const PARAPET_THICKNESS = 0.5;
const PARAPET_TAPER_END = 0.55;
const PARAPET_TAPER_RUN = 0.75;
const PARAPET_TAPER_CLEARANCE = 1.2;
const COPING_CAP_THICKNESS = 0.62;
const COPING_CAP_BELOW = 0.06;
const COPING_CAP_ABOVE = 0.08;
const PILASTER_WIDTH = 0.66;
const PILASTER_LENGTH = 0.9;
const PILASTER_ABOVE = 0.14;
const DECK_DEPTH = 1.8;
const CORNICE_OUT = 0.25;
const CORNICE_DEPTH = 0.28;
const ABUT_STEPS = 4;
const PIER_STATIONS = 10;
const PIER_THICKNESS = 3;
const PIER_INSET = 1.2;
const PIER_MIN_DROP = 1.5;
const CUTWATER_REACH = 1.4;
const CAP_OVERHANG = 0.5;
const CAP_DEPTH = 0.8;
const TIP_SINK = 0.8;
const TIP_RUN = 4;
const SUPERSTRUCTURE_SPAN = 150;
const SUPERSTRUCTURE_CLEARANCE = 5.5;
const SUPERSTRUCTURE_MIN_DROP = 4;
const TRUSS_HEIGHT = 7.5;
const TRUSS_PANEL = 5;
const ARCH_RISE = 0.24;
const ARCH_MIN = 8;
const ARCH_MAX = 14;
const ARCH_SEGMENTS = 14;
const HANGER_STEP = 4;
const CHORD = 0.6;
const MEMBER = 0.35;
const BRACE_EVERY = 2;
const STEEL_COLORS = ["#4E7A62", "#5E7C8C", "#9C4A35"] as const;
export const AWNING_TOP = 3.3;
const AWNING_DEPTH = 1.4;
const AWNING_MIN_DEPTH = 0.6;
const AWNING_DEPTH_STEP = 0.1;
const AWNING_KERB_GAP = 0.2;
const AWNING_DROP = 0.6;
const AWNING_VALANCE = 0.35;
const AWNING_MIN_WALL = 4.5;
const AWNING_UNIT = 5;
const STREET_REACH = 4;
const AWNING_KEEP = 0.6;
export const PITCH_SLOPE = 0.75;
const PITCH_MAX_INSET = 5;
const PITCH_RIDGE = 0.3;
export const MANSARD_RISE = 2.4;
const MANSARD_INSET = 1.3;
const ROOF_MAX_CORNERS = 12;
const ROOF_TRIES = 3;
const CHIMNEY_STACK = 1.5;
const CHIMNEY_SIZE: [number, number, number] = [0.9, CHIMNEY_STACK, 0.6];
const GABLE_PROBE = 0.5;
const ABUT_MIN_SPAN = 0.5;
const ZINC = new Color("#8E949A");
const GABLE_EXPOSURE = 1;
const GABLE_COPING: [overhang: number, depth: number] = [0.05, 0.08];

export const ROAD_LIFT: Record<RoadKind, number> = {
  pedestrian: 0.04,
  service: 0.11,
  minor: 0.12,
  major: 0.13,
};
const DECK_LIFT = ROAD_LIFT.major + 0.01;

const ROAD_COLORS: Record<RoadKind, string> = {
  major: "#525358",
  minor: "#5B5C61",
  service: "#65666B",
  pedestrian: "#CFC8B8",
};
const PAVEMENT_BLEND = new Color("#C2BCB0");
const ROAD_RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };
const KERB_SHADE = [
  new Color("#C0B9AD"),
  new Color("#D6D0C4"),
  new Color("#A49E92"),
  new Color("#7A756C"),
] as const;
const KERB_SHADE_REV = [...KERB_SHADE].reverse();
const GUTTER_AO = 0.86;
const JUNCTION_SUBDIVIDE_RADIUS = 4;
const MARKING_COLORS: Record<MarkingColor, string> = { white: "#F5F5F5", yellow: "#FFD23F" };
const FOOTWAY = "#CFC9BE";
const BRIDGE_KERB = "#928C82";
const FASCIA = "#C0B6A2";
const CORNICE_COLOR = "#DFD7C6";
const PIER_COLOR = "#B8B0A0";
const PARAPET = "#D9CFB8";
const PARAPET_TOP = "#EDE6D6";
const CHIMNEY_COLOR = new Color("#B5543F");
const PLANT_COLOR = "#A9AFB7";
const LIFT_COLOR = "#CFC8BB";
const SKYLIGHT_COLOR = "#9FC0D6";
const BIG_ROOF_AREA = 300;
const CROWDED_ROOF_AREA = 1200;
const ROOF_MARGIN = 1;
const ROOF_EDGE_RISE = 0.5;
const ROOF_EDGE_INSET = 0.35;
const FLUSH_OVERHANG = 0.06;
const FLUSH_CLEARANCE = 0.08;
const NEIGHBOUR_PROBE = 0.3;
const EXPOSURE_STEP = 1;
const EXPOSED = 0.05;
const CORNER_CONTACT = 1;
const LIFT_SIZE: [number, number, number] = [4, 2.8, 3.6];
const PLANT_SIZE: [number, number, number] = [2.4, 1.3, 1.8];
const SKYLIGHT_SIZE: [number, number] = [0.45, 1.6];
const SKYLIGHT_MAX = 16;
const SKYLIGHT_SLOTS: Vec2[] = [
  [0.5, 0.5],
  [0.5, 0.3],
  [0.5, 0.7],
  [0.25, 0.15],
  [0.75, 0.85],
  [0.25, 0.85],
  [0.75, 0.15],
];
const SKYLIGHT_AREA = 1500;
const MAX_SKYLIGHTS = 5;
const PLANT_AREA = 700;
const MAX_PLANTS = 10;
const BANDED_ROOF_AREA = 600;
const BAND_AREA = 2500;
const MAX_BANDS = 4;
const BAND_GAP = 0.6;
const BAND_SPANS = [0.85, 0.65, 0.45];
const BAND_TONES = [1.35, 1.0, 1.27, 1.08];
const PATCH_RISE = 0.06;
const RIDGE_SIZE: [number, number] = [0.4, 0.45];
const RIDGE_TONE = 1.55;

export interface CitySurface {
  surfaceHeight(x: number, y: number): number;
  terrainHeight(x: number, y: number): number;
  deckHeight(x: number, y: number): number;
  waterLevel(polygon: readonly Vec2[]): number;
}

export interface CityDetail {
  cornices: boolean;
  awnings: boolean;
  roofShapes: boolean;
  roofDetail: boolean;
  roadSpan: number;
}

export const FULL_DETAIL: CityDetail = {
  cornices: true,
  awnings: true,
  roofShapes: true,
  roofDetail: true,
  roadSpan: ROAD_SPAN,
};

export interface BuildingDecor {
  hidden?: ReadonlySet<number>;
  restyled?: ReadonlyMap<number, Restyle>;
  detail?: CityDetail;
  record?: GeometryRecorder;
}

export type Span = readonly [from: number, to: number];

export type RecordedPiece =
  | { kind: "roof" | "chimney" | "roofBox" | "walls" | "crown"; geometry: BufferGeometry }
  | {
      kind: "slab";
      ring: readonly Vec2[];
      outer: readonly Vec2[];
      spans: readonly Span[][];
      overhang: number;
      low: number;
    };

export type GeometryRecorder = (building: number, piece: RecordedPiece) => void;

export interface CityGeometry {
  buildingChunks: BufferGeometry[];
  drawnTops: ReadonlyMap<number, number>;
  areas: BufferGeometry | undefined;
  roads: BufferGeometry | undefined;
  markings: BufferGeometry | undefined;
  bridges: BufferGeometry | undefined;
  water: BufferGeometry | undefined;
  ramps: BufferGeometry | undefined;
}

export function buildCityGeometry(
  city: Pick<CityData, "buildings" | "roads" | "areas"> & Partial<Pick<CityData, "props">>,
  surface: CitySurface,
  decor: BuildingDecor = {},
): CityGeometry {
  const ramps = (city.props ?? []).filter((prop): prop is RampProp => prop.kind === "ramp");
  const bridges = city.roads.filter((road) => road.bridge);
  const spans = bridgeSpans(bridges, surface.terrainHeight);
  const { skipped, ceilings } = classifyBridgeBuildings(
    city.buildings,
    spans,
    surface,
    decor.hidden,
  );
  const buildings = buildBuildingChunks(
    city.buildings,
    city.roads,
    surface,
    decor,
    skipped,
    ceilings,
  );
  const roadIndex = new DrivableRoadIndex(city.roads);
  const plazas = new PolygonGrid(
    city.areas.filter((area) => area.kind === "plaza").map((area) => area.polygon),
  );
  const buildingPolys = new PolygonGrid(
    city.buildings.flatMap((b, i) => (skipped.has(i) ? [] : [b.footprint])),
  );
  return {
    buildingChunks: buildings.chunks,
    drawnTops: buildings.drawnTops,
    areas: buildAreas(city.areas, surface, roadIndex, plazas),
    roads: buildRoads(
      city.roads.filter((road) => !road.bridge),
      surface,
      (decor.detail ?? FULL_DETAIL).roadSpan,
      roadIndex,
      plazas,
      buildingPolys,
    ),
    markings: buildMarkings(city.roads, surface, plazas, buildingPolys),
    bridges: buildBridges(city.roads, surface, spans, city.buildings, skipped, buildings.drawnTops),
    water: buildWater(
      city.areas.filter((area) => area.kind === "water"),
      surface,
    ),
    ramps: buildRamps(ramps, surface),
  };
}

export function drapeLine(points: readonly Vec2[], maxStep = DRAPE_STEP): Vec2[] {
  const line = dedupe(points);
  const result: Vec2[] = line.slice(0, 1);
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / maxStep));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      result.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  return result;
}

export function cleanRing(points: readonly Vec2[]): Vec2[] {
  const ring = dedupe(points);
  const first = ring[0];
  const last = ring.at(-1);
  if (ring.length > 1 && first && last && first[0] === last[0] && first[1] === last[1]) ring.pop();
  return ring;
}

function ringArea(ring: readonly Vec2[]): number {
  return Math.abs(ShapeUtils.area(ring.map(([x, y]) => new Vector2(x, y))));
}

function shapeOf(ring: readonly Vec2[]): Shape {
  return new Shape(ring.map(([x, y]) => new Vector2(x, y)));
}

const wallUv = (lift: number): ExtrudeGeometryOptions["UVGenerator"] => ({
  generateTopUV: (_geometry, vertices, indexA, indexB, indexC) =>
    [indexA, indexB, indexC].map(
      (index) => new Vector2(vertices[index * 3]!, -vertices[index * 3 + 1]!),
    ),
  generateSideWallUV: (_geometry, vertices, indexA, indexB, indexC, indexD) => {
    const length = wallSpan(
      Math.hypot(
        vertices[indexB * 3]! - vertices[indexA * 3]!,
        vertices[indexB * 3 + 1]! - vertices[indexA * 3 + 1]!,
      ),
    );
    return [
      new Vector2(0, vertices[indexA * 3 + 2]! + lift),
      new Vector2(length, vertices[indexB * 3 + 2]! + lift),
      new Vector2(length, vertices[indexC * 3 + 2]! + lift),
      new Vector2(0, vertices[indexD * 3 + 2]! + lift),
    ];
  },
});

const PLAIN: [number, number] = [NO_ATLAS, NO_ATLAS];

function setWallSurface(geometry: BufferGeometry, wall: WallSurface): void {
  const normals = geometry.getAttribute("normal");
  const surface = new Float32Array(normals.count);
  for (let i = 0; i < normals.count; i++)
    surface[i] = Math.abs(normals.getY(i)) < 0.5 ? wall : WALL_SURFACE.felt;
  geometry.setAttribute("wallSurface", new BufferAttribute(surface, 1));
}

function dropFaces(geometry: BufferGeometry, keepFace: (normalY: number) => boolean): void {
  const normal = geometry.getAttribute("normal");
  const keep: number[] = [];
  for (let i = 0; i < normal.count; i += 3) if (keepFace(normal.getY(i))) keep.push(i);
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.getAttribute(name);
    const size = attribute.itemSize;
    const data = new Float32Array(keep.length * 3 * size);
    keep.forEach((first, k) => {
      for (let v = 0; v < 3 * size; v++)
        data[k * 3 * size + v] = attribute.array[first * size + v]!;
    });
    geometry.setAttribute(name, new BufferAttribute(data, size));
  }
  geometry.clearGroups();
}

class DrivableSegmentIndex {
  readonly segments: {
    id: number;
    road: Road;
    a: Vec2;
    b: Vec2;
    half: number;
    ux: number;
    uy: number;
    len: number;
  }[] = [];
  readonly grid = new SpatialGrid<(typeof this.segments)[number]>(32);

  constructor(roads: readonly Road[]) {
    for (const road of roads) {
      if (road.bridge || road.kind === "pedestrian") continue;
      const line = dedupe(road.points);
      const half = road.width / 2;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-6) continue;
        const seg = {
          id: this.segments.length,
          road,
          a,
          b,
          half,
          ux: (b[0] - a[0]) / len,
          uy: (b[1] - a[1]) / len,
          len,
        };
        this.segments.push(seg);
        this.grid.insertBox(
          Math.min(a[0], b[0]) - half,
          Math.min(a[1], b[1]) - half,
          Math.max(a[0], b[0]) + half,
          Math.max(a[1], b[1]) + half,
          seg,
        );
      }
    }
  }

  insideOther(
    x: number,
    y: number,
    exclude: Road | ReadonlySet<Road> | undefined,
    margin: number,
  ): boolean {
    for (const seg of this.grid.near(x, y, Math.max(0, margin) + 2)) {
      if (exclude instanceof Set ? exclude.has(seg.road) : seg.road === exclude) continue;
      if (distanceToSegment(x, y, seg.a, seg.b) < seg.half + margin) return true;
    }
    return false;
  }

  insideAnySet(x: number, y: number, roads: ReadonlySet<Road>, margin: number): boolean {
    for (const seg of this.grid.near(x, y, Math.max(0, margin) + 2)) {
      if (!roads.has(seg.road)) continue;
      if (distanceToSegment(x, y, seg.a, seg.b) < seg.half + margin) return true;
    }
    return false;
  }
}

const DrivableRoadIndex = DrivableSegmentIndex;

interface IndexedPolygon {
  ring: Vec2[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

class PolygonGrid {
  private readonly grid = new SpatialGrid<IndexedPolygon>(32);

  constructor(rings: readonly (readonly Vec2[])[]) {
    for (const raw of rings) {
      if (raw.length < 3) continue;
      const ring = raw as Vec2[];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      this.grid.insertBox(minX, minY, maxX, maxY, { ring, minX, minY, maxX, maxY });
    }
  }

  contains(x: number, y: number): boolean {
    for (const poly of this.grid.near(x, y, 0)) {
      if (x < poly.minX || x > poly.maxX || y < poly.minY || y > poly.maxY) continue;
      if (pointInPolygon(x, y, poly.ring)) return true;
    }
    return false;
  }
}

interface DeckSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
  ha: number;
  hb: number;
  quad: Vec2[];
}

function classifyBridgeBuildings(
  buildings: readonly Building[],
  spans: readonly BridgeSpan[],
  surface: CitySurface,
  hidden?: ReadonlySet<number>,
): { skipped: Set<number>; ceilings: Map<number, number> } {
  const skipped = new Set<number>(hidden);
  const ceilings = new Map<number, number>();
  const drivableSpans = spans.filter((span) => span.roads.some((r) => r.kind !== "pedestrian"));
  if (drivableSpans.length === 0) return { skipped, ceilings };

  const deckGrid = new SpatialGrid<DeckSegment>(32);
  for (const span of drivableSpans) {
    for (const line of [span.stations, ...span.abutments]) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const midA = midpoint(a.left, a.right);
        const midB = midpoint(b.left, b.right);
        const halfA = Math.hypot(a.right[0] - a.left[0], a.right[1] - a.left[1]) / 2;
        const halfB = Math.hypot(b.right[0] - b.left[0], b.right[1] - b.left[1]) / 2;
        const half = Math.max(halfA, halfB);
        const hA = surface.deckHeight(...midA);
        const hB = surface.deckHeight(...midB);
        deckGrid.insertBox(
          Math.min(midA[0], midB[0]) - half,
          Math.min(midA[1], midB[1]) - half,
          Math.max(midA[0], midB[0]) + half,
          Math.max(midA[1], midB[1]) + half,
          {
            ax: midA[0],
            ay: midA[1],
            bx: midB[0],
            by: midB[1],
            half,
            ha: hA,
            hb: hB,
            quad: [a.left, a.right, b.right, b.left],
          },
        );
      }
    }
  }

  buildings.forEach((building, index) => {
    if (skipped.has(index) || building.footprint.length < 3) return;
    const ring = building.footprint;
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
    const cx = xs.reduce((s, v) => s + v, 0) / xs.length;
    const cy = ys.reduce((s, v) => s + v, 0) / ys.length;
    const radius = Math.hypot(maxX - minX, maxY - minY) / 2 + 12;
    const candidates = deckGrid.near((minX + maxX) / 2, (minY + maxY) / 2, radius);
    if (candidates.size === 0) return;

    let minDeckH = Infinity;
    const checkPt = (px: number, py: number, seg: DeckSegment): void => {
      const a: Vec2 = [seg.ax, seg.ay];
      const b: Vec2 = [seg.bx, seg.by];
      if (distanceToSegment(px, py, a, b) <= seg.half) {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy;
        const t =
          len2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2)) : 0;
        minDeckH = Math.min(minDeckH, seg.ha + (seg.hb - seg.ha) * t);
      }
    };

    for (const seg of candidates) {
      checkPt(cx, cy, seg);
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!;
        const q = ring[(i + 1) % ring.length]!;
        checkPt(p[0], p[1], seg);
        checkPt((p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5, seg);
      }
      if (
        pointInPolygon(seg.ax, seg.ay, ring) ||
        pointInPolygon(seg.bx, seg.by, ring) ||
        pointInPolygon((seg.ax + seg.bx) * 0.5, (seg.ay + seg.by) * 0.5, ring) ||
        seg.quad.some((corner) => pointInPolygon(corner[0], corner[1], ring))
      ) {
        minDeckH = Math.min(minDeckH, seg.ha, seg.hb);
      }
    }

    if (!Number.isFinite(minDeckH)) return;
    const bTop = building.base + Math.max(MIN_BUILDING_HEIGHT, building.height);
    if (bTop > minDeckH + 1.0) skipped.add(index);
    else ceilings.set(index, minDeckH - DECK_DEPTH - 0.35);
  });

  return { skipped, ceilings };
}

class RoadIndex {
  private readonly grid = new SpatialGrid<[Vec2, Vec2, number]>(32);

  constructor(roads: readonly Road[]) {
    for (const road of roads) {
      if (road.bridge) continue;
      const line = dedupe(road.points);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        this.grid.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b, road.width / 2],
        );
      }
    }
  }

  near(x: number, y: number, reach: number): boolean {
    for (const [a, b, half] of this.grid.near(x, y, reach + 8)) {
      if (distanceToSegment(x, y, a, b) < half + reach) return true;
    }
    return false;
  }
}

interface BuildingContext {
  roads: RoadIndex;
  surface: CitySurface;
  detail: CityDetail;
  footprints: SpatialGrid<Vec2[]>;
  record?: (piece: RecordedPiece) => void;
}

export interface TerraceSlice {
  ring: Vec2[];
  edges: number[];
}

interface Wall {
  low: number;
  high: number;
  street: boolean;
  cut: boolean;
}

interface SliceFrame {
  style: FacadeStyle;
  context: BuildingContext;
  party: ReadonlySet<number>;
  own: Vec2[];
  street: readonly boolean[];
  base: number;
  start: number;
  top: number;
}

interface DrawnBuilding {
  parts: BufferGeometry[];
  gables: [Gable, RoofLine][];
  outlines: RoofLine[];
  exposures: [Exposure, RoofLine][];
  top?: number;
}

function buildingParts(
  building: Building,
  style: FacadeStyle,
  context: BuildingContext,
  landmark = false,
  ceiling?: number,
): DrawnBuilding {
  let ring = cleanRing(building.footprint);
  if (ring.length < 3 || ringArea(ring) < 1)
    return { parts: [], gables: [], outlines: [], exposures: [] };
  const reversed = signedArea(ring) < 0;
  if (reversed) ring = ring.reverse();
  const n = ring.length;
  const party = new Set((building.party ?? []).map((i) => (reversed ? (2 * n - 2 - i) % n : i)));
  const heightAt = context.surface.surfaceHeight;
  const isStreet = (x: number, y: number) => context.roads.near(x, y, STREET_REACH);
  const street = ring.map((a, i) => !party.has(i) && facesStreet(a, ring[(i + 1) % n]!, isStreet));
  const slices =
    landmark || monumental(style)
      ? [{ ring, edges: ring.map((_, i) => i) }]
      : terraceSlices(ring, street, heightAt);
  const fronts = slices.map((slice) => facadeStart(slice, street, heightAt));
  const roof = building.base + Math.max(MIN_BUILDING_HEIGHT, building.height);
  if (ceiling !== undefined && ceiling <= Math.min(...fronts) + 0.5) {
    return { parts: [], gables: [], outlines: [], exposures: [] };
  }
  const lowCeiling = ceiling !== undefined && ceiling - Math.max(...fronts) < FLOOR_METRES;
  const effectiveDetail =
    ceiling !== undefined
      ? {
          ...context.detail,
          cornices: false,
          roofShapes: false,
          roofDetail: !lowCeiling && context.detail.roofDetail,
        }
      : context.detail;
  const effectiveRoof =
    ceiling !== undefined
      ? Math.min(roof, ceiling - (effectiveDetail.roofDetail ? ROOF_EDGE_RISE : 0))
      : roof;
  const attic = effectiveDetail.cornices && style.cornice ? PARAPET_DROP : 0;
  const rawBody = lowCeiling
    ? Math.max(0.5, effectiveRoof - Math.min(...fronts))
    : bodyHeight(
        effectiveRoof - Math.min(...fronts),
        style,
        attic,
        landmark || ceiling !== undefined ? Math.floor : Math.round,
      );
  const starts =
    landmark || ceiling !== undefined
      ? fronts.map((front) => Math.max(front, effectiveRoof - rawBody))
      : fronts;
  const top = Math.min(Math.max(...starts) + rawBody, ceiling ?? Infinity);
  const effectiveContext =
    effectiveDetail === context.detail ? context : { ...context, detail: effectiveDetail };
  const drawings = slices.map((slice, k) => {
    const sliceTop = Math.min(starts[k]! + rawBody, ceiling ?? Infinity);
    const sliceStart = Math.min(starts[k]!, sliceTop - 0.5);
    return sliceParts(slice, {
      style,
      context: effectiveContext,
      party,
      own: building.footprint,
      street,
      base: building.base,
      start: sliceStart,
      top: sliceTop,
    });
  });
  const parts = drawings.flatMap((drawing) => drawing.parts);
  parts.forEach(fillBlankAttributes);
  return {
    parts,
    gables: drawings.flatMap(({ gables, outline }) =>
      gables.map((gable): [Gable, RoofLine] => [gable, outline]),
    ),
    outlines: drawings.map((drawing) => drawing.outline),
    exposures:
      ceiling !== undefined
        ? []
        : drawings.map(({ exposure, outline }): [Exposure, RoofLine] => [exposure, outline]),
    top,
  };
}

function slabSpans(
  ring: readonly Vec2[],
  party: ReadonlySet<number>,
  own: Vec2[],
  footprints: SpatialGrid<Vec2[]>,
): Span[][] {
  const open: Span[][] = ring.map((_, i) => (party.has(i) ? [] : [[0, 1]]));
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const margin = PARAPET_OVERHANG * Math.SQRT2;
  const reachable = Math.hypot(x1 - x0, y1 - y0) / 2 + margin;
  const overlaps = (other: Vec2[]) =>
    other.some(([x]) => x >= x0 - margin) &&
    other.some(([x]) => x <= x1 + margin) &&
    other.some(([, y]) => y >= y0 - margin) &&
    other.some(([, y]) => y <= y1 + margin);
  const neighbours = [...footprints.near((x0 + x1) / 2, (y0 + y1) / 2, reachable)].filter(
    (other) => other !== own && overlaps(other),
  );
  if (neighbours.length === 0) return open;
  const reach = parapetRing(ring, party);
  return open.map((spans, i) => {
    if (spans.length === 0) return [];
    const j = (i + 1) % ring.length;
    return openSpans([ring[i]!, ring[j]!], [reach[i]!, reach[j]!], neighbours);
  });
}

function clipSpans(current: readonly Span[], allowed: readonly Span[]): Span[] {
  return current.flatMap(([from, to]) =>
    allowed.flatMap(([low, high]): Span[] => {
      const [start, end] = [Math.max(from, low), Math.min(to, high)];
      return end - start > 1e-6 ? [[start, end]] : [];
    }),
  );
}

function openSpans(
  [a, b]: [Vec2, Vec2],
  [oa, ob]: [Vec2, Vec2],
  neighbours: readonly Vec2[][],
): Span[] {
  const covered = ABUT_PROBES.flatMap((depth) => {
    const from: Vec2 = [lerp(a[0], oa[0], depth), lerp(a[1], oa[1], depth)];
    const to: Vec2 = [lerp(b[0], ob[0], depth), lerp(b[1], ob[1], depth)];
    return neighbours.flatMap((other) => insideStretches(from, to, other));
  });
  if (covered.length === 0) return [[0, 1]];
  const shortest = ABUT_MIN_SPAN / Math.hypot(b[0] - a[0], b[1] - a[1]);
  return covered
    .reduce<Span[]>(
      (open, [low, high]) =>
        clipSpans(open, [
          [0, low],
          [high, 1],
        ]),
      [[0, 1]],
    )
    .filter(([from, to]) => to - from >= shortest);
}

function insideStretches(from: Vec2, to: Vec2, polygon: Vec2[]): Span[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const cuts = [0, 1];
  polygon.forEach((p, k) => {
    const q = polygon[(k + 1) % polygon.length]!;
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const denominator = dx * ey - dy * ex;
    if (Math.abs(denominator) < 1e-12) return;
    const t = ((p[0] - from[0]) * ey - (p[1] - from[1]) * ex) / denominator;
    const u = ((p[0] - from[0]) * dy - (p[1] - from[1]) * dx) / denominator;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((m, n) => m - n);
  return cuts.slice(1).flatMap((t, k): Span[] => {
    const middle = (cuts[k]! + t) / 2;
    const inside = pointInPolygon(from[0] + dx * middle, from[1] + dy * middle, polygon);
    return inside && t - cuts[k]! > 1e-6 ? [[cuts[k]!, t]] : [];
  });
}

function fillBlankAttributes(part: BufferGeometry): void {
  for (const name of ["pavement", "wallSurface"]) {
    if (!part.getAttribute(name))
      part.setAttribute(
        name,
        new BufferAttribute(new Float32Array(part.getAttribute("position").count), 1),
      );
  }
}

function monumental(style: FacadeStyle): boolean {
  return style.kind === "civic" || style.kind === "gothic";
}

function storeyHeight(style: FacadeStyle): number {
  return style.windows === ATLAS_ROWS.gothic ? GOTHIC_STOREY_METRES : FLOOR_METRES;
}

function groundBand(style: FacadeStyle): number {
  return style.shops ? style.windows : NO_ATLAS;
}

export function bodyHeight(
  span: number,
  style: FacadeStyle,
  attic: number,
  snap: (storeys: number) => number,
): number {
  const ground = style.shops ? GROUND_FLOOR_METRES : 0;
  const storey = storeyHeight(style);
  const storeys = Math.max(style.shops ? 0 : 1, snap((span - ground - attic) / storey));
  return ground + storeys * storey + attic;
}

interface RoofLine {
  ring: Vec2[];
  box: [minX: number, minY: number, maxX: number, maxY: number];
  crest: number;
  sloped: boolean;
  heightAt: HeightOnRoof;
}

interface Exposure {
  ring: Vec2[];
  crowned: readonly Span[][];
  facades: [number, number][];
  body: BufferGeometry;
  style: FacadeStyle;
  start: number;
  top: number;
  corniced: boolean;
  roofed: boolean;
  record?: (piece: RecordedPiece) => void;
}

interface SliceDrawing {
  parts: BufferGeometry[];
  gables: Gable[];
  outline: RoofLine;
  exposure: Exposure;
}

function sliceParts(slice: TerraceSlice, frame: SliceFrame): SliceDrawing {
  const { style, context, start, top } = frame;
  const { ring, edges } = slice;
  const heightAt = context.surface.surfaceHeight;
  const party = new Set(
    edges.flatMap((edge, i) => (edge === CUT || frame.party.has(edge) ? [i] : [])),
  );
  const spans = slabSpans(ring, party, frame.own, context.footprints);
  const walls: Wall[] = ring.map((a, i) => ({
    ...wallGround(a, ring[(i + 1) % ring.length]!, heightAt),
    street: edges[i] !== CUT && frame.street[edges[i]!]!,
    cut: edges[i] === CUT,
  }));
  const shopfront = walls.map((wall) => style.shops && start - wall.low <= SHOP_PLINTH);
  const body = extrude(ring, start, top, 0);
  dropFaces(body, (y) => y > -0.5);
  paint(body, new Color(style.wall), feltColor(style.roof));
  const facades = walls.map((wall, i): [number, number] =>
    wall.cut ? PLAIN : [style.windows, shopfront[i] ? groundRow(style) : groundBand(style)],
  );
  setWallFacades(body, ring, (i) => facades[i]!);
  setPavement(body, heightAt);
  setWallSurface(body, KIND_SURFACE[style.kind]);
  const bottom = Math.min(...walls.map((wall) => wall.low), frame.base) - PLINTH_SINK;
  const copingSpans = walls.map((wall, i) => (wall.street ? spans[i]! : []));
  const record = context.record;
  record?.({ kind: "roof", geometry: body });
  record?.({ kind: "walls", geometry: body });
  const parts = [
    body,
    plinth(ring, walls, bottom, start, style, heightAt),
    context.detail.cornices ? coping(ring, copingSpans, start, style) : undefined,
  ].filter((part) => part !== undefined);
  const { detail } = context;
  const line = roofline({ ring, party, spans, style, start, top }, detail);
  if (context.detail.cornices && record) {
    const outer = slabRing(ring, copingSpans, COPING_OVERHANG);
    const low = start - COPING_DEPTH;
    record({ kind: "slab", ring, outer, spans: copingSpans, overhang: COPING_OVERHANG, low });
  }
  parts.push(...line.parapets);
  if (line.slab) record?.(line.slab);
  if (detail.awnings && style.shops && top - start >= 6) {
    const bare = new Set([...party, ...shopfront.flatMap((shop, i) => (shop ? [] : [i]))]);
    const awnings = shopAwnings(ring, style, context, bare, start);
    if (awnings) parts.push(awnings);
  }
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const outline: RoofLine = {
    ring,
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    crest: line.crest,
    sloped: line.roof !== undefined,
    heightAt: line.heightAt,
  };
  const { roof } = line;
  if (roof) {
    parts.push(roof.geometry);
    record?.({ kind: "roof", geometry: roof.geometry });
  }
  parts.push(...line.edges, ...line.chimneys, ...line.boxes);
  for (const geometry of [...line.parapets, ...line.edges]) record?.({ kind: "crown", geometry });
  for (const geometry of line.chimneys) record?.({ kind: "chimney", geometry });
  for (const geometry of line.boxes) record?.({ kind: "roofBox", geometry });
  const corniced = detail.cornices && style.cornice;
  const edged = line.edges.length > 0;
  const crowned = corniced
    ? unfolded(ring, spans, PARAPET_OVERHANG)
    : ring.map((_, i): Span[] => (edged && !party.has(i) ? [[0, 1]] : []));
  const exposure: Exposure = {
    ring,
    crowned,
    facades,
    body,
    style,
    start,
    top,
    corniced,
    roofed: roof !== undefined,
    record,
  };
  return { parts, gables: roof?.gables ?? [], outline, exposure };
}

function crownExposedWalls(
  exposure: Exposure,
  own: RoofLine,
  outlines: SpatialGrid<RoofLine>,
): BufferGeometry[] {
  const { ring, crowned, facades, body, style, start, top, corniced } = exposure;
  const flush: Span[][] = [];
  const tight: Span[][] = [];
  const stretches: WallStretch[][] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const [dx, dy] = direction(a, b);
    const out = (t: number, reach: number): Vec2 => [
      lerp(a[0], b[0], t) + dy * reach,
      lerp(a[1], b[1], t) - dx * reach,
    ];
    const [near, far] = [FLUSH_CLEARANCE, NEIGHBOUR_PROBE].map((reach): [Vec2, Vec2] => [
      out(0, reach),
      out(1, reach),
    ]) as [[Vec2, Vec2], [Vec2, Vec2]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(length / EXPOSURE_STEP));
    const covers: Cover[] = [];
    let open: Span[] = [[0, 1]];
    const candidates = nearOutlines(outlines, own, [...near, ...far]);
    for (const outline of candidates) {
      for (const [from, to] of insideStretches(...far, outline.ring)) {
        let crest = -Infinity;
        const pieces = outline.sloped ? Math.max(1, Math.round((to - from) * steps)) : 1;
        for (let k = 0; k < pieces; k++) {
          const [low, high] = [lerp(from, to, k / pieces), lerp(from, to, (k + 1) / pieces)];
          const samples = outline.sloped ? [low, (low + high) / 2, high] : [(low + high) / 2];
          const height = Math.max(
            ...samples.map((t) => outline.heightAt(...out(t, NEIGHBOUR_PROBE)) ?? -Infinity),
          );
          crest = Math.max(crest, height);
          if (height >= top - EXPOSED)
            open = clipSpans(open, [
              [0, low],
              [high, 1],
            ]);
        }
        if ((to - from) * length >= Math.min(CORNER_CONTACT, length / 4))
          covers.push({ from, to, crest });
      }
    }
    for (const [from, to] of crowned[i]!)
      open = clipSpans(open, [
        [0, from],
        [to, 1],
      ]);
    open = open.filter(([from, to]) => to - from > 1e-3);
    const touching =
      open.length > 0 &&
      candidates.some(
        (outline) => clipSpans(insideStretches(...near, outline.ring), open).length > 0,
      );
    flush.push(touching ? [] : open);
    tight.push(touching ? open : []);
    stretches.push(
      bayStretches(covers, length).map(({ from, to, crest }) => ({
        from,
        to,
        facade:
          crest > start
            ? blankBelow(facades[i]!, crest - start, top - start, style, corniced)
            : facades[i]!,
      })),
    );
  });
  setWallStretches(body, ring, stretches);
  const band = exposure.roofed ? { surface: KIND_SURFACE[style.kind], start } : undefined;
  const rise = corniced ? PARAPET_RISE : ROOF_EDGE_RISE;
  const crown = [
    ...(corniced
      ? parapet(ring, flush, style, {
          low: top - PARAPET_DROP,
          high: top + rise,
          overhang: FLUSH_OVERHANG,
          soffit: false,
          band,
        })
      : []),
    ...parapet(ring, corniced ? tight : flush.map((open, i) => [...open, ...tight[i]!]), style, {
      low: top,
      high: top + rise,
      overhang: 0,
      soffit: false,
      band,
    }),
  ];
  for (const geometry of crown) exposure.record?.({ kind: "crown", geometry });
  return crown;
}

interface Cover {
  from: number;
  to: number;
  crest: number;
}

interface WallStretch {
  from: number;
  to: number;
  facade: [number, number];
}

function bayStretches(covers: readonly Cover[], length: number): Cover[] {
  const bays = wallSpan(length) / BAY_METRES;
  const merged: Cover[] = [];
  const outward = [...covers]
    .map(({ from, to, crest }) => ({
      from: Math.floor(from * bays + 1e-6) / bays,
      to: Math.min(1, Math.ceil(to * bays - 1e-6) / bays),
      crest,
    }))
    .sort((p, q) => p.from - q.from);
  for (const cover of outward) {
    const last = merged.at(-1);
    if (last && cover.from <= last.to + 1e-9)
      merged[merged.length - 1] = {
        from: last.from,
        to: Math.max(last.to, cover.to),
        crest: Math.max(last.crest, cover.crest),
      };
    else merged.push(cover);
  }
  const stretches: Cover[] = [];
  let at = 0;
  for (const cover of merged) {
    if (cover.from > at) stretches.push({ from: at, to: cover.from, crest: -Infinity });
    stretches.push(cover);
    at = cover.to;
  }
  if (at < 1) stretches.push({ from: at, to: 1, crest: -Infinity });
  return stretches;
}

function setWallStretches(
  geometry: BufferGeometry,
  ring: readonly Vec2[],
  stretches: readonly (readonly WallStretch[])[],
): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const names = Object.keys(geometry.attributes).filter((name) => name !== "facade");
  const sizes = names.map((name) => geometry.getAttribute(name).itemSize);
  const corners: number[][][] = [];
  const facades: [number, number][] = [];
  const vertex = (i: number) =>
    names.flatMap((name) => {
      const attribute = geometry.getAttribute(name);
      return Array.from(
        { length: attribute.itemSize },
        (_, c) => attribute.array[i * attribute.itemSize + c]!,
      );
    });
  for (let i = 0; i < position.count; i += 3) {
    const triangle = [i, i + 1, i + 2].map(vertex);
    if (Math.abs(normal.getY(i)) >= 0.5) {
      corners.push(triangle);
      facades.push(PLAIN);
      continue;
    }
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const y = -(position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    const wall = nearestWall(ring, x, y);
    const parts = stretches[wall]!;
    if (parts.length === 1) {
      corners.push(triangle);
      facades.push(parts[0]!.facade);
      continue;
    }
    const a = ring[wall]!;
    const b = ring[(wall + 1) % ring.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const along = (k: number) =>
      ((position.getX(i + k) - a[0]) * dx + (-position.getZ(i + k) - a[1]) * dy) /
      (dx * dx + dy * dy);
    const ts = [0, 1, 2].map(along);
    for (const { from, to, facade } of parts) {
      const piece = clipRange(triangle, ts, from, to);
      for (let k = 1; k + 1 < piece.length; k++) {
        corners.push([piece[0]!, piece[k]!, piece[k + 1]!]);
        facades.push(facade);
      }
    }
  }
  names.forEach((name, n) => {
    const offset = sizes.slice(0, n).reduce((sum, size) => sum + size, 0);
    const size = sizes[n]!;
    const data = new Float32Array(corners.length * 3 * size);
    corners.forEach((triangle, t) =>
      triangle.forEach((values, v) =>
        data.set(values.slice(offset, offset + size), (t * 3 + v) * size),
      ),
    );
    geometry.setAttribute(name, new BufferAttribute(data, size));
  });
  const facade = new Float32Array(corners.length * 6);
  facades.forEach((value, t) => {
    for (let v = 0; v < 3; v++) facade.set(value, (t * 3 + v) * 2);
  });
  geometry.setAttribute("facade", new BufferAttribute(facade, 2));
}

function clipRange(
  triangle: readonly number[][],
  ts: readonly number[],
  from: number,
  to: number,
): number[][] {
  let polygon = triangle.map((values, k) => ({ values, t: ts[k]! }));
  for (const [edge, keep] of [
    [from, (t: number) => t >= from - 1e-9],
    [to, (t: number) => t <= to + 1e-9],
  ] as const) {
    const next: typeof polygon = [];
    polygon.forEach((p, k) => {
      const q = polygon[(k + 1) % polygon.length]!;
      if (keep(p.t)) next.push(p);
      if (keep(p.t) !== keep(q.t)) {
        const f = (edge - p.t) / (q.t - p.t);
        next.push({ values: p.values.map((value, c) => lerp(value, q.values[c]!, f)), t: edge });
      }
    });
    polygon = next;
  }
  return polygon.length >= 3 ? polygon.map(({ values }) => values) : [];
}

function nearOutlines(
  outlines: SpatialGrid<RoofLine>,
  own: RoofLine,
  points: readonly Vec2[],
): RoofLine[] {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const reach = Math.hypot(x1 - x0, y1 - y0) / 2;
  return [...outlines.near((x0 + x1) / 2, (y0 + y1) / 2, reach)].filter(
    (outline) =>
      outline !== own &&
      outline.box[2] >= x0 &&
      outline.box[0] <= x1 &&
      outline.box[3] >= y0 &&
      outline.box[1] <= y1,
  );
}

function blankBelow(
  facade: [number, number],
  hidden: number,
  height: number,
  style: FacadeStyle,
  corniced: boolean,
): [number, number] {
  if (facade[0] < 0) return facade;
  const storey = storeyHeight(style);
  const lift = style.shops ? GROUND_FLOOR_METRES : 0;
  const line = hidden <= lift ? lift : lift + Math.ceil((hidden - lift) / storey - 1e-6) * storey;
  const rows = height - (corniced ? PARAPET_DROP : 0);
  return line >= rows - 1e-6 ? PLAIN : [facade[0], encodeBlankLine(line)];
}

export interface RooflineFrame {
  ring: Vec2[];
  party: ReadonlySet<number>;
  spans: readonly Span[][];
  style: FacadeStyle;
  start: number;
  top: number;
}

export type RooflineDetail = Pick<CityDetail, "cornices" | "roofShapes" | "roofDetail">;

export interface RooflineParts {
  parapets: BufferGeometry[];
  slab?: Extract<RecordedPiece, { kind: "slab" }>;
  roof?: Roof;
  crest: number;
  heightAt: HeightOnRoof;
  edges: BufferGeometry[];
  chimneys: BufferGeometry[];
  boxes: BufferGeometry[];
}

export function roofline(
  { ring, party, spans, style, start, top }: RooflineFrame,
  detail: RooflineDetail,
): RooflineParts {
  const corniced = detail.cornices && style.cornice;
  const eaves = top + (corniced ? PARAPET_RISE : 0);
  const roof = detail.roofShapes
    ? roofGeometry(ring, party, { foot: top, eaves, start }, style)
    : undefined;
  const band = roof ? { surface: KIND_SURFACE[style.kind], start } : undefined;
  const parapets = corniced
    ? parapet(ring, spans, style, {
        low: top - PARAPET_DROP,
        high: top + PARAPET_RISE,
        overhang: PARAPET_OVERHANG,
        soffit: detail.roofDetail,
        band,
      })
    : [];
  const slab = corniced
    ? {
        kind: "slab" as const,
        ring,
        outer: slabRing(ring, spans, PARAPET_OVERHANG),
        spans,
        overhang: PARAPET_OVERHANG,
        low: top - PARAPET_DROP,
      }
    : undefined;
  const crest = eaves + (roof?.rise ?? 0);
  const deck: RoofDeck = roof
    ? { height: crest, heightAt: roof.heightAt }
    : { height: top, heightAt: (x, y) => (pointInPolygon(x, y, ring) ? top : undefined) };
  const line = {
    parapets,
    slab,
    roof,
    crest,
    heightAt: deck.heightAt,
    edges: [],
    chimneys: [],
    boxes: [],
  };
  if (!detail.roofDetail) return line;
  const edges = !roof && !corniced ? roofEdge(ring, top, style, party) : [];
  return { ...line, edges, ...roofDetail(ring, deck, style, start, top - start, roof) };
}

function wallSamples(a: Vec2, b: Vec2): Vec2[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / GROUND_STEP));
  return Array.from({ length: steps + 1 }, (_, s) => [
    a[0] + ((b[0] - a[0]) * s) / steps,
    a[1] + ((b[1] - a[1]) * s) / steps,
  ]);
}

function wallGround(
  a: Vec2,
  b: Vec2,
  heightAt: (x: number, y: number) => number,
): { low: number; high: number } {
  const heights = wallSamples(a, b).map(([x, y]) => heightAt(x, y));
  return { low: Math.min(...heights), high: Math.max(...heights) };
}

function facadeStart(
  { ring, edges }: TerraceSlice,
  street: readonly boolean[],
  heightAt: (x: number, y: number) => number,
): number {
  const fronts = ring.flatMap((a, i) =>
    edges[i] !== CUT && street[edges[i]!] ? [[a, ring[(i + 1) % ring.length]!] as const] : [],
  );
  const walls =
    fronts.length > 0 ? fronts : ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const);
  return Math.max(...walls.map(([a, b]) => wallGround(a, b, heightAt).high)) + PLINTH_MIN;
}

export function terraceSlices(
  ring: readonly Vec2[],
  street: readonly boolean[],
  heightAt: (x: number, y: number) => number,
): TerraceSlice[] {
  return splitTerrace({ ring: [...ring], edges: ring.map((_, i) => i) }, street, heightAt, 0);
}

function splitTerrace(
  slice: TerraceSlice,
  street: readonly boolean[],
  heightAt: (x: number, y: number) => number,
  depth: number,
): TerraceSlice[] {
  const { ring, edges } = slice;
  const fronts = ring.flatMap((a, i) =>
    edges[i] !== CUT && street[edges[i]!] ? [[a, ring[(i + 1) % ring.length]!] as const] : [],
  );
  if (fronts.length === 0 || depth >= SPLIT_DEPTH) return [slice];
  const heights = fronts.flatMap(([a, b]) => wallSamples(a, b).map(([x, y]) => heightAt(x, y)));
  const drop = Math.max(...heights) - Math.min(...heights);
  if (drop <= STEEP_DROP) return [slice];
  const fall = ([a, b]: readonly [Vec2, Vec2]) => heightAt(...b) - heightAt(...a);
  const steepest = fronts.reduce((best, front) =>
    Math.abs(fall(front)) > Math.abs(fall(best)) ? front : best,
  );
  const [ux, uy] = direction(...steepest);
  const sign = Math.sign(fall(steepest)) || 1;
  const [dx, dy] = [ux * sign, uy * sign];
  const along = ring.map(([x, y]) => x * dx + y * dy);
  const from = Math.min(...along);
  const extent = Math.max(...along) - from;
  const count = Math.min(
    MAX_SLICES,
    Math.ceil(drop / SLICE_DROP),
    Math.floor(extent / MIN_SLICE_WIDTH),
  );
  if (count < 2) return [slice];
  const slices: TerraceSlice[] = [];
  for (let k = 0; k < count; k++) {
    let pieces = [slice];
    if (k > 0)
      pieces = pieces.flatMap((piece) => clipSlice(piece, [dx, dy], from + (extent * k) / count));
    if (k < count - 1)
      pieces = pieces.flatMap((piece) =>
        clipSlice(piece, [-dx, -dy], -(from + (extent * (k + 1)) / count)),
      );
    for (const piece of pieces) {
      if (piece.ring.length >= 3 && ringArea(piece.ring) >= 1)
        slices.push(...splitTerrace(piece, street, heightAt, depth + 1));
    }
  }
  return slices;
}

interface CutNode {
  point: Vec2;
  edge: number;
  crossing: "enter" | "exit" | undefined;
}

function clipSlice(slice: TerraceSlice, [dx, dy]: Vec2, limit: number): TerraceSlice[] {
  const { ring, edges } = slice;
  const n = ring.length;
  const side = ring.map(([x, y]) => x * dx + y * dy - limit);
  if (side.every((value) => value >= 0)) return [slice];
  if (side.every((value) => value < 0)) return [];
  const nodes: CutNode[] = [];
  ring.forEach((a, i) => {
    const j = (i + 1) % n;
    const b = ring[j]!;
    if (side[i]! >= 0) nodes.push({ point: a, edge: edges[i]!, crossing: undefined });
    if (side[i]! >= 0 === side[j]! >= 0) return;
    const t = side[i]! / (side[i]! - side[j]!);
    const point: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    nodes.push(
      side[i]! >= 0
        ? { point, edge: CUT, crossing: "exit" }
        : { point, edge: edges[i]!, crossing: "enter" },
    );
  });
  const crossings = nodes
    .filter((node) => node.crossing)
    .sort((p, q) => p.point[1] * dx - p.point[0] * dy - (q.point[1] * dx - q.point[0] * dy));
  const partner = new Map<CutNode, CutNode>();
  for (let k = 0; k + 1 < crossings.length; k += 2) {
    const [p, q] = [crossings[k]!, crossings[k + 1]!];
    if (p.crossing === q.crossing) return [slice];
    partner.set(p.crossing === "exit" ? p : q, p.crossing === "exit" ? q : p);
  }
  const visited = new Set<CutNode>();
  const pieces: TerraceSlice[] = [];
  for (const first of nodes) {
    if (first.crossing !== "enter" || visited.has(first)) continue;
    const piece: TerraceSlice = { ring: [], edges: [] };
    let k = nodes.indexOf(first);
    for (let guard = 0; guard <= nodes.length && !visited.has(nodes[k]!); guard++) {
      const node = nodes[k]!;
      visited.add(node);
      piece.ring.push(node.point);
      piece.edges.push(node.edge);
      const next = node.crossing === "exit" ? partner.get(node) : undefined;
      k = next ? nodes.indexOf(next) : (k + 1) % nodes.length;
    }
    pieces.push(piece);
  }
  return pieces;
}

function facesStreet(a: Vec2, b: Vec2, isStreet: (x: number, y: number) => boolean): boolean {
  const [dx, dy] = direction(a, b);
  return isStreet((a[0] + b[0]) / 2 + dy * STREET_REACH, (a[1] + b[1]) / 2 - dx * STREET_REACH);
}

function extrude(ring: Vec2[], from: number, to: number, lift: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shapeOf(ring), {
    depth: to - from,
    bevelEnabled: false,
    UVGenerator: wallUv(lift),
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, from, 0);
  return geometry;
}

function setWallFacades(
  geometry: BufferGeometry,
  ring: readonly Vec2[],
  wallFacade: (wall: number) => [number, number],
): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const facade = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 3) {
    let value = PLAIN;
    if (Math.abs(normal.getY(i)) < 0.5) {
      const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
      const y = -(position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
      value = wallFacade(nearestWall(ring, x, y));
    }
    for (let k = 0; k < 3; k++) facade.set(value, (i + k) * 2);
  }
  geometry.setAttribute("facade", new BufferAttribute(facade, 2));
}

function nearestWall(ring: readonly Vec2[], x: number, y: number): number {
  let best = 0;
  let distance = Infinity;
  ring.forEach((a, i) => {
    const d = distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!);
    if (d < distance) [best, distance] = [i, d];
  });
  return best;
}

function setPavement(geometry: BufferGeometry, heightAt: (x: number, y: number) => number): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const pavement = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(normal.getY(i)) >= 0.5) continue;
    const ground = heightAt(position.getX(i), -position.getZ(i));
    pavement[i] = position.getY(i) - ground - uv.getY(i);
  }
  geometry.setAttribute("pavement", new BufferAttribute(pavement, 1));
}

function plinth(
  ring: Vec2[],
  walls: readonly Wall[],
  bottom: number,
  start: number,
  style: FacadeStyle,
  heightAt: (x: number, y: number) => number,
): BufferGeometry | undefined {
  const stone = plinthStone(style);
  const wallColor = new Color(style.wall);
  const storey = storeyHeight(style);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const quads: Quad[] = [];
  walls.forEach((wall, i) => {
    if (wall.cut) return;
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const span = wallSpan(Math.hypot(b[0] - a[0], b[1] - a[1]));
    const storeys = Math.max(0, Math.floor((start - wall.high - BASEMENT_SILL) / storey));
    const sill = start - storeys * storey;
    const face = (
      from: number,
      to: number,
      lift: number,
      color: Color,
      facade: [number, number],
      surface: WallSurface,
    ) =>
      quads.push({
        corners: [at(a, from), at(b, from), at(b, to), at(a, to)],
        uv: faceUv(span, from + lift, to + lift),
        color,
        facade,
        surface,
      });
    face(bottom, sill, -start, stone, PLAIN, WALL_SURFACE.stone);
    if (storeys > 0)
      face(
        sill,
        start,
        storeys * storey - start,
        wallColor,
        [style.windows, NO_ATLAS],
        KIND_SURFACE[style.kind],
      );
  });
  const geometry = quadGeometry(quads);
  if (geometry) setPavement(geometry, heightAt);
  return geometry;
}

function plinthStone(style: FacadeStyle): Color {
  return new Color(style.wall).lerp(PLINTH_STONE, 0.75).multiplyScalar(0.85);
}

function coping(
  ring: Vec2[],
  spans: readonly Span[][],
  start: number,
  style: FacadeStyle,
): BufferGeometry | undefined {
  const outer = slabRing(ring, spans, COPING_OVERHANG);
  const color = plinthStone(style).multiplyScalar(COPING_TONE);
  const low = start - COPING_DEPTH;
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const quads: Quad[] = [];
  for (const [oa, ob, ra, rb] of slabPieces(ring, outer, spans)) {
    quads.push(
      {
        corners: [at(oa, low), at(ob, low), at(ob, start), at(oa, start)],
        uv: FLAT_UV,
        color,
        facade: PLAIN,
      },
      {
        corners: [at(oa, start), at(ob, start), at(rb, start), at(ra, start)],
        uv: FLAT_UV,
        color,
        facade: PLAIN,
      },
    );
  }
  return quadGeometry(quads);
}

export interface PitchedRoof {
  ring: Vec2[];
  rise: number;
}

export function roofOutline(
  ring: readonly Vec2[],
  party: ReadonlySet<number>,
  shape: FacadeStyle["roofShape"],
): PitchedRoof | undefined {
  if (shape === "flat" || ring.length > ROOF_MAX_CORNERS) return undefined;
  const half = minimumWidth(ring, party) / 2;
  if (!Number.isFinite(half)) return undefined;
  let inset =
    shape === "pitched"
      ? Math.min(PITCH_MAX_INSET, half - PITCH_RIDGE)
      : Math.min(MANSARD_INSET, half * 0.5);
  for (let attempt = 0; attempt < ROOF_TRIES && inset > 0.4; attempt++, inset *= 0.6) {
    const inner = insetRing(
      ring,
      ring.map((_, i) => (party.has(i) ? 0 : inset)),
    );
    if (!inner || !sameShape(ring, inner)) continue;
    return { ring: inner, rise: shape === "pitched" ? inset * PITCH_SLOPE : MANSARD_RISE };
  }
  return undefined;
}

function minimumWidth(ring: readonly Vec2[], party: ReadonlySet<number>): number {
  let width = Infinity;
  for (let i = 0; i < ring.length; i++) {
    if (party.has(i)) continue;
    const a = ring[i]!;
    const [dx, dy] = direction(a, ring[(i + 1) % ring.length]!);
    const reach = ring.reduce(
      (max, p) => Math.max(max, (p[0] - a[0]) * -dy + (p[1] - a[1]) * dx),
      0,
    );
    if (reach > 1e-3) width = Math.min(width, reach);
  }
  return width;
}

function insetRing(ring: readonly Vec2[], distances: readonly number[]): Vec2[] | undefined {
  const n = ring.length;
  const units = ring.map((a, i) => direction(a, ring[(i + 1) % n]!));
  const result: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i - 1 + n) % n;
    const [ux, uy] = units[j]!;
    const [vx, vy] = units[i]!;
    const ax = ring[i]![0] - uy * distances[j]!;
    const ay = ring[i]![1] + ux * distances[j]!;
    const bx = ring[i]![0] - vy * distances[i]!;
    const by = ring[i]![1] + vx * distances[i]!;
    const cross = ux * vy - uy * vx;
    if (Math.abs(cross) < 1e-6) {
      if (Math.abs(distances[i]! - distances[j]!) > 1e-6) return undefined;
      result.push([bx, by]);
      continue;
    }
    const s = ((bx - ax) * vy - (by - ay) * vx) / cross;
    result.push([ax + ux * s, ay + uy * s]);
  }
  return result;
}

function sameShape(ring: readonly Vec2[], inner: readonly Vec2[]): boolean {
  if (selfCrossing(inner)) return false;
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const p = inner[i]!;
    const q = inner[(i + 1) % inner.length]!;
    return (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) > -1e-6;
  });
}

function selfCrossing(ring: readonly Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(ring[i]!, ring[(i + 1) % n]!, ring[j]!, ring[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const side = (p: Vec2, q: Vec2, r: Vec2) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

interface Gable {
  crest: number;
  rake: [Vec2, number][];
  outward: Vec2;
  probe: Vec2;
  stone: Color;
}

interface Roof {
  geometry: BufferGeometry;
  rise: number;
  top: Vec2[];
  gables: Gable[];
  heightAt: HeightOnRoof;
}

type HeightOnRoof = (x: number, y: number) => number | undefined;

interface RoofDeck {
  height: number;
  heightAt: HeightOnRoof;
}

const along = (from: Vec2, [dx, dy]: Vec2, [x, y]: Vec2) => (x - from[0]) * dx + (y - from[1]) * dy;

function roofGeometry(
  ring: Vec2[],
  party: ReadonlySet<number>,
  { foot, eaves, start }: { foot: number; eaves: number; start: number },
  style: FacadeStyle,
): Roof | undefined {
  const outline = roofOutline(ring, party, style.roofShape);
  if (!outline) return undefined;
  const { ring: inner, rise } = outline;
  const ridge = eaves + rise;
  const tiles = new Color(style.roof);
  const tileSurface = roofSurface(style.roof);
  const gable = new Color(style.wall);
  const wall = KIND_SURFACE[style.kind];
  const stone = plinthStone(style);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const gables: Gable[] = [];
  const quads: Quad[] = [];
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length;
    const b = ring[j]!;
    const d = direction(a, b);
    const corners: [Vec2, number][] = [
      [a, eaves],
      [b, eaves],
      [inner[j]!, ridge],
      [inner[i]!, ridge],
    ];
    if (party.has(i)) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const scale = wallSpan(length) / length;
      const outward: Vec2 = [d[1], -d[0]];
      gables.push({
        crest: ridge,
        rake: [corners[0]!, corners[3]!, corners[2]!, corners[1]!],
        outward,
        probe: [
          (a[0] + b[0]) / 2 + outward[0] * GABLE_PROBE,
          (a[1] + b[1]) / 2 + outward[1] * GABLE_PROBE,
        ],
        stone,
      });
      const face = (points: [Vec2, number][]): Quad => ({
        corners: points.map(([p, h]) => at(p, h)),
        uv: points.map(([p, h]) => [along(a, d, p) * scale, h - start]),
        color: gable,
        facade: PLAIN,
        surface: wall,
      });
      quads.push(face(corners));
      if (eaves > foot)
        quads.push(
          face([
            [a, foot],
            [b, foot],
            [b, eaves],
            [a, eaves],
          ]),
        );
      return;
    }
    const up: Vec2 = [-d[1], d[0]];
    quads.push({
      corners: corners.map(([p, h]) => at(p, h)),
      uv: corners.map(([p, h]) => [along(a, d, p), Math.hypot(along(a, up, p), h - eaves)]),
      color: tiles,
      facade: PLAIN,
      surface: tileSurface,
    });
  });
  const cap = ShapeUtils.triangulateShape(
    inner.map(([x, y]) => new Vector2(x, y)),
    [],
  );
  const deck =
    style.roofShape === "mansard"
      ? { color: ZINC, surface: WALL_SURFACE.zinc }
      : { color: tiles.clone().multiplyScalar(0.9), surface: tileSurface };
  for (const triangle of cap) {
    const [a, b, c] = triangle.map((k) => inner[k]!) as [Vec2, Vec2, Vec2];
    const upward = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    const points = upward ? [a, b, c] : [a, c, b];
    quads.push({
      corners: points.map((p) => at(p, ridge)),
      uv: points.map(planUv),
      facade: PLAIN,
      ...deck,
    });
  }
  const geometry = quadGeometry(quads);
  if (!geometry) return undefined;
  const heightAt = surfaceUnder(quads);
  return { geometry, rise, top: inner, gables, heightAt };
}

function surfaceUnder(quads: readonly Quad[]): HeightOnRoof {
  const triangles = quads.flatMap(({ corners }) =>
    (corners.length === 3 ? [0] : [0, 1]).map(
      (k) => [corners[0]!, corners[k + 1]!, corners[k + 2]!] as const,
    ),
  );
  return (x, y) => {
    let best: number | undefined;
    for (const [[ax, ah, az], [bx, bh, bz], [cx, ch, cz]] of triangles) {
      const [ay, by, cy] = [-az, -bz, -cz];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area;
      const v = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area;
      const w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      const height = u * ah + v * bh + w * ch;
      best = best === undefined ? height : Math.max(best, height);
    }
    return best;
  };
}

export const planUv = ([x, y]: Vec2): [number, number] => [x, -y];

export function parapetRing(ring: readonly Vec2[], party: ReadonlySet<number>): Vec2[] {
  return overhangRing(
    ring,
    ring.map((_, i) => (party.has(i) ? 0 : PARAPET_OVERHANG)),
  );
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function slabRing(ring: readonly Vec2[], spans: readonly Span[][], overhang: number): Vec2[] {
  return overhangRing(
    ring,
    spans.map((open) => (open.length === 0 ? 0 : overhang)),
  );
}

function unfolded(ring: readonly Vec2[], spans: readonly Span[][], overhang: number): Span[][] {
  const outer = slabRing(ring, spans, overhang);
  return spans.map((open, i) => {
    const j = (i + 1) % ring.length;
    const along =
      (outer[j]![0] - outer[i]![0]) * (ring[j]![0] - ring[i]![0]) +
      (outer[j]![1] - outer[i]![1]) * (ring[j]![1] - ring[i]![1]);
    const length = (ring[j]![0] - ring[i]![0]) ** 2 + (ring[j]![1] - ring[i]![1]) ** 2;
    return along >= length / 2 ? open : [];
  });
}

function slabPieces(
  ring: readonly Vec2[],
  outer: readonly Vec2[],
  spans: readonly Span[][],
): [Vec2, Vec2, Vec2, Vec2][] {
  const between = (p: Vec2, q: Vec2, t: number): Vec2 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return spans.flatMap((open, i) => {
    const j = (i + 1) % ring.length;
    const [oa, ob, ra, rb] = [outer[i]!, outer[j]!, ring[i]!, ring[j]!];
    return open.map(([from, to]): [Vec2, Vec2, Vec2, Vec2] => [
      between(oa, ob, from),
      between(oa, ob, to),
      between(ra, rb, from),
      between(ra, rb, to),
    ]);
  });
}

function overhangRing(ring: readonly Vec2[], overhangs: readonly number[]): Vec2[] {
  const n = ring.length;
  return offsetEdges(ring, overhangs).map((corner, i) => {
    const [x, y] = ring[i]!;
    const limit = Math.SQRT2 * Math.max(overhangs[i]!, overhangs[(i - 1 + n) % n]!);
    const reach = Math.hypot(corner[0] - x, corner[1] - y);
    if (reach <= limit) return corner;
    return [x + ((corner[0] - x) * limit) / reach, y + ((corner[1] - y) * limit) / reach];
  });
}

interface ParapetShape {
  low: number;
  high: number;
  overhang: number;
  soffit: boolean;
  band?: { surface: WallSurface; start: number };
}

function parapet(
  ring: Vec2[],
  spans: readonly Span[][],
  style: FacadeStyle,
  { low, high, overhang, soffit, band }: ParapetShape,
): BufferGeometry[] {
  if (spans.every((open) => open.length === 0)) return [];
  const outer = slabRing(ring, spans, overhang);
  const trim = new Color(style.trim);
  const shadow = trim.clone().multiplyScalar(0.62);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const flat = FLAT_UV;
  const quads: Quad[] = [];
  for (const [oa, ob, ra, rb] of slabPieces(ring, outer, spans)) {
    const span = wallSpan(Math.hypot(ob[0] - oa[0], ob[1] - oa[1]));
    quads.push({
      corners: [at(oa, low), at(ob, low), at(ob, high), at(oa, high)],
      uv: band ? faceUv(span, low - band.start, high - band.start) : flat,
      color: trim,
      facade: PLAIN,
      surface: band?.surface,
    });
    if (overhang > 0)
      quads.push({
        corners: [at(oa, high), at(ob, high), at(rb, high), at(ra, high)],
        uv: flat,
        color: trim,
        facade: PLAIN,
      });
    if (soffit) {
      quads.push({
        corners: [at(ra, low), at(rb, low), at(ob, low), at(oa, low)],
        uv: flat,
        color: shadow,
        facade: PLAIN,
      });
    }
  }
  const geometry = quadGeometry(quads);
  return geometry ? [geometry] : [];
}

const faceUv = (span: number, from: number, to: number): [number, number][] => [
  [0, from],
  [span, from],
  [span, to],
  [0, to],
];

const FLAT_UV: [number, number][] = [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];

export interface Quad {
  corners: [number, number, number][];
  uv: [number, number][];
  color: Color;
  facade: [number, number];
  surface?: WallSurface;
}

export function quadGeometry(quads: readonly Quad[]): BufferGeometry | undefined {
  if (quads.length === 0) return undefined;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const facades: number[] = [];
  const surfaces: number[] = [];
  for (const quad of quads) {
    for (const k of quad.corners.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
      positions.push(...quad.corners[k]!);
      uvs.push(...quad.uv[k]!);
      colors.push(quad.color.r, quad.color.g, quad.color.b);
      facades.push(...quad.facade);
      surfaces.push(quad.surface ?? WALL_SURFACE.plain);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("facade", new BufferAttribute(new Float32Array(facades), 2));
  geometry.setAttribute("wallSurface", new BufferAttribute(new Float32Array(surfaces), 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function streetFacingEdges(
  ring: readonly Vec2[],
  isStreet: (x: number, y: number) => boolean,
  party: ReadonlySet<number> = new Set(),
): [Vec2, Vec2][] {
  const edges: [Vec2, Vec2][] = [];
  for (let i = 0; i < ring.length; i++) {
    if (party.has(i)) continue;
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length >= AWNING_MIN_WALL && facesStreet(a, b, isStreet)) edges.push([a, b]);
  }
  return edges;
}

function shopAwnings(
  ring: Vec2[],
  style: FacadeStyle,
  { roads }: BuildingContext,
  party: ReadonlySet<number>,
  ground: number,
): BufferGeometry | undefined {
  const color = new Color(style.awning);
  const under = color.clone().multiplyScalar(0.55);
  const quads: Quad[] = [];
  for (const [a, b] of streetFacingEdges(ring, (x, y) => roads.near(x, y, STREET_REACH), party)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = direction(a, b);
    const units = Math.min(3, Math.max(1, Math.floor(length / AWNING_UNIT)));
    const pitch = length / units;
    const width = Math.min(4.4, pitch - 0.7);
    for (let unit = 0; unit < units; unit++) {
      const s = (unit + 0.5) * pitch;
      const cx = a[0] + dx * s;
      const cy = a[1] + dy * s;
      if (hash2(cx, cy, 17) > AWNING_KEEP) continue;
      const at = (along: number, out: number, height: number): [number, number, number] => [
        cx + dx * along + dy * out,
        ground + height,
        -(cy + dy * along - dx * out),
      ];
      const h0 = -width / 2;
      const h1 = width / 2;
      const overRoad = (out: number) =>
        [h0, 0, h1].some((along) =>
          roads.near(cx + dx * along + dy * out, cy + dy * along - dx * out, AWNING_KERB_GAP),
        );
      let depth = AWNING_DEPTH;
      while (depth >= AWNING_MIN_DEPTH && overRoad(depth)) depth -= AWNING_DEPTH_STEP;
      if (depth < AWNING_MIN_DEPTH) continue;
      const low = AWNING_TOP - (AWNING_DROP * depth) / AWNING_DEPTH;
      const slope = [
        at(h0, 0.05, AWNING_TOP),
        at(h0, depth, low),
        at(h1, depth, low),
        at(h1, 0.05, AWNING_TOP),
      ];
      const valance = [
        at(h0, depth, low),
        at(h0, depth, low - AWNING_VALANCE),
        at(h1, depth, low - AWNING_VALANCE),
        at(h1, depth, low),
      ];
      const stripeUv: [number, number][] = [
        [0, 0.2],
        [0, 0.2],
        [width, 0.2],
        [width, 0.2],
      ];
      quads.push({ corners: slope, uv: stripeUv, color, facade: [ATLAS_ROWS.awning, NO_ATLAS] });
      quads.push({ corners: valance, uv: stripeUv, color, facade: [ATLAS_ROWS.awning, NO_ATLAS] });
      quads.push({
        corners: [slope[0]!, slope[3]!, slope[2]!, slope[1]!],
        uv: stripeUv,
        color: under,
        facade: PLAIN,
      });
    }
  }
  return quadGeometry(quads);
}

function roofDetail(
  ring: Vec2[],
  deck: RoofDeck,
  style: FacadeStyle,
  start: number,
  height: number,
  roof: { rise: number; top: Vec2[] } | undefined,
): { chimneys: BufferGeometry[]; boxes: BufferGeometry[] } {
  const chimneys: BufferGeometry[] = [];
  const boxes: BufferGeometry[] = [];
  const rise = roof?.rise ?? 0;
  if (style.roofDetail === "chimneys") {
    const angle = longestEdgeAngle(ring);
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const back = ring.reduce((best, point) => {
      const along = point[0] * dx + point[1] * dy;
      return along < best[0] * dx + best[1] * dy ? point : best;
    }, ring[0]!);
    const centre = ringCentroid(ring);
    const span = ring.reduce(
      (max, p) => Math.max(max, (p[0] - back[0]) * dx + (p[1] - back[1]) * dy),
      0,
    );
    for (const t of [0.2, 0.8]) {
      const along = span * t;
      const px = back[0] + dx * along;
      const py = back[1] + dy * along;
      const x = px + (centre[0] - px) * 0.35;
      const y = py + (centre[1] - py) * 0.35;
      const stack = chimney(boxRing([x, y], angle, CHIMNEY_SIZE), deck, start);
      if (stack) chimneys.push(stack);
    }
  }
  const flatTop = rise === 0 ? ring : style.roofShape === "mansard" ? roof?.top : undefined;
  if (style.roofDetail === "none" || !flatTop || height <= 8) return { chimneys, boxes };
  const deckColor = rise === 0 ? `#${feltColor(style.roof).getHexString()}` : style.roof;
  const furniture = roofFurniture(flatTop, deckColor);
  for (const box of [...roofPatches(flatTop, deckColor), ...furniture])
    boxes.push(roofBox(box, deck.height, start));
  if (furniture.length === 0 && style.roofDetail === "plant") {
    const frame = roofFrame(flatTop);
    const size: [number, number, number] = [3, 1.4, 2.2];
    if (frame.inside(0, 0, size[0] / 2, size[2] / 2) && frame.area > 150) {
      const plant: RoofBox = {
        at: frame.world(0, 0),
        angle: frame.angle,
        size,
        color: PLANT_COLOR,
        surface: WALL_SURFACE.stucco,
      };
      boxes.push(roofBox(plant, deck.height, start));
    }
  }
  return { chimneys, boxes };
}

export interface RoofBox {
  at: Vec2;
  angle: number;
  size: [number, number, number];
  color: string;
  surface: WallSurface;
}

interface Placed {
  u: number;
  v: number;
  halfU: number;
  halfV: number;
}

interface RoofFrame {
  area: number;
  angle: number;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  roll: (salt: number) => number;
  world: (u: number, v: number) => Vec2;
  inside: (u: number, v: number, halfU: number, halfV: number) => boolean;
}

function roofFrame(ring: Vec2[]): RoofFrame {
  const angle = longestEdgeAngle(ring);
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const [cx, cy] = ringCentroid(ring);
  const local = ring.map(([x, y]) => [
    (x - cx) * ux + (y - cy) * uy,
    -(x - cx) * uy + (y - cy) * ux,
  ]);
  const world = (u: number, v: number): Vec2 => [cx + u * ux - v * uy, cy + u * uy + v * ux];
  return {
    area: ringArea(ring),
    angle,
    uMin: Math.min(...local.map((p) => p[0]!)),
    uMax: Math.max(...local.map((p) => p[0]!)),
    vMin: Math.min(...local.map((p) => p[1]!)),
    vMax: Math.max(...local.map((p) => p[1]!)),
    roll: (salt) => hash2(cx, cy, salt),
    world,
    inside: (u, v, halfU, halfV) =>
      local.every(([pu, pv]) => Math.abs(pu! - u) >= halfU || Math.abs(pv! - v) >= halfV) &&
      [
        [u, v],
        [u - halfU, v - halfV],
        [u + halfU, v - halfV],
        [u + halfU, v + halfV],
        [u - halfU, v + halfV],
        [u, v - halfV],
        [u, v + halfV],
      ].every(([pu, pv]) => pointInPolygon(...world(pu!, pv!), ring)),
  };
}

function bandCount(frame: RoofFrame): number {
  if (frame.area < BANDED_ROOF_AREA) return 0;
  return Math.min(MAX_BANDS, 2 + Math.floor(frame.area / BAND_AREA));
}

function tone(color: string, factor: number): string {
  return `#${new Color(color).multiplyScalar(factor).getHexString()}`;
}

export function roofPatches(ring: Vec2[], roof: string): RoofBox[] {
  const frame = roofFrame(ring);
  const bands = bandCount(frame);
  const width = (frame.uMax - frame.uMin) / bands;
  const across = frame.vMax - frame.vMin;
  const v = (frame.vMin + frame.vMax) / 2;
  const shift = Math.floor(frame.roll(25) * BAND_TONES.length);
  const patches: RoofBox[] = [];
  for (let k = 0; k < bands; k++) {
    const u = frame.uMin + width * (k + 0.5);
    const halfU = width / 2 - BAND_GAP;
    const span = BAND_SPANS.find((t) => frame.inside(u, v, halfU, (across * t) / 2));
    if (halfU <= 0 || span === undefined) continue;
    patches.push({
      at: frame.world(u, v),
      angle: frame.angle,
      size: [halfU * 2, PATCH_RISE, across * span],
      color: tone(roof, BAND_TONES[(k + shift) % BAND_TONES.length]!),
      surface: WALL_SURFACE.plain,
    });
  }
  return patches;
}

export function roofFurniture(ring: Vec2[], roof: string): RoofBox[] {
  const frame = roofFrame(ring);
  const { area, angle, uMin, uMax, vMin, vMax, roll, world } = frame;
  if (area < BIG_ROOF_AREA) return [];
  const placed: Placed[] = [];
  const boxes: RoofBox[] = [];
  const tryPlace = (
    u: number,
    v: number,
    size: [number, number, number],
    color: string,
    surface: WallSurface = WALL_SURFACE.plain,
  ) => {
    const halfU = size[0] / 2 + ROOF_MARGIN;
    const halfV = size[2] / 2 + ROOF_MARGIN;
    const clear = placed.every(
      (other) =>
        Math.abs(other.u - u) > other.halfU + halfU - ROOF_MARGIN ||
        Math.abs(other.v - v) > other.halfV + halfV - ROOF_MARGIN,
    );
    if (!clear || !frame.inside(u, v, halfU, halfV)) return false;
    placed.push({ u, v, halfU, halfV });
    boxes.push({ at: world(u, v), angle, size, color, surface });
    return true;
  };
  const along = (t: number) => uMin + (uMax - uMin) * t;
  const across = (t: number) => vMin + (vMax - vMin) * t;

  const bands = bandCount(frame);
  const ridge = tone(roof, RIDGE_TONE);
  for (let k = 1; k < bands; k++) {
    const u = along(k / bands);
    BAND_SPANS.some((t) =>
      tryPlace(u, across(0.5), [RIDGE_SIZE[0], RIDGE_SIZE[1], (vMax - vMin) * t - 2], ridge),
    );
  }
  const lift = (u: number, v: number) => tryPlace(u, v, LIFT_SIZE, LIFT_COLOR, WALL_SURFACE.stucco);
  if (!lift(along(0.2 + 0.6 * roll(21)), across(0.3 + 0.4 * roll(22)))) lift(0, 0);
  const strips =
    area < CROWDED_ROOF_AREA
      ? Number(roll(23) < 0.6)
      : Math.min(MAX_SKYLIGHTS, 1 + Math.floor((area / SKYLIGHT_AREA) * (0.5 + roll(23))));
  const length = Math.min(SKYLIGHT_MAX, (uMax - uMin) * 0.45);
  const strip: [number, number, number] = [length, SKYLIGHT_SIZE[0], SKYLIGHT_SIZE[1]];
  for (let k = 0, count = 0; length > 3 && k < SKYLIGHT_SLOTS.length && count < strips; k++) {
    if (
      tryPlace(along(SKYLIGHT_SLOTS[k]![0]), across(SKYLIGHT_SLOTS[k]![1]), strip, SKYLIGHT_COLOR)
    )
      count++;
  }
  const plants = Math.min(MAX_PLANTS, 1 + Math.floor((area / PLANT_AREA) * (0.5 + roll(24))));
  for (let k = 0, count = 0; k < plants * 2 && count < plants; k++) {
    const plant = tryPlace(
      along(roll(30 + k)),
      across(roll(50 + k)),
      PLANT_SIZE,
      PLANT_COLOR,
      WALL_SURFACE.stucco,
    );
    if (plant) count++;
  }
  return boxes;
}

function roofEdge(
  ring: Vec2[],
  top: number,
  style: FacadeStyle,
  party: ReadonlySet<number>,
): BufferGeometry[] {
  const inner = insetRing(
    ring,
    ring.map(() => ROOF_EDGE_INSET),
  );
  if (!inner || !sameShape(ring, inner)) return [];
  const trim = new Color(style.trim);
  const inside = trim.clone().multiplyScalar(0.8);
  const high = top + ROOF_EDGE_RISE;
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const quads: Quad[] = [];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const [oa, ob, ia, ib] = [ring[i]!, ring[j]!, inner[i]!, inner[j]!];
    quads.push(
      {
        corners: [at(oa, high), at(ob, high), at(ib, high), at(ia, high)],
        uv: FLAT_UV,
        color: trim,
        facade: PLAIN,
      },
      {
        corners: [at(ia, high), at(ib, high), at(ib, top), at(ia, top)],
        uv: FLAT_UV,
        color: inside,
        facade: PLAIN,
      },
    );
    if (!party.has(i)) {
      quads.push({
        corners: [at(oa, top), at(ob, top), at(ob, high), at(oa, high)],
        uv: FLAT_UV,
        color: trim,
        facade: PLAIN,
      });
    }
  }
  const geometry = quadGeometry(quads);
  return geometry ? [geometry] : [];
}

function boxRing(
  [x, y]: Vec2,
  angle: number,
  [width, , depth]: readonly [number, number, number],
): Vec2[] {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const corner = (u: number, v: number): Vec2 => [
    x + (dx * u * width - dy * v * depth) / 2,
    y + (dy * u * width + dx * v * depth) / 2,
  ];
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

function boxQuads(
  ring: readonly Vec2[],
  feet: readonly number[],
  high: number,
  start: number,
  color: Color,
  surface: WallSurface,
): { sides: Quad[]; top: Quad } {
  const at = ([px, py]: Vec2, h: number): [number, number, number] => [px, h, -py];
  const sides = ring.map((a, i): Quad => {
    const j = (i + 1) % ring.length;
    const b = ring[j]!;
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return {
      corners: [at(a, feet[i]!), at(b, feet[j]!), at(b, high), at(a, high)],
      uv: [
        [0, feet[i]! - start],
        [span, feet[j]! - start],
        [span, high - start],
        [0, high - start],
      ],
      color,
      facade: PLAIN,
      surface,
    };
  });
  const top: Quad = {
    corners: ring.map((p) => at(p, high)),
    uv: ring.map(planUv),
    color: color.clone().multiplyScalar(0.85),
    facade: PLAIN,
    surface,
  };
  return { sides, top };
}

function roofBox(
  { at, angle, size, color, surface }: RoofBox,
  base: number,
  start: number,
): BufferGeometry {
  const ring = boxRing(at, angle, size);
  const feet = ring.map(() => base);
  const { sides, top } = boxQuads(ring, feet, base + size[1], start, new Color(color), surface);
  return quadGeometry([...sides, top])!;
}

function chimney(ring: Vec2[], deck: RoofDeck, start: number): BufferGeometry | undefined {
  const feet = ring.map(([x, y]) => deck.heightAt(x, y));
  if (!feet.every((foot) => foot !== undefined)) return undefined;
  const high = deck.height + CHIMNEY_STACK;
  const { sides, top } = boxQuads(ring, feet, high, start, CHIMNEY_COLOR, WALL_SURFACE.brick);
  return quadGeometry([...sides, { ...top, color: PLINTH_STONE, surface: WALL_SURFACE.stone }]);
}

export function feltColor(roof: string): Color {
  return FELT.clone().lerp(new Color(roof), FELT_ROOF_SHARE);
}

function paint(geometry: BufferGeometry, wall: Color, roof: Color): void {
  const normals = geometry.getAttribute("normal");
  const colors = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const color = normals.getY(i) > 0.5 ? roof : wall;
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
}

function chunkKey(ring: readonly Vec2[]): string {
  const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
  const cy = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
  return `${Math.floor(cx / CHUNK_SIZE)},${Math.floor(cy / CHUNK_SIZE)}`;
}

function buildBuildingChunks(
  buildings: readonly Building[],
  roads: readonly Road[],
  surface: CitySurface,
  decor: BuildingDecor,
  skipped: ReadonlySet<number> = new Set(decor.hidden),
  ceilings: ReadonlyMap<number, number> = new Map(),
): { chunks: BufferGeometry[]; drawnTops: Map<number, number> } {
  const footprints = new SpatialGrid<Vec2[]>(32);
  buildings.forEach(({ footprint }, index) => {
    if (skipped.has(index) || footprint.length === 0) return;
    const xs = footprint.map(([x]) => x);
    const ys = footprint.map(([, y]) => y);
    footprints.insertBox(
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
      footprint,
    );
  });
  const context: BuildingContext = {
    roads: new RoadIndex(roads),
    surface,
    detail: decor.detail ?? FULL_DETAIL,
    footprints,
  };
  const chunks = new Map<string, BufferGeometry[]>();
  const drawnTops = new Map<number, number>();
  const outlines = new SpatialGrid<RoofLine>(32);
  const gables: [Gable, RoofLine, BufferGeometry[]][] = [];
  const exposures: [Exposure, RoofLine, BufferGeometry[]][] = [];
  const add = (
    building: Building,
    style: FacadeStyle,
    landmark: boolean,
    index: number,
    ceiling?: number,
  ) => {
    const { record } = decor;
    const drawn = buildingParts(
      building,
      style,
      record ? { ...context, record: (piece) => record(index, piece) } : context,
      landmark,
      ceiling,
    );
    if (drawn.top !== undefined) drawnTops.set(index, drawn.top);
    if (drawn.parts.length === 0) return;
    const key = chunkKey(building.footprint);
    const list = chunks.get(key) ?? [];
    list.push(...drawn.parts);
    chunks.set(key, list);
    for (const outline of drawn.outlines) outlines.insertBox(...outline.box, outline);
    for (const [gable, outline] of drawn.gables) gables.push([gable, outline, list]);
    for (const [exposure, outline] of drawn.exposures) exposures.push([exposure, outline, list]);
  };
  buildings.forEach((building, index) => {
    if (skipped.has(index)) return;
    const ceiling = ceilings.get(index);
    const restyle = decor.restyled?.get(index);
    if (!restyle) return add(building, facadeStyle(building), false, index, ceiling);
    const shaped = { ...building, height: restyle.height };
    add(shaped, facadeStyle(shaped, restyle.facade), true, index, ceiling);
  });
  for (const [gable, own, list] of gables) {
    const [px, py] = gable.probe;
    const neighbour = Math.max(
      -Infinity,
      ...[...outlines.near(px, py, 0)]
        .filter((outline) => outline !== own && pointInPolygon(px, py, outline.ring))
        .map((outline) => outline.crest),
    );
    if (gable.crest - neighbour <= GABLE_EXPOSURE) continue;
    const part = gableCoping(gable);
    if (part) list.push(part);
  }
  for (const [exposure, outline, list] of exposures) {
    const crown = crownExposedWalls(exposure, outline, outlines);
    crown.forEach(fillBlankAttributes);
    list.push(...crown);
  }
  return {
    chunks: [...chunks.values()].flatMap((parts) => mergeAndDispose(parts) ?? []),
    drawnTops,
  };
}

function gableCoping({ rake, outward: [nx, ny], stone }: Gable): BufferGeometry | undefined {
  const [overhang, depth] = GABLE_COPING;
  const at = ([x, y]: Vec2, side: number, h: number): [number, number, number] => [
    x + nx * overhang * side,
    h,
    -(y + ny * overhang * side),
  ];
  const start = rake[0]![0];
  const quads: Quad[] = [];
  for (let k = 1; k < rake.length; k++) {
    const [p, low] = rake[k - 1]!;
    const [q, high] = rake[k]!;
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-3) continue;
    const [u0, u1] = [
      Math.hypot(p[0] - start[0], p[1] - start[1]),
      Math.hypot(q[0] - start[0], q[1] - start[1]),
    ];
    const uv: [number, number][] = [
      [u0, low],
      [u1, high],
      [u1, high + depth],
      [u0, low + depth],
    ];
    quads.push(
      {
        corners: [at(p, 1, low), at(q, 1, high), at(q, 1, high + depth), at(p, 1, low + depth)],
        uv,
        color: stone,
        facade: PLAIN,
        surface: WALL_SURFACE.stone,
      },
      {
        corners: [
          at(p, 1, low + depth),
          at(q, 1, high + depth),
          at(q, -1, high + depth),
          at(p, -1, low + depth),
        ],
        uv: [uv[3]!, uv[2]!, uv[2]!, uv[3]!],
        color: stone,
        facade: PLAIN,
        surface: WALL_SURFACE.stone,
      },
    );
  }
  const geometry = quadGeometry(quads);
  if (geometry) fillBlankAttributes(geometry);
  return geometry;
}

function mergeAndDispose(parts: BufferGeometry[]): BufferGeometry | undefined {
  if (parts.length === 0) return undefined;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) return undefined;
  merged.computeBoundingSphere();
  return merged;
}

type HeightAt = (x: number, y: number) => number;

export type Section = readonly [offset: number, lift: number];

export const ROAD_DRAW_ORDER: readonly RoadKind[] = ["pedestrian", "service", "minor", "major"];

export function carriageway(width: number, lift: number, span = ROAD_SPAN): Section[] {
  const steps = Math.max(1, Math.ceil(width / span));
  return Array.from({ length: steps + 1 }, (_, k) => [width / 2 - (width * k) / steps, lift]);
}

export function kerbProfiles(width: number, roadLift: number): Section[][] {
  const inner = width / 2;
  const outer = inner + KERB_WIDTH;
  const top = roadLift + KERB_RISE;
  return [
    [
      [outer, KERB_FOOT],
      [inner + KERB_BEVEL, top],
      [inner, top - KERB_BEVEL],
      [inner, roadLift],
    ],
    [
      [-inner, roadLift],
      [-inner, top - KERB_BEVEL],
      [-inner - KERB_BEVEL, top],
      [-outer, KERB_FOOT],
    ],
  ];
}

class RibbonBuilder {
  private positions: number[] = [];
  private colors: number[] = [];
  private surfaces: number[] = [];
  private indices: number[] = [];

  constructor(private readonly textured = false) {}

  add(
    points: readonly Vec2[],
    sections: readonly Section[],
    heightAt: HeightAt,
    color: Color | readonly Color[],
    surface: Surface = "none",
    drape = true,
  ): void {
    const line = dedupe(points);
    if (line.length < 2 || sections.length < 2) return;
    const base = this.positions.length / 3;
    const weights = surfaceWeights(surface);
    for (let i = 0; i < line.length; i++) {
      const [nx, ny, scale] = miterNormal(line, i);
      const [x, y] = line[i]!;
      const centre = drape ? 0 : heightAt(x, y);
      sections.forEach(([offset, lift], k) => {
        const px = x + nx * offset * scale;
        const py = y + ny * offset * scale;
        const c = Array.isArray(color) ? color[k]! : color;
        this.positions.push(px, (drape ? heightAt(px, py) : centre) + lift, -py);
        this.colors.push(c.r, c.g, c.b);
        if (this.textured) this.surfaces.push(...weights);
      });
    }
    const stride = sections.length;
    for (let i = 0; i < line.length - 1; i++) {
      for (let k = 0; k < stride - 1; k++) {
        const a = base + i * stride + k;
        const c = a + stride;
        this.indices.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }

  strip(
    leftPts: readonly Vec2[],
    rightPts: readonly Vec2[],
    lift: number,
    heightAt: HeightAt,
    color: Color,
    surface: Surface,
  ): void {
    const count = leftPts.length;
    if (count < 2 || rightPts.length !== count) return;
    const base = this.positions.length / 3;
    const weights = surfaceWeights(surface);
    for (let i = 0; i < count; i++) {
      const l = leftPts[i]!;
      const r = rightPts[i]!;
      const m: Vec2 = [(l[0] + r[0]) * 0.5, (l[1] + r[1]) * 0.5];
      for (const [px, py] of [l, m, r]) {
        this.positions.push(px, heightAt(px, py) + lift, -py);
        this.colors.push(color.r, color.g, color.b);
        if (this.textured) this.surfaces.push(...weights);
      }
    }
    for (let i = 0; i < count - 1; i++) {
      for (let k = 0; k < 2; k++) {
        const a = base + i * 3 + k;
        const c = a + 3;
        this.indices.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }

  fan(
    centre: Vec2,
    ring: readonly Vec2[],
    lift: number,
    heightAt: HeightAt,
    color: Color,
    surface: Surface,
  ): void {
    const n = ring.length;
    if (n < 3) return;
    const subdivide = ring.some(
      ([x, y]) => Math.hypot(x - centre[0], y - centre[1]) > JUNCTION_SUBDIVIDE_RADIUS,
    );
    const base = this.positions.length / 3;
    const weights = surfaceWeights(surface);
    const pushVertex = ([x, y]: Vec2): void => {
      this.positions.push(x, heightAt(x, y) + lift, -y);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
    };
    pushVertex(centre);
    if (!subdivide) {
      for (const p of ring) pushVertex(p);
      for (let i = 0; i < n; i++) {
        this.indices.push(base, base + 1 + i, base + 1 + ((i + 1) % n));
      }
      return;
    }
    for (const [x, y] of ring) {
      pushVertex([(centre[0] + x) * 0.5, (centre[1] + y) * 0.5]);
      pushVertex([x, y]);
    }
    for (let i = 0; i < n; i++) {
      const m0 = base + 1 + i * 2;
      const o0 = m0 + 1;
      const m1 = base + 1 + ((i + 1) % n) * 2;
      const o1 = m1 + 1;
      this.indices.push(base, m0, m1, m0, o0, o1, m0, o1, m1);
    }
  }

  polygon(
    ring: readonly Vec2[],
    lift: number,
    heightAt: HeightAt,
    color: Color,
    surface: Surface,
  ): void {
    if (ring.length < 3) return;
    const base = this.positions.length / 3;
    const weights = surfaceWeights(surface);
    for (const [x, y] of ring) {
      this.positions.push(x, heightAt(x, y) + lift, -y);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
    }
    for (let i = 1; i + 1 < ring.length; i++) {
      this.indices.push(base, base + i, base + i + 1);
    }
  }

  build(): BufferGeometry | undefined {
    if (this.indices.length === 0) return undefined;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    if (this.textured) {
      geometry.setAttribute("surface", new BufferAttribute(new Uint8Array(this.surfaces), 4, true));
    }
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export const AREA_LIFT = 0.03;
const AREA_COLORS = { plaza: "#CFC8B8", park: "#60A847", parkEdge: "#B3ACA0" } as const;
const AREA_MAX_EDGE = 32;
const AREA_MIN_EDGE = 6;
const AREA_ERR = 0.04;
const AREA_MAX_DEPTH = 6;
const PARK_EDGE_WIDTH = 0.28;
const PARK_EDGE_STEP = 8;
const PARK_EDGE_LIFT = AREA_LIFT + 0.015;

const WATER_ROW_SIZE = 32;

interface WaterBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  rows: Map<number, [number, number, number, number][]>;
}

function waterBoxes(areas: readonly Area[]): WaterBox[] {
  return areas.flatMap((area) => {
    if (area.kind !== "water" || area.polygon.length < 3) return [];
    const polygon = area.polygon;
    const xs = polygon.map((p) => p[0]);
    const ys = polygon.map((p) => p[1]);
    const rows = new Map<number, [number, number, number, number][]>();
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i]!;
      const [xj, yj] = polygon[j]!;
      if (yi === yj) continue;
      const r0 = Math.floor(Math.min(yi, yj) / WATER_ROW_SIZE);
      const r1 = Math.floor(Math.max(yi, yj) / WATER_ROW_SIZE);
      const edge: [number, number, number, number] = [xi, yi, xj, yj];
      for (let r = r0; r <= r1; r++) {
        const list = rows.get(r);
        if (list) list.push(edge);
        else rows.set(r, [edge]);
      }
    }
    return [
      {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
        rows,
      },
    ];
  });
}

function insideWaterBoxes(x: number, y: number, boxes: readonly WaterBox[]): boolean {
  const row = Math.floor(y / WATER_ROW_SIZE);
  for (const box of boxes) {
    if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY) continue;
    const edges = box.rows.get(row);
    if (!edges) continue;
    let inside = false;
    for (const [xi, yi, xj, yj] of edges) {
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

function addAdaptiveTriangle(
  builder: RibbonBuilder,
  tri: [Vec2, Vec2, Vec2],
  waters: readonly WaterBox[],
  lift: number,
  heightAt: HeightAt,
  color: Color,
  surface: Surface,
): void {
  const [p0, p1, p2] = signedArea(tri) < 0 ? [tri[0], tri[2], tri[1]] : tri;
  const emit = (
    ax: number,
    ay: number,
    ah: number,
    bx: number,
    by: number,
    bh: number,
    cx: number,
    cy: number,
    ch: number,
    depth: number,
  ): void => {
    const ab = Math.hypot(bx - ax, by - ay);
    const bc = Math.hypot(cx - bx, cy - by);
    const ca = Math.hypot(ax - cx, ay - cy);
    const longest = Math.max(ab, bc, ca);
    const mabx = (ax + bx) * 0.5;
    const maby = (ay + by) * 0.5;
    const mabh = heightAt(mabx, maby);
    const mbcx = (bx + cx) * 0.5;
    const mbcy = (by + cy) * 0.5;
    const mbch = heightAt(mbcx, mbcy);
    const mcax = (cx + ax) * 0.5;
    const mcay = (cy + ay) * 0.5;
    const mcah = heightAt(mcax, mcay);
    const gx = (ax + bx + cx) / 3;
    const gy = (ay + by + cy) / 3;
    const err = Math.max(
      Math.abs(mabh - (ah + bh) * 0.5),
      Math.abs(mbch - (bh + ch) * 0.5),
      Math.abs(mcah - (ch + ah) * 0.5),
      Math.abs(heightAt(gx, gy) - (ah + bh + ch) / 3),
    );
    if (
      depth < AREA_MAX_DEPTH &&
      (longest > AREA_MAX_EDGE || (longest > AREA_MIN_EDGE && err > AREA_ERR))
    ) {
      if (ab >= bc && ab >= ca) {
        emit(ax, ay, ah, mabx, maby, mabh, cx, cy, ch, depth + 1);
        emit(mabx, maby, mabh, bx, by, bh, cx, cy, ch, depth + 1);
      } else if (bc >= ca) {
        emit(ax, ay, ah, bx, by, bh, mbcx, mbcy, mbch, depth + 1);
        emit(ax, ay, ah, mbcx, mbcy, mbch, cx, cy, ch, depth + 1);
      } else {
        emit(ax, ay, ah, bx, by, bh, mcax, mcay, mcah, depth + 1);
        emit(mcax, mcay, mcah, bx, by, bh, cx, cy, ch, depth + 1);
      }
      return;
    }
    if (waters.length > 0 && insideWaterBoxes(gx, gy, waters)) return;
    builder.polygon(
      [
        [ax, ay],
        [bx, by],
        [cx, cy],
      ],
      lift,
      heightAt,
      color,
      surface,
    );
  };
  emit(
    p0[0],
    p0[1],
    heightAt(p0[0], p0[1]),
    p1[0],
    p1[1],
    heightAt(p1[0], p1[1]),
    p2[0],
    p2[1],
    heightAt(p2[0], p2[1]),
    0,
  );
}

function buildAreas(
  areas: readonly Area[],
  surface: CitySurface,
  roadIndex: DrivableSegmentIndex,
  plazas: PolygonGrid,
): BufferGeometry | undefined {
  const builder = new RibbonBuilder(true);
  const waters = waterBoxes(areas);
  const parkRings: { ring: Vec2[]; waters: WaterBox[] }[] = [];
  for (const kind of ["plaza", "park"] as const) {
    const color = new Color(AREA_COLORS[kind]);
    const surf: Surface = kind === "plaza" ? "plaza" : "grass";
    for (const area of areas) {
      if (area.kind !== kind) continue;
      let ring = cleanRing(area.polygon);
      if (ring.length < 3 || ringArea(ring) < 1) continue;
      if (signedArea(ring) < 0) ring = ring.reverse();
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      const [minX, maxX, minY, maxY] = [
        Math.min(...xs),
        Math.max(...xs),
        Math.min(...ys),
        Math.max(...ys),
      ];
      const nearWaters = waters.filter(
        (w) => w.minX <= maxX && w.maxX >= minX && w.minY <= maxY && w.maxY >= minY,
      );
      if (kind === "park") parkRings.push({ ring, waters: nearWaters });
      const faces = ShapeUtils.triangulateShape(
        ring.map(([x, y]) => new Vector2(x, y)),
        [],
      );
      for (const [i0, i1, i2] of faces) {
        addAdaptiveTriangle(
          builder,
          [ring[i0!]!, ring[i1!]!, ring[i2!]!],
          nearWaters,
          AREA_LIFT,
          surface.surfaceHeight,
          color,
          surf,
        );
      }
    }
  }
  if (parkRings.length > 0) {
    const edgeColor = new Color(AREA_COLORS.parkEdge);
    const edgeSections: Section[] = [
      [PARK_EDGE_WIDTH / 2, PARK_EDGE_LIFT],
      [-PARK_EDGE_WIDTH / 2, PARK_EDGE_LIFT],
    ];
    for (const { ring, waters: nearWaters } of parkRings) {
      const closed = drapeLine([...ring, ring[0]!], PARK_EDGE_STEP);
      let run: Vec2[] = [];
      const flushRun = (): void => {
        if (run.length >= 2) {
          builder.add(run, edgeSections, surface.surfaceHeight, edgeColor, "slab");
        }
        run = [];
      };
      for (let i = 1; i < closed.length; i++) {
        const a = closed[i - 1]!;
        const b = closed[i]!;
        const midX = (a[0] + b[0]) * 0.5;
        const midY = (a[1] + b[1]) * 0.5;
        const skip =
          (nearWaters.length > 0 && insideWaterBoxes(midX, midY, nearWaters)) ||
          plazas.contains(midX, midY) ||
          roadIndex.insideOther(midX, midY, undefined, 0.35);
        if (skip) {
          flushRun();
        } else {
          if (run.length === 0) run.push(a);
          run.push(b);
        }
      }
      flushRun();
    }
  }
  return builder.build();
}

interface FilledGap {
  a: Vec2;
  b: Vec2;
  half: number;
}

function insideFilledGap(x: number, y: number, gaps: SpatialGrid<FilledGap>): boolean {
  for (const gap of gaps.near(x, y, 0.5)) {
    if (distanceToSegment(x, y, gap.a, gap.b) <= gap.half + 0.25) return true;
  }
  return false;
}

function fillLaneGaps(
  roadIndex: DrivableSegmentIndex,
  builder: RibbonBuilder,
  surface: CitySurface,
): SpatialGrid<FilledGap> {
  const gaps = new SpatialGrid<FilledGap>(32);
  const { segments, grid } = roadIndex;
  for (const segA of segments) {
    const midAx = (segA.a[0] + segA.b[0]) * 0.5;
    const midAy = (segA.a[1] + segA.b[1]) * 0.5;
    const searchR = segA.len * 0.5 + segA.half + 5;
    const [ax, ay] = segA.a;
    const { ux, uy } = segA;
    const nx = -uy;
    const ny = ux;
    for (const segB of grid.near(midAx, midAy, searchR)) {
      if (segB.id <= segA.id || segB.road === segA.road) continue;
      const dot = ux * segB.ux + uy * segB.uy;
      if (Math.abs(dot) < 0.88) continue;

      const dbx0 = segB.a[0] - ax;
      const dby0 = segB.a[1] - ay;
      const dbx1 = segB.b[0] - ax;
      const dby1 = segB.b[1] - ay;
      const sa0 = dbx0 * ux + dby0 * uy;
      const da0 = dbx0 * nx + dby0 * ny;
      const sb0 = dbx1 * ux + dby1 * uy;
      const db0 = dbx1 * nx + dby1 * ny;

      const lo = Math.max(0, Math.min(sa0, sb0));
      const hi = Math.min(segA.len, Math.max(sa0, sb0));
      if (hi - lo < 2.0) continue;

      const spanS = sb0 - sa0;
      if (Math.abs(spanS) < 1e-6) continue;
      const dAt = (s: number) => da0 + ((db0 - da0) * (s - sa0)) / spanS;
      const dLo = dAt(lo);
      const dHi = dAt(hi);
      if (dLo * dHi <= 0) continue;

      const gapLo = Math.abs(dLo) - segA.half - segB.half;
      const gapHi = Math.abs(dHi) - segA.half - segB.half;
      if (
        Math.max(gapLo, gapHi) <= 0.02 ||
        Math.min(gapLo, gapHi) > 3.2 ||
        Math.max(gapLo, gapHi) > 3.8
      ) {
        continue;
      }

      const steps = Math.max(1, Math.ceil((hi - lo) / DRAPE_STEP));
      const sign = dLo >= 0 ? 1 : -1;
      const pair = new Set<Road>([segA.road, segB.road]);
      const kind =
        ROAD_RANK[segA.road.kind] >= ROAD_RANK[segB.road.kind] ? segA.road.kind : segB.road.kind;
      const lift = Math.min(ROAD_LIFT[segA.road.kind], ROAD_LIFT[segB.road.kind]) - 0.005;

      let leftRun: Vec2[] = [];
      let rightRun: Vec2[] = [];
      let midStart: Vec2 | undefined;
      let midEnd: Vec2 | undefined;
      let runGapSum = 0;
      let runGapMax = 0;

      const flush = (): void => {
        if (leftRun.length >= 2 && midStart && midEnd && runGapMax > 0.02) {
          const avgGap = runGapSum / leftRun.length;
          const color = new Color(ROAD_COLORS[kind]).multiplyScalar(avgGap > 1.0 ? 0.95 : 1.0);
          builder.strip(leftRun, rightRun, lift, surface.surfaceHeight, color, "asphalt");
          const half = Math.max(runGapMax * 0.5 + 0.35, 0.8);
          gaps.insertBox(
            Math.min(midStart[0], midEnd[0]) - half,
            Math.min(midStart[1], midEnd[1]) - half,
            Math.max(midStart[0], midEnd[0]) + half,
            Math.max(midStart[1], midEnd[1]) + half,
            { a: midStart, b: midEnd, half },
          );
        }
        leftRun = [];
        rightRun = [];
        midStart = undefined;
        midEnd = undefined;
        runGapSum = 0;
        runGapMax = 0;
      };

      for (let i = 0; i <= steps; i++) {
        const s = lo + ((hi - lo) * i) / steps;
        const absD = Math.abs(dAt(s));
        const gap = absD - segA.half - segB.half;
        if (gap < -0.5 || gap > 3.4) {
          flush();
          continue;
        }
        const offA = sign * Math.max(0, segA.half - 0.35);
        const offB = sign * Math.max(Math.abs(offA) + 0.15, absD - segB.half + 0.35);
        const ptA: Vec2 = [ax + ux * s + nx * offA, ay + uy * s + ny * offA];
        const ptB: Vec2 = [ax + ux * s + nx * offB, ay + uy * s + ny * offB];
        const mid: Vec2 = [(ptA[0] + ptB[0]) * 0.5, (ptA[1] + ptB[1]) * 0.5];
        if (roadIndex.insideOther(mid[0], mid[1], pair, -0.2)) {
          flush();
          continue;
        }
        if (sign > 0) {
          leftRun.push(ptB);
          rightRun.push(ptA);
        } else {
          leftRun.push(ptA);
          rightRun.push(ptB);
        }
        if (!midStart) midStart = mid;
        midEnd = mid;
        runGapSum += Math.max(0, gap);
        runGapMax = Math.max(runGapMax, gap);
      }
      flush();
    }
  }
  return gaps;
}

function addTrimmedKerb(
  builder: RibbonBuilder,
  line: readonly Vec2[],
  profile: readonly Section[],
  sideSign: number,
  halfWidth: number,
  road: Road,
  roadIndex: DrivableSegmentIndex,
  filledGaps: SpatialGrid<FilledGap>,
  surface: CitySurface,
  colors: readonly Color[],
): void {
  const probeOffset = (halfWidth + KERB_WIDTH * 0.6) * sideSign;
  let run: Vec2[] = [];
  const flush = (): void => {
    if (run.length >= 2) {
      builder.add(run, profile, surface.surfaceHeight, colors, "slab");
    }
    run = [];
  };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const blockedAt = (t: number): boolean => {
      const px = a[0] + dx * t + nx * probeOffset;
      const py = a[1] + dy * t + ny * probeOffset;
      return roadIndex.insideOther(px, py, road, 0.15) || insideFilledGap(px, py, filledGaps);
    };
    if (blockedAt(0.5) || (blockedAt(0.25) && blockedAt(0.75))) {
      flush();
    } else {
      if (run.length === 0) run.push(a);
      run.push(b);
    }
  }
  flush();
}

function buildRoads(
  roads: readonly Road[],
  surface: CitySurface,
  span: number,
  roadIndex: DrivableSegmentIndex,
  plazas: PolygonGrid,
  buildingPolys: PolygonGrid,
): BufferGeometry | undefined {
  const builder = new RibbonBuilder(true);
  const filledGaps = fillLaneGaps(roadIndex, builder, surface);
  for (const road of roads) {
    if (road.kind === "pedestrian") continue;
    const line = drapeLine(road.points, KERB_STEP);
    if (line.length < 2) continue;
    const profiles = kerbProfiles(road.width, ROAD_LIFT[road.kind]);
    const half = road.width / 2;
    addTrimmedKerb(
      builder,
      line,
      profiles[0]!,
      1,
      half,
      road,
      roadIndex,
      filledGaps,
      surface,
      KERB_SHADE,
    );
    addTrimmedKerb(
      builder,
      line,
      profiles[1]!,
      -1,
      half,
      road,
      roadIndex,
      filledGaps,
      surface,
      KERB_SHADE_REV,
    );
  }
  const patches = junctionPatches(roads);
  for (const patch of patches) {
    const attached = new Set(
      roads.filter(
        (r) =>
          r.kind !== "pedestrian" &&
          r.points.some((p) => p[0] === patch.centre[0] && p[1] === patch.centre[1]),
      ),
    );
    const [profile] = kerbProfiles(0, ROAD_LIFT[patch.kind]);
    for (const [a, b] of patch.outerEdges) {
      const [ux, uy] = direction(a, b);
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      const ox = mx + uy * (KERB_WIDTH * 0.6);
      const oy = my - ux * (KERB_WIDTH * 0.6);
      if (
        roadIndex.insideOther(ox, oy, attached, 0.2) ||
        roadIndex.insideOther(mx, my, attached, 0.2) ||
        roadIndex.insideAnySet(ox, oy, attached, -0.15) ||
        roadIndex.insideAnySet(mx, my, attached, -0.15) ||
        insideFilledGap(ox, oy, filledGaps) ||
        insideFilledGap(mx, my, filledGaps)
      ) {
        continue;
      }
      builder.add(
        drapeLine([b, a], KERB_STEP),
        profile!,
        surface.surfaceHeight,
        KERB_SHADE,
        "slab",
      );
    }
  }
  for (const kind of ROAD_DRAW_ORDER) {
    const color = new Color(ROAD_COLORS[kind]);
    const gutter = color.clone().multiplyScalar(GUTTER_AO);
    for (const road of roads) {
      if (road.kind !== kind) continue;
      const line = drapeLine(road.points);
      if (line.length < 2) continue;
      if (kind === "pedestrian") {
        const half = road.width / 2;
        const feather = Math.min(0.6, half * 0.35);
        const pedSections: Section[] = [
          [half, ROAD_LIFT.pedestrian],
          [half - feather, ROAD_LIFT.pedestrian],
          [-half + feather, ROAD_LIFT.pedestrian],
          [-half, ROAD_LIFT.pedestrian],
        ];
        const pedColors = [PAVEMENT_BLEND, color, color, PAVEMENT_BLEND];
        let run: Vec2[] = [];
        const flushPed = (): void => {
          if (run.length >= 2) {
            builder.add(run, pedSections, surface.surfaceHeight, pedColors, "plaza");
          }
          run = [];
        };
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1]!;
          const b = line[i]!;
          const mx = (a[0] + b[0]) * 0.5;
          const my = (a[1] + b[1]) * 0.5;
          const skip =
            plazas.contains(mx, my) ||
            buildingPolys.contains(mx, my) ||
            roadIndex.insideOther(mx, my, road, 0.5);
          if (skip) {
            flushPed();
          } else {
            if (run.length === 0) run.push(a);
            run.push(b);
          }
        }
        flushPed();
        continue;
      }
      const sections = carriageway(road.width, ROAD_LIFT[kind], span);
      const colors = sections.map((_, k) =>
        k === 0 || k === sections.length - 1 ? gutter : color,
      );
      builder.add(line, sections, surface.surfaceHeight, colors, "asphalt");
    }
    for (const patch of patches) {
      if (patch.kind !== kind) continue;
      builder.fan(
        patch.centre,
        patch.ring,
        ROAD_LIFT[kind],
        surface.surfaceHeight,
        color,
        "asphalt",
      );
    }
  }
  return builder.build();
}

function buildMarkings(
  roads: readonly Road[],
  surface: CitySurface,
  plazas: PolygonGrid,
  buildingPolys: PolygonGrid,
): BufferGeometry | undefined {
  const builder = new RibbonBuilder();
  for (const strip of roadMarkings(roads)) {
    if (!strip.road.bridge && strip.points.length >= 2) {
      const mid = strip.points[Math.floor(strip.points.length / 2)]!;
      const mx =
        strip.points.length === 2 ? (strip.points[0]![0] + strip.points[1]![0]) * 0.5 : mid[0];
      const my =
        strip.points.length === 2 ? (strip.points[0]![1] + strip.points[1]![1]) * 0.5 : mid[1];
      if (plazas.contains(mx, my) || buildingPolys.contains(mx, my)) continue;
    }
    const lift = (strip.road.bridge ? DECK_LIFT : ROAD_LIFT[strip.road.kind]) + MARKING_LIFT;
    const half = strip.width / 2;
    builder.add(
      drapeLine(strip.points),
      [
        [half, lift],
        [-half, lift],
      ],
      strip.road.bridge ? surface.deckHeight : surface.surfaceHeight,
      new Color(MARKING_COLORS[strip.color]),
      "none",
      !strip.road.bridge,
    );
  }
  return builder.build();
}

interface Slice {
  left: Vec2;
  right: Vec2;
  top: number;
  bottom: number;
  kerbRise?: number;
}

class BridgeMeshBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly surfaces: number[] = [];
  private readonly up = new Vector3(0, 1, 0);
  private readonly down = new Vector3(0, -1, 0);

  quad(
    corners: readonly [Vector3, Vector3, Vector3, Vector3],
    outward: Vector3,
    color: Color,
    surface: Surface,
    cornerColors?: readonly [Color, Color, Color, Color],
  ): void {
    const [a, b, c, d] = corners;
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    const flip = normal.dot(outward) < 0;
    const ca = cornerColors?.[0] ?? color;
    const cb = cornerColors?.[1] ?? color;
    const cc = cornerColors?.[2] ?? color;
    const cd = cornerColors?.[3] ?? color;
    const verts: [Vector3, Color][] = flip
      ? [
          [a, ca],
          [c, cc],
          [b, cb],
          [a, ca],
          [d, cd],
          [c, cc],
        ]
      : [
          [a, ca],
          [b, cb],
          [c, cc],
          [a, ca],
          [c, cc],
          [d, cd],
        ];
    const weights = surfaceWeights(surface);
    for (const [v, col] of verts) {
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(col.r, col.g, col.b);
      this.surfaces.push(...weights);
    }
  }

  tri(
    corners: readonly [Vector3, Vector3, Vector3],
    outward: Vector3,
    color: Color,
    surface: Surface,
  ): void {
    const [a, b, c] = corners;
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    const verts = normal.dot(outward) >= 0 ? [a, b, c] : [a, c, b];
    const weights = surfaceWeights(surface);
    for (const v of verts) {
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(color.r, color.g, color.b);
      this.surfaces.push(...weights);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setAttribute("surface", new BufferAttribute(new Uint8Array(this.surfaces), 4, true));
    geometry.computeVertexNormals();
    return geometry;
  }

  get upDir(): Vector3 {
    return this.up;
  }

  get downDir(): Vector3 {
    return this.down;
  }
}

function setSurface(geometry: BufferGeometry, surface: Surface): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const data = new Uint8Array(count * 4);
  const weights = surfaceWeights(surface);
  for (let i = 0; i < count; i++) data.set(weights, i * 4);
  geometry.setAttribute("surface", new BufferAttribute(data, 4, true));
  return geometry;
}

function interpolateDeckHeight(
  p: Vec2,
  lines: readonly (readonly BridgeStation[])[],
  level: (station: Pick<BridgeStation, "left" | "right">) => number,
): number {
  let bestDist = Infinity;
  let bestHeight = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const am = midpoint(a.left, a.right);
      const bm = midpoint(b.left, b.right);
      const dx = bm[0] - am[0];
      const dy = bm[1] - am[1];
      const lenSq = dx * dx + dy * dy;
      const t =
        lenSq === 0
          ? 0
          : Math.max(0, Math.min(1, ((p[0] - am[0]) * dx + (p[1] - am[1]) * dy) / lenSq));
      const cx = am[0] + dx * t;
      const cy = am[1] + dy * t;
      const d = Math.hypot(p[0] - cx, p[1] - cy);
      if (d < bestDist) {
        bestDist = d;
        bestHeight = level(a) + (level(b) - level(a)) * t;
      }
    }
  }
  return bestHeight;
}

function buildBridges(
  roads: readonly Road[],
  surface: CitySurface,
  spans: readonly BridgeSpan[],
  buildings: readonly Building[],
  skipped: ReadonlySet<number>,
  drawnTops: ReadonlyMap<number, number>,
): BufferGeometry | undefined {
  if (spans.length === 0) return undefined;
  const streets = roads.filter((road) => !road.bridge && road.kind !== "pedestrian");
  const tallGrid = new SpatialGrid<{
    ring: Vec2[];
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    top: number;
  }>(32);
  buildings.forEach((b, i) => {
    if (skipped.has(i) || b.footprint.length < 3) return;
    const xs = b.footprint.map(([x]) => x);
    const ys = b.footprint.map(([, y]) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const top = drawnTops.get(i) ?? b.base + b.height;
    tallGrid.insertBox(minX, minY, maxX, maxY, { ring: b.footprint, minX, minY, maxX, maxY, top });
  });
  const hitsBuilding = (p: Vec2, deckBottom: number): boolean => {
    for (const b of tallGrid.near(p[0], p[1], 0)) {
      if (b.top <= deckBottom) continue;
      if (p[0] < b.minX || p[0] > b.maxX || p[1] < b.minY || p[1] > b.maxY) continue;
      if (pointInPolygon(p[0], p[1], b.ring)) return true;
    }
    return false;
  };
  const stationBlocked = (s: BridgeStation, deckH: number): boolean => {
    const mid = midpoint(s.left, s.right);
    const bottom = deckH - DECK_DEPTH;
    return (
      hitsBuilding(s.left, bottom) || hitsBuilding(mid, bottom) || hitsBuilding(s.right, bottom)
    );
  };

  const solids: BufferGeometry[] = [];
  for (const span of spans) {
    const level = (station: Pick<BridgeStation, "left" | "right">): number =>
      surface.deckHeight(...midpoint(station.left, station.right));
    const drivable = span.roads.some((r) => r.kind !== "pedestrian");
    let stations = span.stations;
    let trimmedStart = false;
    let trimmedEnd = false;
    if (!drivable) {
      let lo = 0;
      let hi = stations.length - 1;
      while (lo <= hi && stationBlocked(stations[lo]!, level(stations[lo]!))) {
        lo++;
        trimmedStart = true;
      }
      while (hi >= lo && stationBlocked(stations[hi]!, level(stations[hi]!))) {
        hi--;
        trimmedEnd = true;
      }
      if (hi - lo + 1 < 2) continue;
      stations = stations.slice(lo, hi + 1);
    }

    const lines = [stations, ...span.abutments];
    const deckOf = (p: Vec2): number => interpolateDeckHeight(p, lines, level);
    const surfaceColor = ROAD_COLORS[span.roads[0]!.kind];
    solids.push(
      deckSlab(
        stations.map((station) => ({
          left: station.left,
          right: station.right,
          top: level(station) + DECK_LIFT,
          bottom: level(station) - DECK_DEPTH,
        })),
        surfaceColor,
        true,
      ),
    );
    const bankFirst = span.stations[0]!;
    for (const [bank, tip] of span.abutments) {
      const isStart = bank === bankFirst;
      if ((isStart && trimmedStart) || (!isStart && trimmedEnd)) continue;
      const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
      ];
      const bankBottom = level(bank) - DECK_DEPTH;
      let fMax = 1;
      for (let k = 0; k <= 16; k++) {
        const f = k / 16;
        const l = lerp2(bank.left, tip.left, f);
        const r = lerp2(bank.right, tip.right, f);
        const m = midpoint(l, r);
        if (
          hitsBuilding(l, bankBottom) ||
          hitsBuilding(m, bankBottom) ||
          hitsBuilding(r, bankBottom)
        ) {
          fMax = Math.max(0, (k - 1) / 16);
          break;
        }
      }
      if (fMax < 0.08) continue;
      const effTip = {
        left: lerp2(bank.left, tip.left, fMax),
        right: lerp2(bank.right, tip.right, fMax),
      };
      const ground = Math.min(
        ...[bank, effTip].flatMap((s) => [s.left, s.right].map((p) => surface.surfaceHeight(...p))),
      );
      const abutLen = Math.max(1, fMax * BRIDGE.abutment);
      const runT = Math.max(0.5, 1 - Math.min(TIP_RUN, abutLen * 0.5) / abutLen);
      const runStation = {
        left: lerp2(bank.left, effTip.left, runT),
        right: lerp2(bank.right, effTip.right, runT),
      };
      const runTop = level(runStation) + DECK_LIFT;
      const tipTop = level(effTip) - TIP_SINK;
      const sections: Slice[] = [];
      for (let k = 0; k <= ABUT_STEPS; k++) {
        const f = k / ABUT_STEPS;
        const left = lerp2(bank.left, effTip.left, f);
        const right = lerp2(bank.right, effTip.right, f);
        const top =
          f <= runT
            ? level({ left, right }) + DECK_LIFT
            : runTop + ((tipTop - runTop) * (f - runT)) / (1 - runT);
        const kerbRise = f <= 0.5 ? KERB_RISE : KERB_RISE * Math.max(0, 1 - (f - 0.5) * 2);
        sections.push({ left, right, top, bottom: ground - 1, kerbRise });
      }
      solids.push(deckSlab(sections, surfaceColor, false));
    }
    const builtPiers: BridgeStation[] = [];
    for (const station of pierStations(stations)) {
      const centre = midpoint(station.left, station.right);
      const ground = Math.min(
        surface.surfaceHeight(...station.left),
        surface.surfaceHeight(...centre),
        surface.surfaceHeight(...station.right),
      );
      const top = level(station) - DECK_DEPTH;
      if (top - ground < PIER_MIN_DROP || onStreet(station, streets)) continue;
      builtPiers.push(station);
      solids.push(pier(station, ground - 1, top));
    }
    for (const rail of span.rails) {
      const dense = drapeLine(rail.points, 2);
      let run: Vec2[] = [];
      const flushRail = (): void => {
        if (run.length >= 2) {
          solids.push(buildParapet(run, deckOf, surface.surfaceHeight, builtPiers));
        }
        run = [];
      };
      for (let i = 1; i < dense.length; i++) {
        const a = dense[i - 1]!;
        const b = dense[i]!;
        const m = midpoint(a, b);
        if (hitsBuilding(m, deckOf(m) - DECK_DEPTH)) {
          flushRail();
        } else {
          if (run.length === 0) run.push(a);
          run.push(b);
        }
      }
      flushRail();
    }
    solids.push(...superstructure(stations, level, surface.surfaceHeight));
  }
  for (const part of solids) part.deleteAttribute("uv");
  return mergeAndDispose(solids);
}

function buildParapet(
  rawPoints: readonly Vec2[],
  deckOf: (p: Vec2) => number,
  groundAt: HeightAt,
  piers: readonly BridgeStation[],
): BufferGeometry {
  const points = [...rawPoints];
  const decks = points.map(deckOf);
  const tops = points.map(() => PARAPET_HEIGHT);

  const tryTaper = (atStart: boolean): void => {
    if (points.length < 2) return;
    const endIdx = atStart ? 0 : points.length - 1;
    const nextIdx = atStart ? 1 : points.length - 2;
    const a = points[endIdx]!;
    const b = points[nextIdx]!;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < PARAPET_TAPER_RUN * 2) return;
    if (decks[endIdx]! - groundAt(...a) >= PARAPET_TAPER_CLEARANCE) return;
    const f = PARAPET_TAPER_RUN / segLen;
    const inner: Vec2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const innerDeck = deckOf(inner);
    tops[endIdx] = PARAPET_TAPER_END;
    if (atStart) {
      points.splice(1, 0, inner);
      decks.splice(1, 0, innerDeck);
      tops.splice(1, 0, PARAPET_HEIGHT);
    } else {
      points.splice(points.length - 1, 0, inner);
      decks.splice(decks.length - 1, 0, innerDeck);
      tops.splice(tops.length - 1, 0, PARAPET_HEIGHT);
    }
  };
  tryTaper(true);
  tryTaper(false);

  const wall = prism(
    wallSlices(points, PARAPET_THICKNESS).map(([left, right], i) => ({
      left,
      right,
      top: decks[i]! + tops[i]!,
      bottom: decks[i]! - DECK_DEPTH / 2,
    })),
    PARAPET_TOP,
    PARAPET,
    "plaza",
  );
  const coping = prism(
    wallSlices(points, COPING_CAP_THICKNESS).map(([left, right], i) => ({
      left,
      right,
      top: decks[i]! + tops[i]! + COPING_CAP_ABOVE,
      bottom: decks[i]! + tops[i]! - COPING_CAP_BELOW,
    })),
    PARAPET_TOP,
    PARAPET_TOP,
    "plaza",
  );
  const parts = [wall, coping];
  const halfLen = PILASTER_LENGTH / 2;
  const halfW = PILASTER_WIDTH / 2;
  for (const station of piers) {
    for (const edge of [station.left, station.right]) {
      let bestIdx = -1;
      let bestDist = 1.0;
      for (let i = 1; i < points.length - 1; i++) {
        const d = Math.hypot(points[i]![0] - edge[0], points[i]![1] - edge[1]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) continue;
      const p = points[bestIdx]!;
      const [tx, ty] = direction(points[bestIdx - 1]!, points[bestIdx + 1]!);
      const nx = -ty;
      const ny = tx;
      const at = (along: number): [Vec2, Vec2] => [
        [p[0] + tx * along + nx * halfW, p[1] + ty * along + ny * halfW],
        [p[0] + tx * along - nx * halfW, p[1] + ty * along - ny * halfW],
      ];
      const [l0, r0] = at(-halfLen);
      const [l1, r1] = at(halfLen);
      const deckH = decks[bestIdx]!;
      parts.push(
        prism(
          [
            {
              left: l0,
              right: r0,
              top: deckH + PARAPET_HEIGHT + PILASTER_ABOVE,
              bottom: deckH - DECK_DEPTH / 2,
            },
            {
              left: l1,
              right: r1,
              top: deckH + PARAPET_HEIGHT + PILASTER_ABOVE,
              bottom: deckH - DECK_DEPTH / 2,
            },
          ],
          PARAPET_TOP,
          CORNICE_COLOR,
          "plaza",
        ),
      );
    }
  }
  return mergeAndDispose(parts)!;
}

function deckSlab(
  sections: readonly Slice[],
  surfaceColor: string,
  withCornice: boolean,
): BufferGeometry {
  const builder = new BridgeMeshBuilder();
  const roadColor = new Color(surfaceColor);
  const gutterColor = roadColor.clone().multiplyScalar(0.88);
  const footColor = new Color(FOOTWAY);
  const kerbColor = new Color(BRIDGE_KERB);
  const fasciaColor = new Color(FASCIA);
  const corniceColor = new Color(CORNICE_COLOR);
  const at = (p: Vec2, h: number): Vector3 => new Vector3(p[0], h, -p[1]);

  const geom = sections.map((slice) => {
    const [dx, dy] = direction(slice.left, slice.right);
    const il: Vec2 = [slice.left[0] + dx * BRIDGE.footway, slice.left[1] + dy * BRIDGE.footway];
    const ir: Vec2 = [slice.right[0] - dx * BRIDGE.footway, slice.right[1] - dy * BRIDGE.footway];
    const cl: Vec2 = [slice.left[0] - dx * CORNICE_OUT, slice.left[1] - dy * CORNICE_OUT];
    const cr: Vec2 = [slice.right[0] + dx * CORNICE_OUT, slice.right[1] + dy * CORNICE_OUT];
    const mid = midpoint(il, ir);
    const kerbTop = slice.top + (slice.kerbRise ?? KERB_RISE);
    return { ...slice, il, ir, cl, cr, mid, kerbTop };
  });

  for (let k = 1; k < geom.length; k++) {
    const p = geom[k - 1]!;
    const q = geom[k]!;
    const across = at(p.left, 0).sub(at(p.right, 0));
    const back = across.clone().negate();

    // Carriageway (two halves with baked gutter AO along inner kerb bases)
    builder.quad(
      [at(p.il, p.top), at(p.mid, p.top), at(q.mid, q.top), at(q.il, q.top)],
      builder.upDir,
      roadColor,
      "asphalt",
      [gutterColor, roadColor, roadColor, gutterColor],
    );
    builder.quad(
      [at(p.mid, p.top), at(p.ir, p.top), at(q.ir, q.top), at(q.mid, q.top)],
      builder.upDir,
      roadColor,
      "asphalt",
      [roadColor, gutterColor, gutterColor, roadColor],
    );

    // Underside soffit
    builder.quad(
      [at(p.left, p.bottom), at(p.right, p.bottom), at(q.right, q.bottom), at(q.left, q.bottom)],
      builder.downDir,
      fasciaColor,
      "plaza",
    );

    // Raised footways
    builder.quad(
      [at(p.left, p.kerbTop), at(p.il, p.kerbTop), at(q.il, q.kerbTop), at(q.left, q.kerbTop)],
      builder.upDir,
      footColor,
      "slab",
    );
    builder.quad(
      [at(p.ir, p.kerbTop), at(p.right, p.kerbTop), at(q.right, q.kerbTop), at(q.ir, q.kerbTop)],
      builder.upDir,
      footColor,
      "slab",
    );

    // Inner granite kerb risers
    if (p.kerbTop > p.top + 1e-4 || q.kerbTop > q.top + 1e-4) {
      builder.quad(
        [at(p.il, p.top), at(p.il, p.kerbTop), at(q.il, q.kerbTop), at(q.il, q.top)],
        back,
        kerbColor,
        "slab",
      );
      builder.quad(
        [at(p.ir, p.top), at(p.ir, p.kerbTop), at(q.ir, q.kerbTop), at(q.ir, q.top)],
        across,
        kerbColor,
        "slab",
      );
    }

    // Outer stone fascias
    builder.quad(
      [at(p.left, p.bottom), at(p.left, p.kerbTop), at(q.left, q.kerbTop), at(q.left, q.bottom)],
      across,
      fasciaColor,
      "plaza",
    );
    builder.quad(
      [
        at(p.right, p.bottom),
        at(p.right, p.kerbTop),
        at(q.right, q.kerbTop),
        at(q.right, q.bottom),
      ],
      back,
      fasciaColor,
      "plaza",
    );

    if (withCornice) {
      for (const [edge, outer, outward] of [
        ["left", "cl", across],
        ["right", "cr", back],
      ] as const) {
        const pe = p[edge];
        const po = p[outer];
        const qe = q[edge];
        const qo = q[outer];
        const pLow = p.kerbTop - CORNICE_DEPTH;
        const qLow = q.kerbTop - CORNICE_DEPTH;
        builder.quad(
          [at(po, p.kerbTop), at(pe, p.kerbTop), at(qe, q.kerbTop), at(qo, q.kerbTop)],
          builder.upDir,
          corniceColor,
          "plaza",
        );
        builder.quad(
          [at(po, pLow), at(pe, pLow), at(qe, qLow), at(qo, qLow)],
          builder.downDir,
          corniceColor,
          "plaza",
        );
        builder.quad(
          [at(po, pLow), at(po, p.kerbTop), at(qo, q.kerbTop), at(qo, qLow)],
          outward,
          corniceColor,
          "plaza",
        );
      }
    }
  }

  // End caps
  const first = geom[0]!;
  const second = geom[1]!;
  const last = geom.at(-1)!;
  const beforeLast = geom.at(-2)!;
  const cap = (s: (typeof geom)[number], outward: Vector3): void => {
    builder.quad(
      [at(s.left, s.bottom), at(s.left, s.kerbTop), at(s.right, s.kerbTop), at(s.right, s.bottom)],
      outward,
      fasciaColor,
      "plaza",
    );
  };
  cap(first, at(first.left, 0).sub(at(second.left, 0)));
  cap(last, at(last.left, 0).sub(at(beforeLast.left, 0)));

  return builder.build();
}

type Point3 = readonly [x: number, y: number, height: number];

function superstructure(
  stations: readonly BridgeStation[],
  level: (station: BridgeStation) => number,
  groundAt: HeightAt,
): BufferGeometry[] {
  const first = stations[0]!;
  const last = stations.at(-1)!;
  const length = Math.hypot(
    ...([0, 1] as const).map(
      (k) => midpoint(last.left, last.right)[k] - midpoint(first.left, first.right)[k],
    ),
  );
  if (length < SUPERSTRUCTURE_SPAN) return [];
  const seed = Math.abs(Math.round(first.left[0]) * 7 + Math.round(first.left[1]) * 13);
  const color = new Color(STEEL_COLORS[seed % STEEL_COLORS.length]!);
  const build = seed % 2 === 0 ? trussBay : archBay;
  const bounds = bayBounds(stations.length);
  return bounds.slice(1).flatMap((to, n) => {
    const bay = stations.slice(bounds[n]!, to + 1);
    const mid = bay[Math.floor(bay.length / 2)]!;
    if (level(mid) - groundAt(...midpoint(mid.left, mid.right)) < SUPERSTRUCTURE_MIN_DROP) {
      return [];
    }
    const edge = (key: "left" | "right", f: number, lift: number): Point3 => {
      const at = f * (bay.length - 1);
      const k = Math.min(bay.length - 2, Math.floor(at));
      const t = at - k;
      const [a, b] = [bay[k]!, bay[k + 1]!];
      return [
        a[key][0] + (b[key][0] - a[key][0]) * t,
        a[key][1] + (b[key][1] - a[key][1]) * t,
        level(a) + (level(b) - level(a)) * t + lift,
      ];
    };
    const bayLength = Math.hypot(
      bay.at(-1)!.left[0] - bay[0]!.left[0],
      bay.at(-1)!.left[1] - bay[0]!.left[1],
    );
    return build(edge, bayLength, color);
  });
}

type EdgeAt = (key: "left" | "right", f: number, lift: number) => Point3;

function trussBay(edge: EdgeAt, bayLength: number, color: Color): BufferGeometry[] {
  const panels = Math.max(4, Math.round(bayLength / TRUSS_PANEL));
  const parts: BufferGeometry[] = [];
  for (const key of ["left", "right"] as const) {
    const low = (k: number): Point3 => edge(key, k / panels, PARAPET_HEIGHT);
    const high = (k: number): Point3 => edge(key, k / panels, TRUSS_HEIGHT);
    parts.push(beam(low(0), low(panels), CHORD, color));
    parts.push(beam(low(0), high(1), CHORD, color));
    parts.push(beam(high(1), high(panels - 1), CHORD, color));
    parts.push(beam(high(panels - 1), low(panels), CHORD, color));
    for (let k = 1; k < panels; k++) {
      parts.push(beam(low(k), high(k), MEMBER, color));
      if (k < panels - 1) {
        const [from, to] = k < panels / 2 ? [high(k), low(k + 1)] : [low(k), high(k + 1)];
        parts.push(beam(from, to, MEMBER, color));
      }
    }
  }
  for (let k = 1; k < panels; k += BRACE_EVERY) {
    parts.push(
      beam(
        edge("left", k / panels, TRUSS_HEIGHT),
        edge("right", k / panels, TRUSS_HEIGHT),
        MEMBER,
        color,
      ),
    );
  }
  return parts;
}

function archBay(edge: EdgeAt, bayLength: number, color: Color): BufferGeometry[] {
  const crown = Math.min(ARCH_MAX, Math.max(ARCH_MIN, bayLength * ARCH_RISE));
  const rise = (f: number): number => PARAPET_HEIGHT + (crown - PARAPET_HEIGHT) * 4 * f * (1 - f);
  const parts: BufferGeometry[] = [];
  for (const key of ["left", "right"] as const) {
    for (let k = 0; k < ARCH_SEGMENTS; k++) {
      const [f, g] = [k / ARCH_SEGMENTS, (k + 1) / ARCH_SEGMENTS];
      parts.push(beam(edge(key, f, rise(f)), edge(key, g, rise(g)), CHORD, color));
    }
    const hangers = Math.max(2, Math.round(bayLength / HANGER_STEP));
    for (let k = 1; k < hangers; k++) {
      const f = k / hangers;
      if (rise(f) - PARAPET_HEIGHT < 1) continue;
      parts.push(beam(edge(key, f, PARAPET_HEIGHT), edge(key, f, rise(f)), MEMBER / 2, color));
    }
  }
  const braces = Math.round(bayLength / (HANGER_STEP * BRACE_EVERY));
  for (let k = 1; k < braces; k++) {
    const f = k / braces;
    if (rise(f) < SUPERSTRUCTURE_CLEARANCE + 1) continue;
    parts.push(beam(edge("left", f, rise(f)), edge("right", f, rise(f)), MEMBER, color));
  }
  return parts;
}

function beam(a: Point3, b: Point3, size: number, color: Color): BufferGeometry {
  const from = new Vector3(a[0], a[2], -a[1]);
  const to = new Vector3(b[0], b[2], -b[1]);
  const length = from.distanceTo(to);
  const geometry = new BoxGeometry(size, size, length + size).toNonIndexed();
  const axis = to.clone().sub(from).normalize();
  const up = Math.abs(axis.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  geometry.applyMatrix4(
    new Matrix4().lookAt(from, to, up).setPosition(from.clone().add(to).multiplyScalar(0.5)),
  );
  paint(geometry, color, color.clone().multiplyScalar(1.15));
  return setSurface(geometry, "none");
}

function bayBounds(count: number): number[] {
  const bays = Math.max(1, Math.round((count - 1) / PIER_STATIONS));
  return Array.from({ length: bays + 1 }, (_, i) => Math.round((i * (count - 1)) / bays));
}

function midpoint(a: Vec2, b: Vec2): Vec2 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function pierStations(stations: readonly BridgeStation[]): BridgeStation[] {
  return bayBounds(stations.length)
    .slice(1, -1)
    .map((index) => stations[index]!);
}

function onStreet(station: BridgeStation, streets: readonly Road[]): boolean {
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const px = station.left[0] + (station.right[0] - station.left[0]) * f;
    const py = station.left[1] + (station.right[1] - station.left[1]) * f;
    if (
      streets.some((road) =>
        road.points.slice(1).some((b, i) => {
          const a = road.points[i]!;
          return distanceToSegment(px, py, a, b) < road.width / 2 + PIER_THICKNESS;
        }),
      )
    ) {
      return true;
    }
  }
  return false;
}

function pier(station: BridgeStation, bottom: number, top: number): BufferGeometry {
  const [ax, ay] = direction(station.right, station.left);
  const along: Vec2 = [ay, -ax];
  const inset = (p: Vec2, by: number, shift: number): Vec2 => [
    p[0] + ax * by + along[0] * shift,
    p[1] + ay * by + along[1] * shift,
  ];
  const section = (shift: number, by: number, low: number, high: number): Slice => ({
    left: inset(station.left, -by, shift),
    right: inset(station.right, by, shift),
    top: high,
    bottom: low,
  });
  const half = PIER_THICKNESS / 2;
  const shaft = prism(
    [section(-half, PIER_INSET, bottom, top), section(half, PIER_INSET, bottom, top)],
    PIER_COLOR,
    PIER_COLOR,
    "plaza",
  );
  const cap = prism(
    [
      section(-half - CAP_OVERHANG, PIER_INSET - CAP_OVERHANG, top - CAP_DEPTH, top),
      section(half + CAP_OVERHANG, PIER_INSET - CAP_OVERHANG, top - CAP_DEPTH, top),
    ],
    CORNICE_COLOR,
    CORNICE_COLOR,
    "plaza",
  );

  // Triangular upstream and downstream cutwater prows
  const builder = new BridgeMeshBuilder();
  const prowColor = new Color(PIER_COLOR);
  const prowCapColor = new Color(FOOTWAY);
  const at = (p: Vec2, h: number): Vector3 => new Vector3(p[0], h, -p[1]);
  const capTop = top - CAP_DEPTH;
  for (const [edge, dir] of [
    [station.left, 1],
    [station.right, -1],
  ] as const) {
    const baseA: Vec2 = [
      edge[0] - ax * dir * PIER_INSET - along[0] * half,
      edge[1] - ay * dir * PIER_INSET - along[1] * half,
    ];
    const baseB: Vec2 = [
      edge[0] - ax * dir * PIER_INSET + along[0] * half,
      edge[1] - ay * dir * PIER_INSET + along[1] * half,
    ];
    const nose: Vec2 = [
      edge[0] + ax * dir * (CUTWATER_REACH - PIER_INSET),
      edge[1] + ay * dir * (CUTWATER_REACH - PIER_INSET),
    ];
    const outward = new Vector3(ax * dir, 0, -ay * dir);
    const outA = new Vector3(ax * dir - along[0], 0, -(ay * dir - along[1]));
    const outB = new Vector3(ax * dir + along[0], 0, -(ay * dir + along[1]));
    builder.tri(
      [at(baseA, capTop), at(baseB, capTop), at(nose, capTop)],
      builder.upDir,
      prowCapColor,
      "plaza",
    );
    builder.tri(
      [at(baseA, bottom), at(baseB, bottom), at(nose, bottom)],
      builder.downDir,
      prowColor,
      "plaza",
    );
    builder.quad(
      [at(baseA, bottom), at(baseA, capTop), at(nose, capTop), at(nose, bottom)],
      outA,
      prowColor,
      "plaza",
    );
    builder.quad(
      [at(baseB, bottom), at(baseB, capTop), at(nose, capTop), at(nose, bottom)],
      outB,
      prowColor,
      "plaza",
    );
    void outward;
  }
  return mergeAndDispose([shaft, cap, builder.build()])!;
}

function wallSlices(points: readonly Vec2[], thickness: number): [Vec2, Vec2][] {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(points.length - 1, i + 1)]!;
    const [dx, dy] = direction(a, b);
    const half = thickness / 2;
    return [
      [p[0] - dy * half, p[1] + dx * half],
      [p[0] + dy * half, p[1] - dx * half],
    ];
  });
}

function prism(
  sections: readonly Slice[],
  topColor: string,
  sideColor: string,
  surface: Surface = "plaza",
): BufferGeometry {
  const positions: number[] = [];
  const at = (p: Vec2, h: number): Vector3 => new Vector3(p[0], h, -p[1]);
  const quad = (corners: Vector3[], outward: Vector3): void => {
    const [a, b, c, d] = corners as [Vector3, Vector3, Vector3, Vector3];
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    const ordered = normal.dot(outward) >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    for (const v of ordered) positions.push(v.x, v.y, v.z);
  };
  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  for (let k = 1; k < sections.length; k++) {
    const p = sections[k - 1]!;
    const q = sections[k]!;
    const across = at(p.left, 0).sub(at(p.right, 0));
    const back = across.clone().negate();
    quad([at(p.left, p.top), at(p.right, p.top), at(q.right, q.top), at(q.left, q.top)], up);
    quad(
      [at(p.left, p.bottom), at(p.right, p.bottom), at(q.right, q.bottom), at(q.left, q.bottom)],
      down,
    );
    quad(
      [at(p.left, p.bottom), at(p.left, p.top), at(q.left, q.top), at(q.left, q.bottom)],
      across,
    );
    quad(
      [at(p.right, p.bottom), at(p.right, p.top), at(q.right, q.top), at(q.right, q.bottom)],
      back,
    );
  }
  const first = sections[0]!;
  const second = sections[1]!;
  const last = sections.at(-1)!;
  const beforeLast = sections.at(-2)!;
  const cap = (s: Slice, outward: Vector3): void =>
    quad(
      [at(s.left, s.bottom), at(s.left, s.top), at(s.right, s.top), at(s.right, s.bottom)],
      outward,
    );
  cap(first, at(first.left, 0).sub(at(second.left, 0)));
  cap(last, at(last.left, 0).sub(at(beforeLast.left, 0)));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.computeVertexNormals();
  paint(geometry, new Color(sideColor), new Color(topColor));
  return setSurface(geometry, surface);
}

function buildWater(areas: readonly Area[], surface: CitySurface): BufferGeometry | undefined {
  const parts: BufferGeometry[] = [];
  for (const area of areas) {
    const ring = cleanRing(area.polygon);
    if (ring.length < 3 || ringArea(ring) < 1) continue;
    const geometry = new ShapeGeometry(shapeOf(ring));
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, surface.waterLevel(ring) + WATER_LIFT, 0);
    parts.push(geometry);
  }
  return mergeAndDispose(parts);
}

interface RampFaces {
  striped: number[];
  stripedUv: number[];
  sides: number[];
}

export function rampFaces(ramp: RampProp, groundAt: HeightAt): RampFaces {
  const cos = Math.cos(ramp.heading);
  const sin = Math.sin(ramp.heading);
  const corner = (u: number, v: number): Vec2 => [
    ramp.position[0] + u * cos - v * sin,
    ramp.position[1] + u * sin + v * cos,
  ];
  const halfLength = ramp.length / 2;
  const halfWidth = ramp.width / 2;
  const at = (p: Vec2, rise: number): number[] => [p[0], groundAt(...p) + rise, -p[1]];
  const bl = at(corner(-halfLength, halfWidth), 0);
  const br = at(corner(-halfLength, -halfWidth), 0);
  const fl = at(corner(halfLength, halfWidth), 0);
  const fr = at(corner(halfLength, -halfWidth), 0);
  const tl = at(corner(halfLength, halfWidth), ramp.height);
  const tr = at(corner(halfLength, -halfWidth), ramp.height);
  const stripes = ramp.length / 2;
  return {
    striped: [...bl, ...br, ...tr, ...bl, ...tr, ...tl, ...fl, ...tl, ...tr, ...fl, ...tr, ...fr],
    stripedUv: [
      0,
      0,
      1,
      0,
      1,
      stripes,
      0,
      0,
      1,
      stripes,
      0,
      stripes,
      0,
      0,
      0,
      1,
      1,
      1,
      0,
      0,
      1,
      1,
      1,
      0,
    ],
    sides: [...bl, ...tl, ...fl, ...br, ...fr, ...tr],
  };
}

function buildRamps(ramps: readonly RampProp[], surface: CitySurface): BufferGeometry | undefined {
  if (ramps.length === 0) return undefined;
  const faces = ramps.map((ramp) => rampFaces(ramp, surface.surfaceHeight));
  const striped = faces.flatMap((face) => face.striped);
  const sides = faces.flatMap((face) => face.sides);
  const uv = [
    ...faces.flatMap((face) => face.stripedUv),
    ...Array.from({ length: (sides.length / 3) * 2 }, () => 0),
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([...striped, ...sides]), 3),
  );
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geometry.addGroup(0, striped.length / 3, 0);
  geometry.addGroup(striped.length / 3, sides.length / 3, 1);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
