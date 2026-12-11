import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import polygonClipping, { type Polygon } from "polygon-clipping";
import {
  BRIDGE,
  BUMP_SHOULDER_H,
  BUMP_SHOULDER_T,
  Waterfront,
  buildRoadLayout,
  throughRiver,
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
  type RoadLayout,
  type Vec2,
} from "@taxiworld/shared";
import {
  SpatialGrid,
  cleanRing,
  dedupe,
  direction,
  distanceToSegment,
  facesStreet,
  lerp,
  miterNormal,
  ringArea,
  signedArea,
} from "./cityMath.ts";
import {
  KIND_SURFACE,
  NO_ATLAS,
  PLINTH_STONE,
  WALL_SURFACE,
  roofSurface,
  type FacadeStyle,
  type WallSurface,
} from "./facades.ts";
import { BAY_METRES, bayLayout, wallLayout, wallU } from "./facadeAtlas.ts";
import { edgePieces, edgeU, frontageBays, type EdgeBays } from "./buildings/frontage.ts";
import { surfaceWeights, type Surface } from "./groundDetail.ts";
import { grassGeometry } from "./grass.ts";
import type { LandmarkCutout, Restyle } from "./landmarks.ts";
import {
  PARAPET_DROP,
  PARAPET_RISE,
  PLINTH_MIN,
  ROOF_EDGE_RISE,
  RoadIndex,
  buildEnvelope,
  type Edge,
  type RoofEnvelope,
  type SliceEnvelope,
} from "./buildings/envelope.ts";
import { clearOf, exposeCity, type EdgeExposure } from "./buildings/exposure.ts";
import { insideStretches, landmarkSolids, sliceSolids, solidGrid } from "./buildings/solids.ts";
import { wallSamples } from "./buildings/terrace.ts";
import { gridUv, type StoreyGrid } from "./buildings/storeys.ts";
import { bodyQuads } from "./buildings/decor/walls.ts";
import { streetTrims, type TrimPlacement } from "./buildings/decor/streetTrims.ts";
import { balconyPlacements } from "./buildings/decor/balconies.ts";
import { gableCopings, type Gable } from "./buildings/decor/gables.ts";
import {
  BAND,
  CORNICE,
  ledgeLines,
  ledgeColor,
  ledgeQuads,
  solidParts,
  type KeepOut,
  type LedgeSet,
  type Profile,
} from "./buildings/decor/ledges.ts";
import { corniceQuads } from "./buildings/decor/cornice.ts";
import { pilasterQuads } from "./buildings/decor/pilasters.ts";
import {
  PROJECTION_KINDS,
  bayParts,
  planProjections,
  projectionQuads,
  type Feature,
  type ProjectionKind,
  type ProjectionSet,
} from "./buildings/decor/projections.ts";
import { roofChimneys, roofDetail } from "./buildings/decor/roofDetail.ts";
import { DORMER_RISE, slopeDormers } from "./roofKit/dormers.ts";
import { planPlots, type SlicePlots } from "./buildings/plots.ts";
import { plotRoof } from "./buildings/roofPlots.ts";
import {
  type RoofDeck,
  insetRing,
  roofFaces,
  sameShape,
  type HeightOnRoof,
  type RoofPoint,
} from "./buildings/roofShape.ts";
import {
  FLAT_UV,
  PLAIN,
  clipSpans,
  faceUv,
  overhangRing,
  planUv,
  quadGeometry,
  slabPieces,
  slabRing,
  type Quad,
  type Span,
} from "./buildings/quads.ts";
import { decalQuads, uvRect, type DecalTint } from "./decalLayout.ts";
import {
  roadMarkings,
  type MarkingColor,
  type MarkingLayout,
  type ZebraCrossing,
} from "./streetMarkings.ts";
import { mountWallAds, wallAdKeepOuts, type WallAdMount } from "./buildings/wallAds.ts";
import { setShoreUvs, shoreField, type ShoreField } from "./shoreField.ts";
import { waterfrontGeometry, type ParapetRun, type WaterfrontStyle } from "./waterfrontGeometry.ts";
import {
  asphaltTrianglesNearGround,
  DECK_SINK,
  ROAD_SINK,
  RoadSink,
  rasteriseRoadMask,
  type RoadMask,
} from "./roadSink.ts";

export const CHUNK_SIZE = 256;
const FRONTAGE_REACH = 12;
export const DRAPE_STEP = 3;
export const WATER_LIFT = 0.35;
export const KERB_BEVEL = 0;
export const KERB_WIDTH = 0.75;
export const KERB_FOOT = 0;
export const KERB_APRON = 0;
export const KERB_RISE = KERB_FOOT + DECK_SINK;
export const KERB_STEP = 2.5;
const KERB_MITER_LIMIT = 1.6;
export const ROAD_SPAN = 2.5;
export const MARKING_LIFT = 0.03;
export const PARAPET_OVERHANG = 0.35;
export const BASEMENT_SILL = 0.6;
export const PLINTH_RISE = 0.6;
const PLINTH_SNAP = 0.02;
const PLINTH_MERGE_TOLERANCE = 0.03;
const COPING_OVERHANG = 0.12;
const COPING_DEPTH = 0.18;
const COPING_TONE = 1.15;
const ABUT_PROBES = [COPING_OVERHANG / PARAPET_OVERHANG / 2, 0.5];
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
const ABUT_STEPS = 12;
const ABUT_BURY = 0.1;
const STREET_EDGE_PROBE = 0.25;
const PIER_STATIONS = 10;
const PIER_THICKNESS = 3;
const PIER_INSET = 1.2;
const PIER_MIN_DROP = 1.5;
const CUTWATER_REACH = 1.4;
const CAP_OVERHANG = 0.5;
const CAP_DEPTH = 0.8;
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
const WESTMINSTER_IRON = new Color("#52755F");
const WESTMINSTER_BAY_BOUNDARIES = [0, 0.125, 0.263, 0.413, 0.587, 0.737, 0.875, 1];
const ABUT_MIN_SPAN = 0.5;
const ZINC = new Color("#8E949A");

export const ROAD_LIFT: Record<RoadKind, number> = {
  pedestrian: 0.04,
  service: -ROAD_SINK,
  minor: -ROAD_SINK,
  major: -ROAD_SINK,
};
const DECK_LIFT = -DECK_SINK;

const ROAD_COLORS: Record<RoadKind, string> = {
  major: "#6D6B74",
  minor: "#74727B",
  service: "#7C7981",
  pedestrian: "#CBC4B4",
};
const PAVEMENT_BLEND = new Color("#C2BBB1");
const KERB_TOP_INNER = new Color("#DDD5C5");
const KERB_FACE_TOP = new Color("#99928B");
const KERB_FACE_GUTTER = new Color("#67626A");
const GUTTER_AO = 0.86;
const MARKING_COLORS: Record<MarkingColor, string> = { white: "#F5F5F5", yellow: "#FFD23F" };
const DECAL_TINTS: Record<DecalTint, string> = { ...MARKING_COLORS, none: "#FFFFFF" };
const FOOTWAY = "#CBC5BA";
const BRIDGE_KERB = "#928C82";
const FASCIA = "#C0B6A2";
const CORNICE_COLOR = "#DFD7C6";
const PIER_COLOR = "#B8B0A0";
const PARAPET = "#D9CFB8";
const PARAPET_TOP = "#EDE6D6";
const ROOF_EDGE_INSET = 0.35;
const FLUSH_OVERHANG = 0.06;
const FLUSH_CLEARANCE = 0.08;
const NEIGHBOUR_PROBE = 0.3;
const EXPOSURE_STEP = 1;
const EXPOSED = 0.05;
const SIBLING_REACH = 0.25;
const CLUTTER_RISE = 0.1;
const RIM_LIFT = 0.02;
const RIM_REACH = 1;
const RIM_TRIES = 4;
export interface CitySurface {
  waterfront?: Waterfront;
  surfaceHeight(x: number, y: number): number;
  terrainHeight(x: number, y: number): number;
  deckHeight(x: number, y: number): number;
  waterLevel(polygon: readonly Vec2[]): number;
}

export type ParapetDetail = "full" | "band" | "flat";

export interface CityDetail {
  cornices: boolean;
  ledges: LedgeSet;
  roofDetail: boolean;
  chimneys: number;
  dormers: boolean;
  projections: ProjectionSet;
  roadSpan: number;
  waterfront: WaterfrontStyle;
  trims: boolean;
  pilasters?: boolean;
  gableCopings?: boolean;
  parapet?: ParapetDetail;
}

export const FULL_DETAIL: CityDetail = {
  cornices: true,
  ledges: "every",
  roofDetail: true,
  chimneys: 1,
  dormers: true,
  projections: "all",
  roadSpan: ROAD_SPAN,
  waterfront: "full",
  trims: true,
  pilasters: true,
  gableCopings: true,
  parapet: "full",
};

export interface BuildingDecor {
  hidden?: ReadonlySet<number>;
  restyled?: ReadonlyMap<number, Restyle>;
  cutouts?: readonly LandmarkCutout[];
  detail?: CityDetail;
  record?: GeometryRecorder;
}

export type PieceKind =
  | "body"
  | "plinth"
  | "coping"
  | "parapet"
  | "crown"
  | "edge"
  | "roof"
  | "gableCoping"
  | "chimney"
  | "roofBox"
  | "ledge"
  | "pilaster"
  | ProjectionKind;

export interface SliceOutline {
  id: number;
  ring: readonly Vec2[];
}

export interface RecordedPiece {
  kind: PieceKind;
  geometry: BufferGeometry;
  slice?: SliceOutline;
}

export type GeometryRecorder = (building: number, piece: RecordedPiece) => void;

export interface SliceRing {
  building: number;
  ring: readonly Vec2[];
}

export interface CityGeometry {
  buildingChunks: BufferGeometry[];
  skippedBuildings: ReadonlySet<number>;
  trims: readonly TrimPlacement[];
  wallAdMounts: ReadonlyMap<number, WallAdMount>;
  drawnTops: ReadonlyMap<number, number>;
  sliceRings: readonly SliceRing[];
  areas: BufferGeometry | undefined;
  grass: BufferGeometry | undefined;
  banks: BufferGeometry | undefined;
  bankPaving: BufferGeometry | undefined;
  parapetRuns: readonly ParapetRun[];
  kerbs: BufferGeometry | undefined;
  roads: BufferGeometry | undefined;
  roadMask: RoadMask | undefined;
  markings: BufferGeometry | undefined;
  crossings: readonly ZebraCrossing[];
  roadHoles: readonly Vec2[][];
  bridges: BufferGeometry | undefined;
  water: BufferGeometry | undefined;
  shore: ShoreField;
  ramps: BufferGeometry | undefined;
}

export function buildCityGeometry(
  city: Pick<CityData, "buildings" | "roads" | "areas"> &
    Partial<Pick<CityData, "props" | "adSlots" | "bounds" | "origin" | "signals">>,
  surface: CitySurface,
  decor: BuildingDecor = {},
): CityGeometry {
  const ramps = (city.props ?? []).filter((prop): prop is RampProp => prop.kind === "ramp");
  const bridges = city.roads.filter((road) => road.bridge);
  const spans = bridgeSpans(
    bridges,
    surface.terrainHeight,
    city.roads.filter((road) => !road.bridge && road.kind !== "pedestrian"),
  );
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
    city.adSlots,
    city.origin,
  );
  const buildingPolys = new PolygonGrid(
    city.buildings.flatMap((b, i) => (skipped.has(i) ? [] : [b.footprint])),
  );
  const layout = buildRoadLayout(city.roads, city.bounds);
  const markings = roadMarkings(city.roads, layout, city.signals);
  const roadIndex = new DrivableRoadIndex(city.roads);
  const pedIndex = new DrivableRoadIndex(
    city.roads,
    undefined,
    (road) => !road.bridge && road.kind === "pedestrian",
  );
  const plazas = new PolygonGrid(
    city.areas.filter((area) => area.kind === "plaza").map((area) => area.polygon),
  );
  const parkPolygons = city.areas
    .filter((area) => area.kind === "park")
    .flatMap((area) => {
      let ring = cleanRing(area.polygon);
      if (ring.length < 3 || ringArea(ring) < 1) return [];
      if (signedArea(ring) < 0) ring = ring.reverse();
      return clipParkPolygon(ring, decor.cutouts).map(({ outer }) => outer);
    });
  const parks = new PolygonGrid(parkPolygons);
  const water = city.areas.filter((area) => area.kind === "water");
  const wet = waterBoxes(water);
  const river = city.bounds ? throughRiver(water, city.bounds) : undefined;
  const shore =
    river && city.bounds
      ? (surface.waterfront ??
        new Waterfront(river, city.bounds, city.roads, surface.surfaceHeight))
      : undefined;
  const groundDecks = new PolygonGrid(groundDeckQuads(spans, surface.surfaceHeight));
  const bridgeDecks = new PolygonGrid(
    spans.flatMap((span) =>
      [span.stations, ...span.abutments].flatMap((line) =>
        line.slice(1).map((b, i): Vec2[] => [line[i]!.left, line[i]!.right, b.right, b.left]),
      ),
    ),
  );
  const {
    geometry: roads,
    kerbs,
    holes: roadHoles,
  } = buildRoads(
    layout,
    city.roads,
    surface,
    (decor.detail ?? FULL_DETAIL).roadSpan,
    roadIndex,
    (x, y) => plazas.contains(x, y) || !parks.contains(x, y),
    buildingPolys,
    city.bounds,
    groundDecks,
  );
  const bridgeGeo = buildBridgesGeometry(
    city.roads,
    surface,
    spans,
    city.buildings,
    skipped,
    buildings.drawnTops,
  );
  const roadMask = rasteriseRoadMask(
    roads,
    asphaltTrianglesNearGround(bridgeGeo, surface.surfaceHeight, 0.5),
  );
  const banks =
    shore && river
      ? waterfrontGeometry(
          shore,
          surface.waterLevel(river.polygon) + WATER_LIFT,
          surface.surfaceHeight,
          { roads, kerbs, spans, style: (decor.detail ?? FULL_DETAIL).waterfront },
        )
      : { banks: undefined, bankPaving: undefined, parapetRuns: [] };
  const sink = new RoadSink(roadMask);
  return {
    buildingChunks: buildings.chunks,
    skippedBuildings: skipped,
    trims: buildings.trims,
    wallAdMounts: buildings.wallAdMounts,
    drawnTops: buildings.drawnTops,
    sliceRings: buildings.sliceRings,
    areas: buildAreas(
      city.areas,
      surface,
      roadIndex,
      plazas,
      parks,
      river,
      city.bounds,
      decor.cutouts,
    ),
    grass: grassGeometry(
      city.areas,
      (x, y) => surface.surfaceHeight(x, y) + AREA_LIFT,
      (x, y) =>
        !insideWaterBoxes(x, y, wet) &&
        !plazas.contains(x, y) &&
        !buildingPolys.contains(x, y) &&
        !insideCutouts(x, y, decor.cutouts) &&
        !roadIndex.insideOther(x, y, undefined, 2.2) &&
        !pedIndex.insideOther(x, y, undefined, 0.5) &&
        !bridgeDecks.contains(x, y) &&
        !insideAnyRamp(x, y, ramps),
    ),
    ...banks,
    kerbs,
    roads,
    roadMask,
    markings: buildMarkings(markings, surface, plazas, buildingPolys, spans),
    crossings: markings.crossings.filter(
      (crossing) => !isCovered(crossing, ...crossing.centre, plazas, buildingPolys),
    ),
    roadHoles,
    bridges: bridgeGeo,
    ...buildWater(water, surface, city.bounds),
    ramps: buildRampsGeometry(ramps, (x, y) =>
      bridgeDecks.contains(x, y)
        ? surface.deckHeight(x, y) + DECK_LIFT
        : surface.surfaceHeight(x, y) - sink.depth(x, y),
    ),
  };
}

function groundDeckQuads(spans: readonly BridgeSpan[], heightAt: HeightAt): Vec2[][] {
  return spans.flatMap((span) =>
    [span.stations, ...span.abutments].flatMap((line) =>
      line.slice(1).flatMap((b, i) => {
        const a = line[i]!;
        const mx = (a.left[0] + a.right[0] + b.left[0] + b.right[0]) * 0.25;
        const my = (a.left[1] + a.right[1] + b.left[1] + b.right[1]) * 0.25;
        return Math.min(a.height, b.height) - heightAt(mx, my) < 1.5
          ? [[a.left, a.right, b.right, b.left]]
          : [];
      }),
    ),
  );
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

function dedupeClose(points: readonly Vec2[], minSep = 1e-3): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    const prev = out.at(-1);
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > minSep) out.push(p);
  }
  return out;
}

function shapeOf(ring: readonly Vec2[]): Shape {
  return new Shape(ring.map(([x, y]) => new Vector2(x, y)));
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

  constructor(
    roads: readonly Road[],
    effWidth?: ReadonlyMap<Road, number>,
    include: (road: Road) => boolean = (road) => !road.bridge && road.kind !== "pedestrian",
  ) {
    for (const road of roads) {
      if (!include(road)) continue;
      const line = dedupe(road.points);
      const half = (effWidth?.get(road) ?? road.width) / 2;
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

    if (Number.isFinite(minDeckH)) skipped.add(index);
  });

  return { skipped, ceilings };
}

interface BuildingContext {
  roads: RoadIndex;
  slices: readonly SliceEnvelope[];
  keepOuts: ReadonlyMap<number, readonly KeepOut[]>;
  surface: CitySurface;
  detail: CityDetail;
  footprints: SpatialGrid<Vec2[]>;
  record?: (piece: RecordedPiece) => void;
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

function fillBlankAttributes(part: BufferGeometry): void {
  for (const name of ["pavement", "wallSurface"]) {
    if (!part.getAttribute(name))
      part.setAttribute(
        name,
        new BufferAttribute(new Float32Array(part.getAttribute("position").count), 1),
      );
  }
}

interface RoofLine {
  building: number;
  lift: number;
  planes: number[];
  ring: Vec2[];
  box: [minX: number, minY: number, maxX: number, maxY: number];
  sloped: boolean;
  heightAt: HeightOnRoof;
}

interface Exposure {
  ring: Vec2[];
  crowned: readonly Span[][];
  style: FacadeStyle;
  grid: StoreyGrid;
  top: number;
  corniced: boolean;
  roofed: boolean;
  record?: (piece: RecordedPiece) => void;
}

interface SliceDrawing {
  parts: BufferGeometry[];
  trims: TrimPlacement[];
  recent: Feature[];
  gables: Gable[];
  outline: RoofLine;
  exposure: Exposure;
}

function sliceParts(
  slice: SliceEnvelope,
  exposed: readonly EdgeExposure[],
  style: FacadeStyle,
  own: Vec2[],
  context: BuildingContext,
  fronts: SliceEnvelope,
  plots: SlicePlots,
  recent: readonly Feature[],
  frontage: readonly EdgeBays[],
  outlines: SpatialGrid<RoofLine>,
): SliceDrawing {
  const { ring, edges, start, wallTop: top, attic, grid } = slice;
  const heightAt = context.surface.surfaceHeight;
  const party = new Set(edges.flatMap((edge, i) => (edge.kind === "open" ? [] : [i])));
  const spans = slabSpans(ring, party, own, context.footprints);
  const facades = edges.map((edge): [number, number] =>
    edge.kind === "cut" ? PLAIN : [style.windows, NO_ATLAS],
  );
  const keepOuts = context.keepOuts.get(slice.id) ?? [];
  const body = quadGeometry(bodyQuads(fronts, exposed, facades, style, frontage))!;
  setPavement(body, heightAt);
  const copingSpans = edges.map((edge, i) => (edge.street ? spans[i]! : []));
  const record = context.record;
  const drawn = (piece: PieceKind, ...geometries: (BufferGeometry | undefined)[]) => {
    for (const geometry of geometries) if (geometry) record?.({ kind: piece, geometry });
  };
  const plinthPart = plinth(ring, edges, frontage, slice.foot, grid, style, heightAt);
  const coped = context.detail.cornices && !slice.undercroft;
  const copingPart = coped ? coping(ring, copingSpans, start, style) : undefined;
  drawn("body", body);
  drawn("plinth", plinthPart);
  drawn("coping", copingPart);
  const parts = [body, plinthPart, copingPart].filter((part) => part !== undefined);
  const { projections, recent: run } = slice.undercroft
    ? { projections: [], recent: [...recent] }
    : planProjections(
        {
          slice: fronts,
          exposure: exposed,
          plots,
          style,
          facades,
          keepOuts,
          roads: context.roads,
          footprints: context.footprints,
          own,
          recent,
          frontage,
        },
        context.detail.projections,
      );
  if (!slice.undercroft && style.kind !== "glass") {
    const ledges = quadGeometry(
      ledgeQuads(
        fronts,
        exposed,
        ledgeLines(grid, context.detail.ledges),
        context.slices,
        keepOuts,
        ledgeColor(style),
        bayParts(ring, projections),
      ),
    );
    if (ledges) parts.push(ledges);
    drawn("ledge", ledges);
  }
  const pilasters =
    slice.undercroft || context.detail.pilasters === false
      ? undefined
      : quadGeometry(pilasterQuads(slice, plots.joints, style));
  if (pilasters) parts.push(pilasters);
  drawn("pilaster", pilasters);
  const depth = projectionQuads(slice, style, projections);
  for (const kind of PROJECTION_KINDS) {
    const geometry = quadGeometry(depth[kind]);
    if (geometry) parts.push(geometry);
    drawn(kind, geometry);
  }
  const { detail } = context;
  const corniceSpans =
    attic > 0 ? clearOf(spans, exposed, context.slices, top - attic + EXPOSED) : spans;
  const dormers = new Set(
    detail.dormers && top - slice.foot <= DORMER_RISE
      ? fronts.edges.flatMap((edge, i) => (edge.street ? [i] : []))
      : [],
  );
  const low = slice.undercroft?.low;
  const line = roofline(
    {
      ring,
      party,
      spans: corniceSpans,
      style,
      start,
      top,
      attic,
      roof: slice.roof,
      plots,
      dormers,
    },
    {
      detail: detail.roofDetail && !low,
      chimneys: low ? 0 : detail.chimneys,
      parapet: detail.parapet,
    },
  );
  parts.push(...line.parapets);
  drawn("parapet", ...line.parapets);
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const crowns =
    attic > 0 ? [top - PARAPET_DROP, top, top + PARAPET_RISE] : [top, top + ROOF_EDGE_RISE];
  const rims = [...line.parapets, ...line.edges];
  const levels = [...new Set([...rims.flatMap(heightsOf), ...crowns])];
  const lift = slice.roof.inner || attic === 0 ? 0 : clearLift(levels, nearRims(outlines, ring));
  for (const geometry of rims) geometry.translate(0, lift, 0);
  const outline: RoofLine = {
    building: slice.building,
    lift,
    planes: levels.map((plane) => plane + lift),
    ring,
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    sloped: slice.roof.inner !== undefined,
    heightAt: slice.roof.heightAt,
  };
  const { roof } = line;
  if (roof) {
    parts.push(...roof.geometries);
    drawn("roof", ...roof.geometries);
  }
  parts.push(...line.edges, ...line.chimneys, ...line.boxes);
  drawn("edge", ...line.edges);
  drawn("chimney", ...line.chimneys);
  drawn("roofBox", ...line.boxes);
  const corniced = attic > 0;
  const edged = line.edges.length > 0;
  const crowned = corniced
    ? unfolded(ring, corniceSpans, PARAPET_OVERHANG)
    : ring.map((_, i): Span[] => (edged && !party.has(i) ? [[0, 1]] : []));
  const exposure: Exposure = {
    ring,
    crowned,
    style,
    grid,
    top,
    corniced,
    roofed: roof !== undefined,
    record,
  };
  const trims = [
    ...(detail.trims && !slice.undercroft
      ? streetTrims({
          slice: fronts,
          exposure: exposed,
          style,
          frontage,
          keepOuts: [...keepOuts, ...projections],
          cornice: corniced ? { spans: corniceSpans, base: top - attic } : undefined,
          groundAt: heightAt,
        })
      : []),
    ...balconyPlacements(ring, style, projections),
  ];
  return { parts, trims, recent: run, gables: roof?.gables ?? [], outline, exposure };
}

function crownExposedWalls(
  exposure: Exposure,
  own: RoofLine,
  outlines: SpatialGrid<RoofLine>,
): BufferGeometry[] {
  const { ring, crowned, style, grid, top, corniced } = exposure;
  const flush: Span[][] = [];
  const tight: Span[][] = [];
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
    let open: Span[] = [[0, 1]];
    const candidates = nearOutlines(outlines, own, [...near, ...far]);
    for (const outline of candidates) {
      for (const [from, to] of insideStretches(...far, outline.ring)) {
        const pieces = outline.sloped ? Math.max(1, Math.round((to - from) * steps)) : 1;
        for (let k = 0; k < pieces; k++) {
          const [low, high] = [lerp(from, to, k / pieces), lerp(from, to, (k + 1) / pieces)];
          const samples = outline.sloped ? [low, (low + high) / 2, high] : [(low + high) / 2];
          const height = Math.max(
            ...samples.map((t) => outline.heightAt(...out(t, NEIGHBOUR_PROBE)) ?? -Infinity),
          );
          const reach = outline.building === own.building ? SIBLING_REACH / length : 0;
          if (height >= top - EXPOSED)
            open = clipSpans(open, [
              [0, low - reach],
              [high + reach, 1],
            ]);
        }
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
  });
  const band = exposure.roofed
    ? { surface: KIND_SURFACE[style.kind], start: grid.origin }
    : undefined;
  const rise = corniced ? PARAPET_RISE : ROOF_EDGE_RISE;
  const crown = [
    ...(corniced
      ? parapet(ring, flush, style, {
          low: top - PARAPET_DROP,
          high: top + rise,
          overhang: FLUSH_OVERHANG,
          band,
        })
      : []),
    ...parapet(ring, corniced ? tight : flush.map((open, i) => [...open, ...tight[i]!]), style, {
      low: top,
      high: top + rise,
      overhang: 0,
      band,
    }),
  ];
  for (const geometry of crown) {
    geometry.translate(0, own.lift, 0);
    exposure.record?.({ kind: "crown", geometry });
  }
  return crown;
}

function nearRims(outlines: SpatialGrid<RoofLine>, ring: readonly Vec2[]): number[] {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return [
    ...outlines.near((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + RIM_REACH),
  ]
    .filter(
      ({ box }) =>
        box[2] >= x0 - RIM_REACH &&
        box[0] <= x1 + RIM_REACH &&
        box[3] >= y0 - RIM_REACH &&
        box[1] <= y1 + RIM_REACH,
    )
    .flatMap(({ planes }) => planes);
}

function clearLift(own: readonly number[], others: readonly number[]): number {
  const clashes = (lift: number) =>
    own.filter((plane) => others.some((other) => Math.abs(other - plane - lift) < RIM_LIFT - 1e-6))
      .length;
  let best = 0;
  for (let k = 1; k <= RIM_TRIES && clashes(best) > 0; k++)
    if (clashes(k * RIM_LIFT) < clashes(best)) best = k * RIM_LIFT;
  return best;
}

function heightsOf(geometry: BufferGeometry): number[] {
  const position = geometry.getAttribute("position");
  return Array.from(
    { length: position.count },
    (_, i) => Math.round(position.getY(i) * 1000) / 1000,
  );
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

export interface RooflineFrame {
  ring: Vec2[];
  party: ReadonlySet<number>;
  spans: readonly Span[][];
  style: FacadeStyle;
  start: number;
  top: number;
  attic: number;
  roof: RoofEnvelope;
  plots: SlicePlots;
  dormers: ReadonlySet<number>;
}

export interface RoofDress {
  detail: boolean;
  chimneys: number;
  parapet?: ParapetDetail;
}

export interface RooflineParts {
  parapets: BufferGeometry[];
  roof?: Roof;
  edges: BufferGeometry[];
  chimneys: BufferGeometry[];
  boxes: BufferGeometry[];
}

export function roofline(
  { ring, party, spans, style, start, top, attic, roof: shape, plots, dormers }: RooflineFrame,
  { detail, chimneys: share, parapet }: RoofDress,
  profile: Profile = CORNICE,
): RooflineParts {
  const roof = shape.inner
    ? roofGeometry(ring, party, shape, shape.inner, [top, start], style, plots, dormers)
    : undefined;
  const band = roof ? { surface: KIND_SURFACE[style.kind], start } : undefined;
  const corniced = attic > 0;
  const parapetMode = parapet ?? (detail ? "full" : "band");
  const corniceProfile =
    parapet === undefined
      ? detail
        ? profile
        : profile.slice(1)
      : parapetMode === "full"
        ? profile
        : parapetMode === "band"
          ? BAND
          : BAND.slice(1);
  const cornice = corniced
    ? quadGeometry(
        corniceQuads(
          ring,
          spans,
          top - attic,
          corniceProfile,
          { color: new Color(style.trim), band },
          plots,
        ),
      )
    : undefined;
  const parapets = cornice ? [cornice] : [];
  const deck: RoofDeck = { height: roof ? shape.crest : top, heightAt: shape.heightAt };
  const chimneys = roofChimneys(ring, deck, style, start, share);
  if (!detail) return { parapets, roof, edges: [], chimneys, boxes: [] };
  const edges = !roof && !corniced ? roofEdge(ring, top, style, party) : [];
  const stacks = chimneys.map(bounds);
  const boxes = roofDetail(ring, deck, style, start, top - start, roof).filter((box) => {
    const own = bounds(box);
    return !stacks.some((stack) => clash(own, stack));
  });
  return { parapets, roof, edges, chimneys, boxes };
}

function bounds(geometry: BufferGeometry): Box3 {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

function clash(a: Box3, b: Box3): boolean {
  const span = (axis: "x" | "y" | "z") =>
    Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]);
  return span("x") > 0 && span("z") > 0 && span("y") > CLUTTER_RISE;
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

interface SlopeColumn {
  from: number;
  to: number;
  top: [number, number];
}

function mergeSlopeRuns<T extends SlopeColumn>(
  columns: readonly T[],
  sameGroup: (a: T, b: T) => boolean,
): T[] {
  interface Run {
    value: T;
    points: [number, number][];
  }
  const runs: Run[] = [];
  for (const next of columns) {
    const last = runs.at(-1);
    const points: [number, number][] = last ? [...last.points, [next.to, next.top[1]]] : [];
    const collinear =
      last !== undefined &&
      Math.abs(last.value.to - next.from) < 1e-6 &&
      Math.abs(last.value.top[1] - next.top[0]) <= 1e-6 &&
      sameGroup(last.value, next) &&
      next.to > last.value.from &&
      points
        .slice(1, -1)
        .every(
          ([t, h]) =>
            Math.abs(
              h -
                lerp(
                  points[0]![1],
                  next.top[1],
                  (t - last.value.from) / (next.to - last.value.from),
                ),
            ) <= PLINTH_MERGE_TOLERANCE,
        );
    if (last && collinear) {
      last.value = {
        ...last.value,
        to: next.to,
        top: [last.value.top[0], next.top[1]],
      };
      last.points = points;
    } else {
      runs.push({
        value: { ...next },
        points: [
          [next.from, next.top[0]],
          [next.to, next.top[1]],
        ],
      });
    }
  }
  return runs.map(({ value }) => value);
}

function plinth(
  ring: Vec2[],
  edges: readonly Edge[],
  frontage: readonly EdgeBays[],
  bottom: number,
  grid: StoreyGrid,
  style: FacadeStyle,
  heightAt: (x: number, y: number) => number,
): BufferGeometry | undefined {
  const stone = plinthStone(style);
  const wallColor = new Color(style.wall);
  const wall = KIND_SURFACE[style.kind];
  const { origin: start, storey } = grid;
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const quads: Quad[] = [];
  edges.forEach((edge, i) => {
    if (edge.kind === "cut") return;
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const bays = frontage[i]!;
    const point = (t: number): Vec2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    const face = (
      [left, right]: [number, number],
      [lowLeft, lowRight]: [number, number],
      [highLeft, highRight]: [number, number],
      uv: StoreyGrid,
      color: Color,
      facade: [number, number],
      surface: WallSurface,
    ) => {
      if (right - left < 1e-6 || Math.max(highLeft - lowLeft, highRight - lowRight) < 1e-6) return;
      const [p, q] = [point(left), point(right)];
      const [u0, u1] = [edgeU(bays, left), edgeU(bays, right)];
      const corners: [Vec2, number, number][] = [
        [p, lowLeft, u0],
        [q, lowRight, u1],
        [q, highRight, u1],
        [p, highLeft, u0],
      ];
      const kept = corners.filter(([, h], k) => k < 2 || Math.abs(h - corners[3 - k]![1]) > 1e-6);
      quads.push({
        corners: kept.map(([c, h]) => at(c, h)),
        uv: kept.map(([, h, u]) => [u, gridUv(uv, h)]),
        color,
        facade,
        surface,
      });
    };
    const columns = edgePieces(bays).map(({ from, to, windowed }) => {
      const ground = wallSamples(point(from), point(to)).map(([x, y]) => heightAt(x, y));
      const storeys = Math.max(
        0,
        Math.floor((start - Math.max(...ground) - BASEMENT_SILL) / storey),
      );
      const origin = start - storeys * storey;
      const [first, last] = [ground[0]!, ground.at(-1)!];
      const lift = Math.max(
        0,
        ...ground.map(
          (h, k) => h + PLINTH_MIN - lerp(first, last, k / (ground.length - 1)) - PLINTH_RISE,
        ),
      );
      const below = (h: number) => (h < origin - PLINTH_SNAP ? h : origin);
      const top: [number, number] = [
        below(first + PLINTH_RISE + lift),
        below(last + PLINTH_RISE + lift),
      ];
      return { from, to, windowed, storeys, origin, top };
    });
    for (const { from, to, top } of mergeSlopeRuns(columns, () => true))
      face([from, to], [bottom, bottom], top, grid, stone, PLAIN, WALL_SURFACE.stone);
    for (const { from, to, origin, top } of mergeSlopeRuns(
      columns.filter(({ top, origin }) => !(top[0] >= origin - 1e-6 && top[1] >= origin - 1e-6)),
      (a, b) => Math.abs(a.origin - b.origin) < 1e-6,
    )) {
      const level: [number, number] = [origin, origin];
      face([from, to], top, level, grid, wallColor, PLAIN, wall);
    }
    for (const { from, to, windowed, storeys, origin } of mergeSlopeRuns(
      columns
        .filter(({ storeys }) => storeys > 0)
        .map((column) => ({ ...column, top: [start, start] as [number, number] })),
      (a, b) =>
        Math.abs(a.origin - b.origin) < 1e-6 &&
        a.storeys === b.storeys &&
        a.windowed === b.windowed,
    )) {
      face(
        [from, to],
        [origin, origin],
        [start, start],
        { origin, storey, rows: storeys },
        wallColor,
        windowed ? [style.windows, NO_ATLAS] : PLAIN,
        wall,
      );
    }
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

interface Roof {
  geometries: BufferGeometry[];
  rise: number;
  top: Vec2[];
  gables: Gable[];
}

const along = (from: Vec2, [dx, dy]: Vec2, [x, y]: Vec2) => (x - from[0]) * dx + (y - from[1]) * dy;

function roofGeometry(
  ring: Vec2[],
  party: ReadonlySet<number>,
  { eaves, rise, crest: ridge }: RoofEnvelope,
  inner: Vec2[],
  [foot, start]: [foot: number, start: number],
  style: FacadeStyle,
  plots: SlicePlots,
  dormers: ReadonlySet<number>,
): Roof | undefined {
  const tiles = new Color(style.roof);
  const tileSurface = roofSurface(style.roof);
  const gable = new Color(style.wall);
  const wall = KIND_SURFACE[style.kind];
  const stone = plinthStone(style);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const gables: Gable[] = [];
  const quads: Quad[] = [];
  for (const i of party) {
    const j = (i + 1) % ring.length;
    const [a, b] = [ring[i]!, ring[j]!];
    const d = direction(a, b);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const scale = BAY_METRES / wallLayout(length).width;
    const outward: Vec2 = [d[1], -d[0]];
    const rake: [Vec2, number][] = [
      [a, eaves],
      [inner[i]!, ridge],
      [inner[j]!, ridge],
      [b, eaves],
    ];
    gables.push({ edge: i, rake, outward, stone });
    const face = (points: [Vec2, number][]): Quad => ({
      corners: points.map(([p, h]) => at(p, h)),
      uv: points.map(([p, h]) => [along(a, d, p) * scale, h - start]),
      color: gable,
      facade: PLAIN,
      surface: wall,
    });
    quads.push(face([rake[0]!, rake[3]!, rake[2]!, rake[1]!]));
    if (eaves > foot)
      quads.push(
        face([
          [a, foot],
          [b, foot],
          [b, eaves],
          [a, eaves],
        ]),
      );
  }
  const deck =
    style.roofShape === "mansard"
      ? { color: ZINC, surface: WALL_SURFACE.zinc }
      : { color: tiles.clone().multiplyScalar(0.9), surface: tileSurface };
  const cut: Quad[] = [];
  for (const { edge, points, cut: split } of plotRoof(
    ring,
    roofFaces(ring, party, inner, eaves, ridge),
    plots.joints,
  )) {
    if (edge < 0) {
      quads.push(...fan(points, ([p]) => planUv(p), deck.color, deck.surface));
      continue;
    }
    const a = ring[edge]!;
    const d = direction(a, ring[(edge + 1) % ring.length]!);
    const up: Vec2 = [-d[1], d[0]];
    const dormered =
      style.roofShape === "mansard" && dormers.has(edge)
        ? slopeDormers(points, [a, ring[(edge + 1) % ring.length]!], tiles, tileSurface)
        : undefined;
    (split ? cut : quads).push(
      ...(dormered ??
        fan(
          points,
          ([p, h]) => [along(a, d, p), Math.hypot(along(a, up, p), h - eaves)],
          tiles,
          tileSurface,
        )),
    );
  }
  const geometries = [quadGeometry(quads), quadGeometry(cut)].filter((part) => part !== undefined);
  return geometries.length > 0 ? { geometries, rise, top: inner, gables } : undefined;
}

function fan(
  points: readonly RoofPoint[],
  uv: (point: RoofPoint) => [number, number],
  color: Color,
  surface: WallSurface,
): Quad[] {
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  return points.slice(2).map((_, m) => {
    const corners = [points[0]!, points[m + 1]!, points[m + 2]!];
    return {
      corners: corners.map(([p, h]) => at(p, h)),
      uv: corners.map(uv),
      color,
      facade: PLAIN,
      surface,
    };
  });
}

export function parapetRing(ring: readonly Vec2[], party: ReadonlySet<number>): Vec2[] {
  return overhangRing(
    ring,
    ring.map((_, i) => (party.has(i) ? 0 : PARAPET_OVERHANG)),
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

interface ParapetShape {
  low: number;
  high: number;
  overhang: number;
  band?: { surface: WallSurface; start: number };
}

function parapet(
  ring: Vec2[],
  spans: readonly Span[][],
  style: FacadeStyle,
  { low, high, overhang, band }: ParapetShape,
): BufferGeometry[] {
  if (spans.every((open) => open.length === 0)) return [];
  const outer = slabRing(ring, spans, overhang);
  const trim = new Color(style.trim);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const flat = FLAT_UV;
  const quads: Quad[] = [];
  for (const [oa, ob, ra, rb] of slabPieces(ring, outer, spans)) {
    const layout = bayLayout(Math.hypot(ob[0] - oa[0], ob[1] - oa[1]));
    const span = wallU(layout, 1) - wallU(layout, 0);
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
  }
  const geometry = quadGeometry(quads.flatMap(solidParts));
  return geometry ? [geometry] : [];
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

function frontages(slice: SliceEnvelope, roads: RoadIndex): SliceEnvelope {
  const { ring, edges } = slice;
  const near = (x: number, y: number) => roads.near(x, y, FRONTAGE_REACH);
  return {
    ...slice,
    edges: edges.map((edge, i) => ({
      ...edge,
      street:
        edge.street ||
        (edge.kind === "open" && facesStreet(ring[i]!, ring[(i + 1) % ring.length]!, near)),
    })),
  };
}

function buildBuildingChunks(
  buildings: readonly Building[],
  roads: readonly Road[],
  surface: CitySurface,
  decor: BuildingDecor,
  skipped: ReadonlySet<number> = new Set(decor.hidden),
  ceilings: ReadonlyMap<number, number> = new Map(),
  adSlots: CityData["adSlots"] = [],
  origin?: CityData["origin"],
): {
  chunks: BufferGeometry[];
  trims: TrimPlacement[];
  drawnTops: Map<number, number>;
  sliceRings: SliceRing[];
  wallAdMounts: ReadonlyMap<number, WallAdMount>;
} {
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
  const roadIndex = new RoadIndex(roads);
  const env = buildEnvelope({
    buildings,
    roads: roadIndex,
    heightAt: surface.surfaceHeight,
    hidden: skipped,
    restyled: decor.restyled,
    ceilings,
    cutouts: decor.cutouts,
    origin,
  });
  const wallAdMounts = mountWallAds(adSlots, env.slices);
  const context: BuildingContext = {
    roads: roadIndex,
    slices: env.slices,
    keepOuts: wallAdKeepOuts(wallAdMounts, env.slices),
    surface,
    detail: decor.detail ?? FULL_DETAIL,
    footprints,
  };
  const exposed = exposeCity(
    env,
    solidGrid([...sliceSolids(env), ...landmarkSolids(buildings, decor.hidden ?? new Set())]),
  );
  const chunks = new Map<string, BufferGeometry[]>();
  const outlines = new SpatialGrid<RoofLine>(32);
  const exposures: [Exposure, RoofLine, BufferGeometry[]][] = [];
  const { record } = decor;
  const frontage = new Map(
    env.slices.map((slice) => [
      slice.id,
      frontageBays(
        slice.ring,
        slice.edges,
        env.styles[slice.building]!.windows,
        exposed.get(slice.id),
      ),
    ]),
  );
  const runs = new Map<number, Feature[]>();
  const trims: TrimPlacement[] = [];
  for (const slice of env.slices) {
    const index = slice.building;
    const outline: SliceOutline = { id: slice.id, ring: slice.ring };
    const { footprint } = buildings[index]!;
    const style = env.styles[index]!;
    const fronts = frontages(slice, context.roads);
    const keepOuts = context.keepOuts.get(slice.id) ?? [];
    const sliceFrontage = frontage.get(slice.id)!;
    const plots = planPlots(fronts, exposed.get(slice.id)!, keepOuts, style, sliceFrontage);
    const drawing = sliceParts(
      slice,
      exposed.get(slice.id)!,
      style,
      footprint,
      record
        ? { ...context, record: (piece) => record(index, { ...piece, slice: outline }) }
        : context,
      fronts,
      plots,
      runs.get(index) ?? [],
      sliceFrontage,
      outlines,
    );
    runs.set(index, drawing.recent);
    trims.push(...drawing.trims);
    const copings =
      context.detail.gableCopings === false
        ? []
        : gableCopings(slice, drawing.gables, exposed.get(slice.id)!, env.slices);
    for (const geometry of copings)
      record?.(index, { kind: "gableCoping", geometry, slice: outline });
    drawing.parts.push(...copings);
    drawing.parts.forEach(fillBlankAttributes);
    const key = chunkKey(footprint);
    const list = chunks.get(key) ?? [];
    list.push(...drawing.parts);
    chunks.set(key, list);
    outlines.insertBox(...drawing.outline.box, drawing.outline);
    if (!slice.undercroft) exposures.push([drawing.exposure, drawing.outline, list]);
  }
  for (const [exposure, outline, list] of exposures) {
    const crown = crownExposedWalls(exposure, outline, outlines);
    crown.forEach(fillBlankAttributes);
    list.push(...crown);
  }
  return {
    chunks: [...chunks.values()].flatMap((parts) => mergeAndDispose(parts) ?? []),
    trims,
    drawnTops: env.tops,
    wallAdMounts,
    sliceRings: env.slices.map(({ building, ring }) => ({ building, ring })),
  };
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
  return [
    [
      [outer, KERB_FOOT],
      [inner, KERB_FOOT],
      [inner, roadLift],
    ],
    [
      [-inner, roadLift],
      [-inner, KERB_FOOT],
      [-outer, KERB_FOOT],
    ],
  ];
}

class RibbonBuilder {
  private positions: number[] = [];
  private colors: number[] = [];
  private surfaces: number[] = [];
  private indices: number[] = [];
  private tierStarts: number[] = [];
  private uvs: number[] = [];
  private explicitNormalIndices: number[] = [];
  private explicitNormalValues: number[] = [];
  private lastRibbon = Infinity;

  constructor(
    private readonly textured = false,
    private readonly flatUv?: Vec2,
  ) {}

  tier(): void {
    this.tierStarts.push(this.indices.length);
  }

  add(
    points: readonly Vec2[],
    sections: readonly Section[],
    heightAt: HeightAt,
    color: Color | readonly Color[],
    surface: Surface = "none",
    drape = true,
    widthProfile?: { halfs: readonly number[]; base: number; mode: "scale" | "shift" },
  ): void {
    const line = dedupe(points);
    if (line.length < 2 || sections.length < 2) return;
    const base = this.positions.length / 3;
    this.lastRibbon = base;
    const weights = surfaceWeights(surface);
    for (let i = 0; i < line.length; i++) {
      const [nx, ny, scale] = miterNormal(line, i);
      const [x, y] = line[i]!;
      const centre = drape ? 0 : heightAt(x, y);
      sections.forEach(([offset, lift], k) => {
        let eff = offset;
        if (widthProfile) {
          const h = widthProfile.halfs[i] ?? widthProfile.base;
          eff =
            widthProfile.mode === "scale"
              ? offset * (h / widthProfile.base)
              : offset + Math.sign(offset) * (h - widthProfile.base);
        }
        const px = x + nx * eff * scale;
        const py = y + ny * eff * scale;
        const c = Array.isArray(color) ? color[k]! : color;
        const level = drape ? heightAt(px, py) : centre;
        this.positions.push(px, level + lift, -py);
        this.colors.push(c.r, c.g, c.b);
        if (this.textured) this.surfaces.push(...weights);
        if (this.flatUv) this.uvs.push(...this.flatUv);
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

  capEnds(sections: readonly Section[]): void {
    const stride = sections.length;
    const count = this.positions.length / 3;
    if (count < this.lastRibbon + 2 * stride) return;
    const floor = Math.min(...sections.map(([, lift]) => lift));
    for (const end of [this.lastRibbon, count - stride]) {
      const bottom = this.positions.length / 3;
      for (let k = 0; k < stride; k++) {
        const v = (end + k) * 3;
        this.positions.push(
          this.positions[v]!,
          this.positions[v + 1]! - sections[k]![1] + floor,
          this.positions[v + 2]!,
        );
        this.colors.push(this.colors[v]!, this.colors[v + 1]!, this.colors[v + 2]!);
        if (this.textured)
          this.surfaces.push(...this.surfaces.slice((end + k) * 4, (end + k) * 4 + 4));
      }
      for (let k = 0; k < stride - 1; k++) {
        const a = end + k;
        const b = bottom + k;
        this.indices.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  /**
   * Emit a continuous sharp 3-row curb (top tread + vertical riser) with split normals at the lip.
   * Gutter height is sampled once per station so the curb face is a fixed vertical drop below the lip.
   */
  addSharpKerb(
    points: readonly Vec2[],
    closed: boolean,
    width: number,
    depth: number,
    heightAt: HeightAt,
    maxReachAt?: (x: number, y: number, dx: number, dy: number, maxW: number) => number,
  ): void {
    const line = dedupeClose(points, 1e-3);
    if (closed && line.length >= 2) {
      const [fx, fy] = line[0]!;
      const [lx, ly] = line.at(-1)!;
      if (Math.hypot(fx - lx, fy - ly) < 1e-3) line.pop();
    }
    const n = line.length;
    if (n < (closed ? 3 : 2)) return;

    const weights = surfaceWeights("slab");
    const pushVertex = (x: number, y: number, z: number, color: Color): void => {
      this.positions.push(x, y, z);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
      if (this.flatUv) this.uvs.push(...this.flatUv);
    };

    const base = this.positions.length / 3;
    const outPts: Vec2[] = [];
    const lipHeights: number[] = [];
    const outerHeights: number[] = [];

    for (let i = 0; i < n; i++) {
      const curr = line[i]!;
      const prev = closed ? line[(i - 1 + n) % n]! : line[i - 1];
      const next = closed ? line[(i + 1) % n]! : line[i + 1];
      const incoming = prev ? direction(prev, curr) : undefined;
      const outgoing = next ? direction(curr, next) : undefined;
      const a = incoming ?? outgoing!;
      const b = outgoing ?? incoming!;
      let tx = a[0] + b[0];
      let ty = a[1] + b[1];
      const tLen = Math.hypot(tx, ty);
      if (tLen < 1e-6) {
        tx = a[0];
        ty = a[1];
      } else {
        tx /= tLen;
        ty /= tLen;
      }
      const nx = -ty;
      const ny = tx;
      const cos = nx * -a[1] + ny * a[0];
      const scale = Math.min(KERB_MITER_LIMIT, 1 / Math.max(cos, 0.25));
      const dx = nx * scale;
      const dy = ny * scale;
      const maxWidth = cos < 0.25 ? width * 0.5 : width;
      const effW = maxReachAt ? maxReachAt(curr[0], curr[1], dx, dy, maxWidth) : maxWidth;
      const ox = curr[0] + dx * effW;
      const oy = curr[1] + dy * effW;
      const gutterH = heightAt(curr[0], curr[1]);
      const outerH = heightAt(ox, oy);
      outPts.push([ox, oy]);
      lipHeights.push(gutterH);
      outerHeights.push(outerH);

      // Pair 0: top face (outer -> inner lip), normal +Y.
      pushVertex(ox, outerH, -oy, PAVEMENT_BLEND);
      pushVertex(curr[0], gutterH, -curr[1], KERB_TOP_INNER);
      // Pair 1: vertical curb face (inner lip -> gutter bottom), normal into street.
      pushVertex(curr[0], gutterH, -curr[1], KERB_FACE_TOP);
      pushVertex(curr[0], gutterH - depth, -curr[1], KERB_FACE_GUTTER);
    }

    const validTopTri = (p0: Vec2, p1: Vec2, p2: Vec2): boolean =>
      (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) > 1e-5;

    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % n;
      const aTop = base + i * 4;
      const cTop = base + ni * 4;
      const oi = outPts[i]!;
      const ii = line[i]!;
      const on = outPts[ni]!;
      const inPt = line[ni]!;
      if (validTopTri(oi, ii, on)) this.indices.push(aTop, aTop + 1, cTop);
      if (validTopTri(ii, inPt, on)) this.indices.push(aTop + 1, cTop + 1, cTop);
      const aFace = aTop + 2;
      const cFace = cTop + 2;
      this.indices.push(aFace, aFace + 1, cFace, aFace + 1, cFace + 1, cFace);
    }

    if (!closed) {
      const pushCapTri = (idx: number, flip: boolean): void => {
        const [ox, oy] = outPts[idx]!;
        const [ix, iy] = line[idx]!;
        const hOuter = outerHeights[idx]!;
        const hLip = lipHeights[idx]!;
        const vBase = this.positions.length / 3;
        pushVertex(ox, hOuter, -oy, PAVEMENT_BLEND);
        pushVertex(ix, hLip, -iy, KERB_FACE_TOP);
        pushVertex(ix, hLip - depth, -iy, KERB_FACE_GUTTER);
        if (flip) this.indices.push(vBase, vBase + 2, vBase + 1);
        else this.indices.push(vBase, vBase + 1, vBase + 2);
      };
      pushCapTri(0, true);
      pushCapTri(n - 1, false);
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

  quad(
    corners: readonly Vec2[],
    uvs: readonly Vec2[],
    lift: number,
    heightAt: HeightAt,
    color: Color,
  ): void {
    const base = this.positions.length / 3;
    corners.forEach(([x, y], i) => {
      this.positions.push(x, heightAt(x, y) + lift, -y);
      this.colors.push(color.r, color.g, color.b);
      this.uvs.push(...uvs[i]!);
    });
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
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
      const eps = 0.5;
      const dhdx = (heightAt(x + eps, y) - heightAt(x - eps, y)) / (2 * eps);
      const dhdy = (heightAt(x, y + eps) - heightAt(x, y - eps)) / (2 * eps);
      const invLen = 1 / Math.hypot(dhdx, 1, dhdy);
      const v = this.positions.length / 3;
      this.explicitNormalIndices.push(v);
      this.explicitNormalValues.push(-dhdx * invLen, invLen, dhdy * invLen);
      this.positions.push(x, heightAt(x, y) + lift, -y);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
    }
    for (let i = 1; i + 1 < ring.length; i++) {
      this.indices.push(base, base + i, base + i + 1);
    }
  }

  bankQuadStrip(
    outer: readonly Vec2[],
    inner: readonly Vec2[],
    outerY: readonly number[],
    innerY: readonly number[],
    color: Color,
    surface: Surface,
  ): void {
    const count = outer.length;
    if (count < 2 || inner.length !== count || outerY.length !== count || innerY.length !== count)
      return;
    const base = this.positions.length / 3;
    const weights = surfaceWeights(surface);
    for (let i = 0; i < count; i++) {
      const [ox, oy] = outer[i]!;
      const [ix, iy] = inner[i]!;
      this.positions.push(ox, outerY[i]!, -oy);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
      this.positions.push(ix, innerY[i]!, -iy);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
    }
    for (let i = 0; i < count - 1; i++) {
      const o0 = base + i * 2;
      const i0 = o0 + 1;
      const o1 = o0 + 2;
      const i1 = o0 + 3;
      this.indices.push(o0, o1, i1, o0, i1, i0);
    }
  }

  edgeRibbon(
    leftEdge: readonly Vec2[],
    rightEdge: readonly Vec2[],
    width: number,
    span: number,
    lift: number,
    heightAt: HeightAt,
    color: Color,
    gutter: Color,
  ): void {
    if (leftEdge.length < 2 || rightEdge.length !== leftEdge.length) return;
    const leftRows: Vec2[] = [leftEdge[0]!];
    const rightRows: Vec2[] = [rightEdge[0]!];
    for (let i = 1; i < leftEdge.length; i++) {
      const l0 = leftEdge[i - 1]!;
      const l1 = leftEdge[i]!;
      const r0 = rightEdge[i - 1]!;
      const r1 = rightEdge[i]!;
      const segLen = Math.max(
        Math.hypot(l1[0] - l0[0], l1[1] - l0[1]),
        Math.hypot(r1[0] - r0[0], r1[1] - r0[1]),
      );
      const sub = Math.max(1, Math.ceil(segLen / DRAPE_STEP));
      for (let k = 1; k <= sub; k++) {
        const f = k / sub;
        leftRows.push([l0[0] + (l1[0] - l0[0]) * f, l0[1] + (l1[1] - l0[1]) * f]);
        rightRows.push([r0[0] + (r1[0] - r0[0]) * f, r0[1] + (r1[1] - r0[1]) * f]);
      }
    }
    const cols = Math.max(2, Math.ceil(width / span));
    const stride = cols + 1;
    const base = this.positions.length / 3;
    const weights = surfaceWeights("asphalt");
    for (let r = 0; r < leftRows.length; r++) {
      const [lx, ly] = leftRows[r]!;
      const [rx, ry] = rightRows[r]!;
      for (let k = 0; k <= cols; k++) {
        const f = k / cols;
        const px = lx + (rx - lx) * f;
        const py = ly + (ry - ly) * f;
        const c = k === 0 || k === cols ? gutter : color;
        this.positions.push(px, heightAt(px, py) + lift, -py);
        this.colors.push(c.r, c.g, c.b);
        if (this.textured) this.surfaces.push(...weights);
      }
    }
    for (let r = 0; r < leftRows.length - 1; r++) {
      for (let k = 0; k < cols; k++) {
        const a = base + r * stride + k;
        const c = a + stride;
        this.indices.push(a, a + 1, c, a + 1, c + 1, c);
      }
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
    if (this.flatUv)
      geometry.setAttribute("uv", new BufferAttribute(new Float32Array(this.uvs), 2));
    geometry.setIndex(this.indices);
    const starts = [...new Set([0, ...this.tierStarts])].filter(
      (start) => start < this.indices.length,
    );
    starts.sort((a, b) => a - b);
    if (starts.length > 1) {
      starts.forEach((start, k) => {
        geometry.addGroup(start, (starts[k + 1] ?? this.indices.length) - start, 0);
      });
    }
    geometry.computeVertexNormals();
    if (this.explicitNormalIndices.length > 0) {
      const normalAttr = geometry.getAttribute("normal");
      for (let i = 0; i < this.explicitNormalIndices.length; i++) {
        const idx = this.explicitNormalIndices[i]!;
        const base = i * 3;
        normalAttr.setXYZ(
          idx,
          this.explicitNormalValues[base]!,
          this.explicitNormalValues[base + 1]!,
          this.explicitNormalValues[base + 2]!,
        );
      }
    }
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export const AREA_LIFT = 0.06;
const AREA_COLORS = { plaza: "#C2BBB1", park: "#698C4E", parkEdge: "#B3ACA0" } as const;
const AREA_MAX_EDGE = 8;
const AREA_MIN_EDGE = 1.2;
const AREA_ERR = 0.015;
const AREA_MAX_DEPTH = 7;
const PARK_EDGE_WIDTH = 0.28;
const PARK_EDGE_STEP = 8;
const PARK_EDGE_LIFT = AREA_LIFT + 0.015;
const LAKE_BANK_COLOR = "#627D48";
const LAKE_BANK_STEP = 4;
const LAKE_BANK_OUT = 0.25;
const LAKE_BANK_IN = 1.8;
const LAKE_BANK_DROP = 0.6;
const PLAZA_CURB_COLOR = "#E6DFD2";
const PLAZA_CURB_WALL_COLOR = "#C8BFB0";
const PLAZA_CURB_HEIGHT = 0.42;
const PLAZA_CURB_WALL_DROP = 0.55;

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
  const shouldSplit = (
    px: number,
    py: number,
    ph: number,
    qx: number,
    qy: number,
    qh: number,
  ): boolean => {
    const len = Math.hypot(qx - px, qy - py);
    if (len <= AREA_MIN_EDGE) return false;
    if (len > AREA_MAX_EDGE) return true;
    const mh = heightAt((px + qx) * 0.5, (py + qy) * 0.5);
    return Math.abs(mh - (ph + qh) * 0.5) > AREA_ERR;
  };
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
    if (depth < AREA_MAX_DEPTH) {
      const sAB = shouldSplit(ax, ay, ah, bx, by, bh);
      const sBC = shouldSplit(bx, by, bh, cx, cy, ch);
      const sCA = shouldSplit(cx, cy, ch, ax, ay, ah);
      const count = (sAB ? 1 : 0) + (sBC ? 1 : 0) + (sCA ? 1 : 0);
      if (count === 3) {
        const mabx = (ax + bx) * 0.5;
        const maby = (ay + by) * 0.5;
        const mabh = heightAt(mabx, maby);
        const mbcx = (bx + cx) * 0.5;
        const mbcy = (by + cy) * 0.5;
        const mbch = heightAt(mbcx, mbcy);
        const mcax = (cx + ax) * 0.5;
        const mcay = (cy + ay) * 0.5;
        const mcah = heightAt(mcax, mcay);
        emit(ax, ay, ah, mabx, maby, mabh, mcax, mcay, mcah, depth + 1);
        emit(mabx, maby, mabh, bx, by, bh, mbcx, mbcy, mbch, depth + 1);
        emit(mbcx, mbcy, mbch, cx, cy, ch, mcax, mcay, mcah, depth + 1);
        emit(mabx, maby, mabh, mbcx, mbcy, mbch, mcax, mcay, mcah, depth + 1);
        return;
      }
      if (count === 1) {
        const [ux, uy, uh, vx, vy, vh, wx, wy, wh] = sAB
          ? [ax, ay, ah, bx, by, bh, cx, cy, ch]
          : sBC
            ? [bx, by, bh, cx, cy, ch, ax, ay, ah]
            : [cx, cy, ch, ax, ay, ah, bx, by, bh];
        const mx = (ux + vx) * 0.5;
        const my = (uy + vy) * 0.5;
        const mh = heightAt(mx, my);
        emit(ux, uy, uh, mx, my, mh, wx, wy, wh, depth + 1);
        emit(mx, my, mh, vx, vy, vh, wx, wy, wh, depth + 1);
        return;
      }
      if (count === 2) {
        const [ux, uy, uh, vx, vy, vh, wx, wy, wh] = !sBC
          ? [ax, ay, ah, bx, by, bh, cx, cy, ch]
          : !sCA
            ? [bx, by, bh, cx, cy, ch, ax, ay, ah]
            : [cx, cy, ch, ax, ay, ah, bx, by, bh];
        const muvx = (ux + vx) * 0.5;
        const muvy = (uy + vy) * 0.5;
        const muvh = heightAt(muvx, muvy);
        const mwux = (wx + ux) * 0.5;
        const mwuy = (wy + uy) * 0.5;
        const mwuh = heightAt(mwux, mwuy);
        emit(ux, uy, uh, muvx, muvy, muvh, mwux, mwuy, mwuh, depth + 1);
        if (Math.hypot(wx - muvx, wy - muvy) <= Math.hypot(vx - mwux, vy - mwuy)) {
          emit(muvx, muvy, muvh, vx, vy, vh, wx, wy, wh, depth + 1);
          emit(muvx, muvy, muvh, wx, wy, wh, mwux, mwuy, mwuh, depth + 1);
        } else {
          emit(muvx, muvy, muvh, vx, vy, vh, mwux, mwuy, mwuh, depth + 1);
          emit(mwux, mwuy, mwuh, vx, vy, vh, wx, wy, wh, depth + 1);
        }
        return;
      }
    }
    const gx = (ax + bx + cx) / 3;
    const gy = (ay + by + cy) / 3;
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

function borderedByGrid(ring: readonly Vec2[], grid: PolygonGrid): boolean {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    cx += x;
    cy += y;
  }
  cx /= ring.length;
  cy /= ring.length;
  if (grid.contains(cx, cy)) return true;
  let hits = 0;
  for (const [x, y] of ring) {
    const dx = x - cx;
    const dy = y - cy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    if (grid.contains(x + (dx / len) * 0.8, y + (dy / len) * 0.8)) hits++;
  }
  return ring.length > 0 && hits * 2 >= ring.length;
}

function isPavedBasin(
  ring: readonly Vec2[],
  plazas: PolygonGrid,
  parks: PolygonGrid,
  bounds: CityData["bounds"] | undefined,
): boolean {
  if (ring.length < 3 || Math.abs(signedArea(ring)) >= 1500) return false;
  if (bounds) {
    const eps = 0.5;
    for (const [x, y] of ring) {
      if (
        x <= bounds.minX + eps ||
        x >= bounds.maxX - eps ||
        y <= bounds.minY + eps ||
        y >= bounds.maxY - eps
      ) {
        return false;
      }
    }
  }
  return borderedByGrid(ring, plazas) || !borderedByGrid(ring, parks);
}

function addLakeBanks(
  builder: RibbonBuilder,
  areas: readonly Area[],
  river: Area | undefined,
  plazas: PolygonGrid,
  parks: PolygonGrid,
  surface: CitySurface,
  bounds: CityData["bounds"] | undefined,
  plazaOnly: boolean,
): void {
  const bankColor = new Color(plazaOnly ? PLAZA_CURB_COLOR : LAKE_BANK_COLOR);
  const surf: Surface = plazaOnly ? "slab" : "grass";
  const eps = 0.5;
  const onSameClipEdge = (a: Vec2, b: Vec2): boolean =>
    Boolean(
      bounds &&
      ((a[0] <= bounds.minX + eps && b[0] <= bounds.minX + eps) ||
        (a[0] >= bounds.maxX - eps && b[0] >= bounds.maxX - eps) ||
        (a[1] <= bounds.minY + eps && b[1] <= bounds.minY + eps) ||
        (a[1] >= bounds.maxY - eps && b[1] >= bounds.maxY - eps)),
    );
  const edgeNormal = (a: Vec2, b: Vec2): Vec2 => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    return len > 1e-6 ? [-dy / len, dx / len] : [0, 0];
  };
  const emitRun = (pts: readonly Vec2[], closed: boolean, waterY: number): void => {
    const n = pts.length;
    if (n < 2) return;
    if (!plazaOnly) {
      const outer: Vec2[] = [];
      const rim: Vec2[] = [];
      const inner: Vec2[] = [];
      const outerY: number[] = [];
      const rimY: number[] = [];
      const innerY: number[] = [];
      for (let i = 0; i < n; i++) {
        const p = pts[i]!;
        const prev = i > 0 ? pts[i - 1]! : closed ? pts[n - 1]! : undefined;
        const next = i + 1 < n ? pts[i + 1]! : closed ? pts[0]! : undefined;
        const n1 = prev ? edgeNormal(prev, p) : [0, 0];
        const n2 = next ? edgeNormal(p, next) : [0, 0];
        const sx = n1[0]! + n2[0]!;
        const sy = n1[1]! + n2[1]!;
        const sl = Math.hypot(sx, sy);
        const [nx, ny] =
          sl > 1e-6
            ? [sx / sl, sy / sl]
            : Math.hypot(n2[0]!, n2[1]!) > 1e-6
              ? [n2[0]!, n2[1]!]
              : [n1[0]!, n1[1]!];
        const dot =
          Math.hypot(n2[0]!, n2[1]!) > 1e-6
            ? nx * n2[0]! + ny * n2[1]!
            : Math.hypot(n1[0]!, n1[1]!) > 1e-6
              ? nx * n1[0]! + ny * n1[1]!
              : 1;
        const scale = Math.min(1.4, 1 / Math.max(0.5, dot));
        const ox = p[0] - nx * LAKE_BANK_OUT * scale;
        const oy = p[1] - ny * LAKE_BANK_OUT * scale;
        const ix = p[0] + nx * LAKE_BANK_IN * scale;
        const iy = p[1] + ny * LAKE_BANK_IN * scale;
        outer.push([ox, oy]);
        rim.push(p);
        inner.push([ix, iy]);
        outerY.push(Math.max(surface.surfaceHeight(ox, oy) + AREA_LIFT - 0.01, waterY + 0.04));
        rimY.push(Math.max(surface.surfaceHeight(p[0], p[1]) + AREA_LIFT - 0.02, waterY + 0.04));
        innerY.push(waterY - LAKE_BANK_DROP);
      }
      if (closed) {
        outer.push(outer[0]!);
        rim.push(rim[0]!);
        inner.push(inner[0]!);
        outerY.push(outerY[0]!);
        rimY.push(rimY[0]!);
        innerY.push(innerY[0]!);
      }
      builder.bankQuadStrip(outer, rim, outerY, rimY, bankColor, surf);
      builder.bankQuadStrip(rim, inner, rimY, innerY, bankColor, surf);
      return;
    }

    const toe: Vec2[] = [];
    const lipOut: Vec2[] = [];
    const lipIn: Vec2[] = [];
    const wallIn: Vec2[] = [];
    const toeY: number[] = [];
    const lipOutY: number[] = [];
    const lipInY: number[] = [];
    const wallInY: number[] = [];
    let maxGround = -Infinity;
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      const prev = i > 0 ? pts[i - 1]! : closed ? pts[n - 1]! : undefined;
      const next = i + 1 < n ? pts[i + 1]! : closed ? pts[0]! : undefined;
      const n1 = prev ? edgeNormal(prev, p) : [0, 0];
      const n2 = next ? edgeNormal(p, next) : [0, 0];
      const sx = n1[0]! + n2[0]!;
      const sy = n1[1]! + n2[1]!;
      const sl = Math.hypot(sx, sy);
      const [nx, ny] =
        sl > 1e-6
          ? [sx / sl, sy / sl]
          : Math.hypot(n2[0]!, n2[1]!) > 1e-6
            ? [n2[0]!, n2[1]!]
            : [n1[0]!, n1[1]!];
      const dot =
        Math.hypot(n2[0]!, n2[1]!) > 1e-6
          ? nx * n2[0]! + ny * n2[1]!
          : Math.hypot(n1[0]!, n1[1]!) > 1e-6
            ? nx * n1[0]! + ny * n1[1]!
            : 1;
      const scale = Math.min(1.35, 1 / Math.max(0.55, dot));
      const tx = p[0] - nx * 0.56 * scale;
      const ty = p[1] - ny * 0.56 * scale;
      toe.push([tx, ty]);
      lipOut.push([p[0] - nx * 0.5 * scale, p[1] - ny * 0.5 * scale]);
      lipIn.push([p[0] + nx * 0.12 * scale, p[1] + ny * 0.12 * scale]);
      wallIn.push([p[0] + nx * 0.16 * scale, p[1] + ny * 0.16 * scale]);
      const groundH = surface.surfaceHeight(tx, ty);
      maxGround = Math.max(maxGround, groundH, surface.surfaceHeight(p[0], p[1]));
      toeY.push(groundH + AREA_LIFT - 0.12);
    }
    const curbTopY = Math.max(waterY + PLAZA_CURB_HEIGHT, maxGround + AREA_LIFT + 0.28);
    for (let i = 0; i < n; i++) {
      lipOutY.push(curbTopY);
      lipInY.push(curbTopY);
      wallInY.push(waterY - PLAZA_CURB_WALL_DROP);
    }
    if (closed) {
      toe.push(toe[0]!);
      lipOut.push(lipOut[0]!);
      lipIn.push(lipIn[0]!);
      wallIn.push(wallIn[0]!);
      toeY.push(toeY[0]!);
      lipOutY.push(lipOutY[0]!);
      lipInY.push(lipInY[0]!);
      wallInY.push(wallInY[0]!);
    }
    const wallColor = new Color(PLAZA_CURB_WALL_COLOR);
    builder.bankQuadStrip(toe, lipOut, toeY, lipOutY, wallColor, surf);
    builder.bankQuadStrip(lipOut, lipIn, lipOutY, lipInY, bankColor, surf);
    builder.bankQuadStrip(lipIn, wallIn, lipInY, wallInY, wallColor, surf);
  };

  let started = false;
  for (const area of areas) {
    if (area.kind !== "water" || area === river) continue;
    let ring = cleanRing(area.polygon);
    if (ring.length < 3 || ringArea(ring) < 1) continue;
    if (isPavedBasin(ring, plazas, parks, bounds) !== plazaOnly) continue;
    if (signedArea(ring) < 0) ring = ring.reverse();
    if (!started) {
      builder.tier();
      started = true;
    }
    const waterY = surface.waterLevel(ring) + WATER_LIFT;
    const draped = drapeLine([...ring, ring[0]!], LAKE_BANK_STEP);
    const loop =
      draped.length > 2 &&
      Math.hypot(draped[0]![0] - draped.at(-1)![0], draped[0]![1] - draped.at(-1)![1]) < 1e-4
        ? draped.slice(0, -1)
        : draped;
    if (loop.length < 3) continue;
    const anyClipped = loop.some((p, i) => onSameClipEdge(p, loop[(i + 1) % loop.length]!));
    if (!anyClipped) {
      emitRun(loop, true, waterY);
      continue;
    }
    let run: Vec2[] = [];
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i]!;
      const b = loop[(i + 1) % loop.length]!;
      if (onSameClipEdge(a, b)) {
        if (run.length >= 2) emitRun(run, false, waterY);
        run = [];
      } else {
        if (run.length === 0) run.push(a);
        run.push(b);
      }
    }
    if (run.length >= 2) emitRun(run, false, waterY);
  }
}

const CUTOUT_AREA_MARGIN = 0.6;

function cutoutWorldPolygon(cutout: LandmarkCutout, margin = CUTOUT_AREA_MARGIN): Polygon {
  const [ox, oy] = cutout.origin;
  const { fx, fy } = cutout;
  const lx = -fy;
  const ly = fx;
  const u0 = cutout.min[0] - margin;
  const u1 = cutout.max[0] + margin;
  const v0 = cutout.min[1] - margin;
  const v1 = cutout.max[1] + margin;
  const at = (u: number, v: number): Vec2 => [ox + u * fx + v * lx, oy + u * fy + v * ly];
  const ring: Vec2[] = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  return [[...ring, ring[0]!]];
}

function clipParkPolygon(
  ring: Vec2[],
  cutouts: readonly LandmarkCutout[] | undefined,
  margin = CUTOUT_AREA_MARGIN,
): { outer: Vec2[]; holes: Vec2[][] }[] {
  if (!cutouts || cutouts.length === 0) return [{ outer: ring, holes: [] }];
  const cutoutPolys = cutouts.map((cutout) => cutoutWorldPolygon(cutout, margin));
  const closed: Polygon = [[...ring, ring[0]!]];
  return polygonClipping.difference(closed, ...cutoutPolys).flatMap((poly) => {
    const [outerRaw, ...holesRaw] = poly;
    if (!outerRaw || outerRaw.length < 4) return [];
    let outer = cleanRing(outerRaw.slice(0, -1) as Vec2[]);
    if (outer.length < 3 || ringArea(outer) < 1) return [];
    if (signedArea(outer) < 0) outer = outer.reverse();
    const holes = holesRaw.flatMap((raw) => {
      let hole = cleanRing(raw.slice(0, -1) as Vec2[]);
      if (hole.length < 3 || ringArea(hole) < 1) return [];
      if (signedArea(hole) > 0) hole = hole.reverse();
      return [hole];
    });
    return [{ outer, holes }];
  });
}

function insideCutouts(
  x: number,
  y: number,
  cutouts: readonly LandmarkCutout[] | undefined,
  margin = CUTOUT_AREA_MARGIN,
): boolean {
  if (!cutouts || cutouts.length === 0) return false;
  for (const { origin, fx, fy, min, max } of cutouts) {
    const dx = x - origin[0];
    const dy = y - origin[1];
    const u = dx * fx + dy * fy;
    const v = dx * -fy + dy * fx;
    if (
      u >= min[0] - margin &&
      u <= max[0] + margin &&
      v >= min[1] - margin &&
      v <= max[1] + margin
    ) {
      return true;
    }
  }
  return false;
}

function buildAreas(
  areas: readonly Area[],
  surface: CitySurface,
  roadIndex: DrivableSegmentIndex,
  plazas: PolygonGrid,
  parks: PolygonGrid,
  river?: Area,
  bounds?: CityData["bounds"],
  cutouts?: readonly LandmarkCutout[],
): BufferGeometry | undefined {
  const builder = new RibbonBuilder(true);
  addLakeBanks(builder, areas, river, plazas, parks, surface, bounds, false);
  const waters = waterBoxes(areas);
  const parkRings: { ring: Vec2[]; waters: WaterBox[] }[] = [];
  for (const kind of ["park", "plaza"] as const) {
    const color = new Color(AREA_COLORS[kind]);
    const surf: Surface = kind === "plaza" ? "slab" : "grass";
    const lift = kind === "plaza" ? AREA_LIFT + 0.005 : AREA_LIFT;
    builder.tier();
    for (const area of areas) {
      if (area.kind !== kind) continue;
      let ring = cleanRing(area.polygon);
      if (ring.length < 3 || ringArea(ring) < 1) continue;
      if (signedArea(ring) < 0) ring = ring.reverse();
      const pieces =
        kind === "park" ? clipParkPolygon(ring, cutouts) : [{ outer: ring, holes: [] as Vec2[][] }];
      for (const piece of pieces) {
        const xs = piece.outer.map((p) => p[0]);
        const ys = piece.outer.map((p) => p[1]);
        const [minX, maxX, minY, maxY] = [
          Math.min(...xs),
          Math.max(...xs),
          Math.min(...ys),
          Math.max(...ys),
        ];
        const nearWaters = waters.filter(
          (w) => w.minX <= maxX && w.maxX >= minX && w.minY <= maxY && w.maxY >= minY,
        );
        if (kind === "park") {
          parkRings.push({ ring: piece.outer, waters: nearWaters });
          for (const hole of piece.holes) parkRings.push({ ring: hole, waters: nearWaters });
        }
        const allVerts = [...piece.outer, ...piece.holes.flat()];
        const faces = ShapeUtils.triangulateShape(
          piece.outer.map(([x, y]) => new Vector2(x, y)),
          piece.holes.map((hole) => hole.map(([x, y]) => new Vector2(x, y))),
        );
        for (const [i0, i1, i2] of faces) {
          addAdaptiveTriangle(
            builder,
            [allVerts[i0!]!, allVerts[i1!]!, allVerts[i2!]!],
            nearWaters,
            lift,
            surface.surfaceHeight,
            color,
            surf,
          );
        }
      }
    }
  }
  if (parkRings.length > 0) {
    builder.tier();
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
          insideCutouts(midX, midY, cutouts, CUTOUT_AREA_MARGIN + 0.15) ||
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
  addLakeBanks(builder, areas, river, plazas, parks, surface, bounds, true);
  return builder.build();
}

function extendPolyEnds(pts: readonly Vec2[], extStart: number, extEnd: number): Vec2[] {
  if (pts.length < 2 || (extStart <= 0 && extEnd <= 0)) return [...pts];
  const out = pts.map((p): Vec2 => [p[0], p[1]]);
  if (extStart > 0) {
    const [ax, ay] = out[0]!;
    const [bx, by] = out[1]!;
    const len = Math.hypot(bx - ax, by - ay);
    if (len > 1e-4) out[0] = [ax - ((bx - ax) / len) * extStart, ay - ((by - ay) / len) * extStart];
  }
  if (extEnd > 0) {
    const n = out.length;
    const [ax, ay] = out[n - 2]!;
    const [bx, by] = out[n - 1]!;
    const len = Math.hypot(bx - ax, by - ay);
    if (len > 1e-4) out[n - 1] = [bx + ((bx - ax) / len) * extEnd, by + ((by - ay) / len) * extEnd];
  }
  return out;
}

function stitchKerbRuns(rawRuns: readonly Vec2[][]): { points: Vec2[]; closed: boolean }[] {
  const STITCH_TOL = 0.05;
  const BUCKET_SIZE = 0.1;
  const bucketKey = (bx: number, by: number): number => (by + 32768) * 65536 + (bx + 32768);
  const cellOf = (p: Vec2): [number, number] => [
    Math.round(p[0] / BUCKET_SIZE),
    Math.round(p[1] / BUCKET_SIZE),
  ];

  const runs = rawRuns.filter((r) => r.length >= 2).map((r) => [...r]);
  const used = new Uint8Array(runs.length);
  const byStart = new Map<number, number[]>();
  const byEnd = new Map<number, number[]>();

  const indexPush = (map: Map<number, number[]>, p: Vec2, idx: number): void => {
    const [bx, by] = cellOf(p);
    const key = bucketKey(bx, by);
    const list = map.get(key);
    if (list) list.push(idx);
    else map.set(key, [idx]);
  };

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]!;
    indexPush(byStart, run[0]!, i);
    indexPush(byEnd, run.at(-1)!, i);
  }

  const findUnusedMatch = (
    target: Vec2,
    map: Map<number, number[]>,
    endpoint: (r: Vec2[]) => Vec2,
  ): number => {
    const [cx, cy] = cellOf(target);
    let best = -1;
    let bestDist = STITCH_TOL;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = map.get(bucketKey(cx + dx, cy + dy));
        if (!list) continue;
        for (const idx of list) {
          if (used[idx]) continue;
          const p = endpoint(runs[idx]!);
          const d = Math.hypot(p[0] - target[0], p[1] - target[1]);
          if (d <= bestDist) {
            bestDist = d;
            best = idx;
          }
        }
      }
    }
    return best;
  };

  const chains: { points: Vec2[]; closed: boolean }[] = [];
  for (let i = 0; i < runs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let chain: Vec2[] = [...runs[i]!];

    // Extend forward from tail.
    for (;;) {
      const tail = chain.at(-1)!;
      if (
        chain.length >= 4 &&
        Math.hypot(chain[0]![0] - tail[0], chain[0]![1] - tail[1]) <= STITCH_TOL
      ) {
        break;
      }
      const nextIdx = findUnusedMatch(tail, byStart, (r) => r[0]!);
      if (nextIdx < 0) break;
      used[nextIdx] = 1;
      const next = runs[nextIdx]!;
      for (let k = 1; k < next.length; k++) chain.push(next[k]!);
    }

    // Extend backward from head.
    for (;;) {
      const head = chain[0]!;
      const tail = chain.at(-1)!;
      if (chain.length >= 4 && Math.hypot(head[0] - tail[0], head[1] - tail[1]) <= STITCH_TOL) {
        break;
      }
      const prevIdx = findUnusedMatch(head, byEnd, (r) => r.at(-1)!);
      if (prevIdx < 0) break;
      used[prevIdx] = 1;
      const prev = runs[prevIdx]!;
      chain = [...prev.slice(0, -1), ...chain];
    }

    const head = chain[0]!;
    const tail = chain.at(-1)!;
    const closed =
      chain.length >= 4 && Math.hypot(head[0] - tail[0], head[1] - tail[1]) <= STITCH_TOL;
    if (closed) chain.pop();

    const cleaned = dedupeClose(chain, 1e-3);
    if (closed) {
      if (cleaned.length >= 3) chains.push({ points: cleaned, closed: true });
      continue;
    }
    let len = 0;
    for (let k = 1; k < cleaned.length; k++) {
      len += Math.hypot(cleaned[k]![0] - cleaned[k - 1]![0], cleaned[k]![1] - cleaned[k - 1]![1]);
    }
    if (cleaned.length >= 2 && len >= 0.25) chains.push({ points: cleaned, closed: false });
  }
  return chains;
}

function simplifyKerbChain(
  points: readonly Vec2[],
  closed: boolean,
  heightAt: HeightAt,
  isClear?: (x: number, y: number, nx: number, ny: number) => boolean,
  maxStep = 12,
  xyTol = 0.01,
  hTol = 0.008,
): Vec2[] {
  const n = points.length;
  if (n < (closed ? 4 : 3)) return [...points];
  const ring = closed ? [...points, points[0]!] : [...points];
  const heights = ring.map(([x, y]) => heightAt(x, y));
  const clear = ring.map((p, i) => {
    if (!isClear) return true;
    const prev = closed ? ring[(i - 1 + n) % n]! : ring[i - 1];
    const next = closed ? ring[(i + 1) % n]! : ring[i + 1];
    const a = prev ? direction(prev, p) : undefined;
    const b = next ? direction(p, next) : undefined;
    const d0 = a ?? b!;
    const d1 = b ?? a!;
    let tx = d0[0] + d1[0];
    let ty = d0[1] + d1[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    return isClear(p[0], p[1], -ty, tx);
  });
  const out: Vec2[] = [ring[0]!];
  let anchor = 0;

  while (anchor < ring.length - 1) {
    let best = anchor + 1;
    const [ax, ay] = ring[anchor]!;
    const ha = heights[anchor]!;
    for (let end = anchor + 2; end < ring.length; end++) {
      if (closed && end === ring.length - 1 && out.length < 3) break;
      const [bx, by] = ring[end]!;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      const len = Math.sqrt(lenSq);
      if (len > maxStep) break;
      if (len < 1e-6) {
        best = end;
        continue;
      }
      const hb = heights[end]!;
      let ok = true;
      for (let k = anchor + 1; k < end; k++) {
        if (!clear[k]) {
          ok = false;
          break;
        }
        const [px, py] = ring[k]!;
        const ux = px - ax;
        const uy = py - ay;
        const t = Math.max(0, Math.min(1, (ux * dx + uy * dy) / lenSq));
        if (Math.hypot(px - (ax + dx * t), py - (ay + dy * t)) > xyTol) {
          ok = false;
          break;
        }
        if (Math.abs(heights[k]! - (ha + (hb - ha) * t)) > hTol) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
      best = end;
    }
    if (best < ring.length - 1 || !closed) {
      out.push(ring[best]!);
    }
    anchor = best;
  }
  return out;
}

function buildAsphaltContains(
  geometry: BufferGeometry | undefined,
): (x: number, y: number) => boolean {
  if (!geometry) return () => false;
  const pos = geometry.getAttribute("position");
  const surf = geometry.getAttribute("surface");
  const idx = geometry.index;
  const triCount = (idx ? idx.count : pos.count) / 3;
  const coords = new Float64Array(triCount * 6);
  const grid = new SpatialGrid<number>(8);
  let kept = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    if (surf.getX(i0) < 0.5 || surf.getX(i1) < 0.5 || surf.getX(i2) < 0.5) continue;
    const ax = pos.getX(i0);
    const ay = -pos.getZ(i0);
    const bx = pos.getX(i1);
    const by = -pos.getZ(i1);
    const cx = pos.getX(i2);
    const cy = -pos.getZ(i2);
    const base = kept * 6;
    coords[base] = ax;
    coords[base + 1] = ay;
    coords[base + 2] = bx;
    coords[base + 3] = by;
    coords[base + 4] = cx;
    coords[base + 5] = cy;
    grid.insertBox(
      Math.min(ax, bx, cx),
      Math.min(ay, by, cy),
      Math.max(ax, bx, cx),
      Math.max(ay, by, cy),
      kept,
    );
    kept++;
  }
  return (x: number, y: number): boolean => {
    let hit = false;
    grid.forEachNear(x, y, 0, (t) => {
      if (hit) return;
      const b = t * 6;
      const ax = coords[b]!;
      const ay = coords[b + 1]!;
      const bx = coords[b + 2]!;
      const by = coords[b + 3]!;
      const cx = coords[b + 4]!;
      const cy = coords[b + 5]!;
      const d1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      const d2 = (cx - bx) * (y - by) - (cy - by) * (x - bx);
      const d3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
      if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) hit = true;
    });
    return hit;
  };
}

function buildRoads(
  layout: RoadLayout,
  roads: readonly Road[],
  surface: CitySurface,
  span: number,
  roadIndex: DrivableSegmentIndex,
  paved: (x: number, y: number) => boolean,
  buildingPolys: PolygonGrid,
  bounds?: CityData["bounds"],
  decks?: PolygonGrid,
): { geometry: BufferGeometry | undefined; kerbs: BufferGeometry | undefined; holes: Vec2[][] } {
  const builder = new RibbonBuilder(true);
  for (const kind of ROAD_DRAW_ORDER) {
    builder.tier();
    const color = new Color(ROAD_COLORS[kind]);
    if (kind === "pedestrian") {
      for (const road of roads) {
        if (road.bridge || road.kind !== "pedestrian") continue;
        const line = drapeLine(road.points);
        if (line.length < 2) continue;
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
            paved(mx, my) ||
            buildingPolys.contains(mx, my) ||
            roadIndex.insideOther(mx, my, road, 0.5);
          if (skip) flushPed();
          else {
            if (run.length === 0) run.push(a);
            run.push(b);
          }
        }
        flushPed();
      }
      continue;
    }

    const gutter = color.clone().multiplyScalar(GUTTER_AO);
    for (const edge of layout.edges) {
      if (edge.road.kind !== kind) continue;
      const extStart = layout.nodes[edge.u]?.polygon || edge.startCap?.polygon ? 0.22 : 0;
      const extEnd = layout.nodes[edge.v]?.polygon || edge.endCap?.polygon ? 0.22 : 0;
      builder.edgeRibbon(
        extendPolyEnds(edge.leftEdge, extStart, extEnd),
        extendPolyEnds(edge.rightEdge, extStart, extEnd),
        edge.road.width,
        span,
        ROAD_LIFT[kind],
        surface.surfaceHeight,
        color,
        gutter,
      );
      for (const cap of [edge.startCap, edge.endCap]) {
        if (!cap?.polygon || cap.polygon.length < 3) continue;
        const ring = signedArea(cap.polygon) < 0 ? [...cap.polygon].reverse() : cap.polygon;
        const faces = ShapeUtils.triangulateShape(
          ring.map(([x, y]) => new Vector2(x, y)),
          [],
        );
        for (const [i0, i1, i2] of faces) {
          addAdaptiveTriangle(
            builder,
            [ring[i0!]!, ring[i1!]!, ring[i2!]!],
            [],
            ROAD_LIFT[kind],
            surface.surfaceHeight,
            color,
            "asphalt",
          );
        }
      }
    }

    builder.tier();
    for (const node of layout.nodes) {
      if (node.kind !== kind || !node.polygon || node.polygon.length < 3) continue;
      const ring = signedArea(node.polygon) < 0 ? [...node.polygon].reverse() : node.polygon;
      const faces = ShapeUtils.triangulateShape(
        ring.map(([x, y]) => new Vector2(x, y)),
        [],
      );
      for (const [i0, i1, i2] of faces) {
        addAdaptiveTriangle(
          builder,
          [ring[i0!]!, ring[i1!]!, ring[i2!]!],
          [],
          ROAD_LIFT[kind],
          surface.surfaceHeight,
          color,
          "asphalt",
        );
      }
    }
  }

  const asphaltGeo = builder.build();
  const asphaltContains = buildAsphaltContains(asphaltGeo);
  const kerbBuilder = new RibbonBuilder(true);
  const onBound = (x: number, y: number): boolean =>
    Boolean(
      bounds &&
      (x <= bounds.minX + 0.25 ||
        x >= bounds.maxX - 0.25 ||
        y <= bounds.minY + 0.25 ||
        y >= bounds.maxY - 0.25),
    );

  const pieces: Vec2[][] = [];
  for (const edge of layout.edges) {
    pieces.push(edge.leftEdge);
    pieces.push([...edge.rightEdge].reverse());
    if (edge.startCap?.kerbArc) pieces.push([...edge.startCap.kerbArc].reverse());
    if (edge.endCap?.kerbArc) pieces.push([...edge.endCap.kerbArc].reverse());
  }
  for (const node of layout.nodes) {
    for (const arc of node.kerbArcs) pieces.push([...arc].reverse());
  }

  const subShouldSkip = (a: Vec2, b: Vec2): boolean => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return true;
    const mx = (a[0] + b[0]) * 0.5;
    const my = (a[1] + b[1]) * 0.5;
    const nx = -dy / len;
    const ny = dx / len;
    return (
      onBound(mx, my) ||
      Boolean(decks?.contains(mx, my) || decks?.contains(mx + nx * 0.4, my + ny * 0.4)) ||
      asphaltContains(mx + nx * 0.06, my + ny * 0.06)
    );
  };

  const kerbRuns: Vec2[][] = [];
  for (const pts of pieces) {
    const line = drapeLine(dedupeClose(pts, 1e-3), 2.0);
    if (line.length < 2) continue;
    let run: Vec2[] = [];
    const flush = (): void => {
      if (run.length >= 2) kerbRuns.push(run);
      run = [];
    };
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const nx = -dy / len;
      const ny = dx / len;
      let anySkip = false;
      let anyKeep = false;
      for (const t of [0.25, 0.5, 0.75]) {
        const px = a[0] + dx * t;
        const py = a[1] + dy * t;
        const hit =
          onBound(px, py) ||
          Boolean(decks?.contains(px, py) || decks?.contains(px + nx * 0.4, py + ny * 0.4)) ||
          asphaltContains(px + nx * 0.06, py + ny * 0.06);
        if (hit) anySkip = true;
        else anyKeep = true;
      }
      if (!anySkip) {
        if (run.length === 0) run.push(a);
        run.push(b);
      } else if (!anyKeep) {
        flush();
      } else {
        // Segment straddles a merge/bridge boundary: split finely so the curb meets it cleanly.
        const fine = drapeLine([a, b], 0.5);
        for (let k = 1; k < fine.length; k++) {
          const fa = fine[k - 1]!;
          const fb = fine[k]!;
          if (subShouldSkip(fa, fb)) {
            flush();
          } else {
            if (run.length === 0) run.push(fa);
            run.push(fb);
          }
        }
      }
    }
    flush();
  }

  const isClear = (x: number, y: number, nx: number, ny: number): boolean =>
    !asphaltContains(x + nx * KERB_WIDTH, y + ny * KERB_WIDTH) &&
    !asphaltContains(x + nx * KERB_WIDTH * 0.5, y + ny * KERB_WIDTH * 0.5);

  const clampKerbReach = (x: number, y: number, dx: number, dy: number, maxW: number): number => {
    if (
      !asphaltContains(x + dx * maxW, y + dy * maxW) &&
      !asphaltContains(x + dx * maxW * 0.5, y + dy * maxW * 0.5)
    ) {
      return maxW;
    }
    let lo = 0.03;
    let hi = maxW;
    for (let it = 0; it < 6; it++) {
      const mid = (lo + hi) * 0.5;
      const blocked =
        asphaltContains(x + dx * mid, y + dy * mid) ||
        asphaltContains(x + dx * mid * 0.5, y + dy * mid * 0.5);
      if (blocked) hi = mid;
      else lo = mid;
    }
    return Math.max(0.03, lo - 0.02);
  };

  for (const chain of stitchKerbRuns(kerbRuns)) {
    const simplified = simplifyKerbChain(
      chain.points,
      chain.closed,
      surface.surfaceHeight,
      isClear,
    );
    kerbBuilder.addSharpKerb(
      simplified,
      chain.closed,
      KERB_WIDTH,
      ROAD_SINK,
      surface.surfaceHeight,
      clampKerbReach,
    );
  }

  return { geometry: asphaltGeo, kerbs: kerbBuilder.build(), holes: [] };
}

function isCovered(
  road: Pick<Road, "bridge">,
  x: number,
  y: number,
  plazas: PolygonGrid,
  buildingPolys: PolygonGrid,
): boolean {
  return !road.bridge && (plazas.contains(x, y) || buildingPolys.contains(x, y));
}

interface AbutmentPatch {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  dx: number;
  dy: number;
  lenSq: number;
  halfWidth: number;
  bankTop: number;
  tipTarget: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function buildAbutmentLookup(
  spans: readonly BridgeSpan[],
  surfaceHeight: HeightAt,
  deckHeight: HeightAt,
): (x: number, y: number) => number | undefined {
  const patches: AbutmentPatch[] = [];
  for (const span of spans) {
    if (!span.roads.some((r) => r.kind !== "pedestrian")) continue;
    for (const [bank, tip] of span.abutments) {
      const [ax, ay] = midpoint(bank.left, bank.right);
      const [bx, by] = midpoint(tip.left, tip.right);
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) continue;
      const bankHalf = Math.hypot(bank.right[0] - bank.left[0], bank.right[1] - bank.left[1]) * 0.5;
      const tipHalf = Math.hypot(tip.right[0] - tip.left[0], tip.right[1] - tip.left[1]) * 0.5;
      const halfWidth = Math.max(bankHalf, tipHalf) + 0.5;
      const xs = [bank.left[0], bank.right[0], tip.left[0], tip.right[0]];
      const ys = [bank.left[1], bank.right[1], tip.left[1], tip.right[1]];
      patches.push({
        ax,
        ay,
        bx,
        by,
        dx,
        dy,
        lenSq,
        halfWidth,
        bankTop: deckHeight(ax, ay) + DECK_LIFT,
        tipTarget: surfaceHeight(bx, by) - ROAD_SINK,
        minX: Math.min(...xs) - 1,
        maxX: Math.max(...xs) + 1,
        minY: Math.min(...ys) - 1,
        maxY: Math.max(...ys) + 1,
      });
    }
  }
  if (patches.length === 0) return () => undefined;
  return (x: number, y: number): number | undefined => {
    let best: number | undefined;
    for (const a of patches) {
      if (x < a.minX || x > a.maxX || y < a.minY || y > a.maxY) continue;
      const proj = ((x - a.ax) * a.dx + (y - a.ay) * a.dy) / a.lenSq;
      if (proj < -0.04 || proj > 1.02) continue;
      const t = Math.max(0, Math.min(1, proj));
      const px = a.ax + a.dx * t;
      const py = a.ay + a.dy * t;
      if (Math.hypot(x - px, y - py) > a.halfWidth) continue;
      const groundTarget = surfaceHeight(x, y) - ROAD_SINK;
      const h = Math.max(a.bankTop * (1 - t) + a.tipTarget * t, groundTarget + (1 - t) * 0.005);
      if (best === undefined || h > best) best = h;
    }
    return best;
  };
}

function buildMarkings(
  { strips, decals }: MarkingLayout,
  surface: CitySurface,
  plazas: PolygonGrid,
  buildingPolys: PolygonGrid,
  spans: readonly BridgeSpan[] = [],
): BufferGeometry | undefined {
  const { u0, v0, u1, v1 } = uvRect("solid");
  const builder = new RibbonBuilder(false, [(u0 + u1) / 2, (v0 + v1) / 2]);
  const abutmentTopAt = buildAbutmentLookup(spans, surface.surfaceHeight, surface.deckHeight);
  for (const strip of strips) {
    if (strip.points.length < 2) continue;
    const mid = strip.points[Math.floor(strip.points.length / 2)]!;
    const mx =
      strip.points.length === 2 ? (strip.points[0]![0] + strip.points[1]![0]) * 0.5 : mid[0];
    const my =
      strip.points.length === 2 ? (strip.points[0]![1] + strip.points[1]![1]) * 0.5 : mid[1];
    if (isCovered(strip.road, mx, my, plazas, buildingPolys)) continue;
    const baseLift = strip.road.bridge ? DECK_LIFT : ROAD_LIFT[strip.road.kind];
    const half = strip.width / 2;
    const sampledCheck = !strip.road.bridge ? drapeLine(strip.points, 3.0) : undefined;
    const nearAbutment =
      sampledCheck !== undefined &&
      sampledCheck.some(([x, y]) => abutmentTopAt(x, y) !== undefined);
    if (nearAbutment) {
      const heightAt = (x: number, y: number): number => {
        const s = surface.surfaceHeight(x, y) + baseLift;
        const a = abutmentTopAt(x, y);
        return a !== undefined && a > s ? a : s;
      };
      builder.add(
        drapeLine(strip.points, 1.5),
        [
          [half, MARKING_LIFT],
          [-half, MARKING_LIFT],
        ],
        heightAt,
        new Color(MARKING_COLORS[strip.color]),
        "none",
        true,
      );
    } else {
      const lift = baseLift + MARKING_LIFT;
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
  }
  for (const decal of decals) {
    if (isCovered(decal.road, ...decal.centre, plazas, buildingPolys)) continue;
    const baseLift = decal.road.bridge ? DECK_LIFT : ROAD_LIFT[decal.road.kind];
    const onAbutment =
      !decal.road.bridge &&
      (abutmentTopAt(...decal.centre) !== undefined ||
        decalQuads(decal).some(({ corners }) =>
          corners.some(([x, y]) => abutmentTopAt(x, y) !== undefined),
        ));
    const lift = onAbutment ? MARKING_LIFT : baseLift + MARKING_LIFT;
    const heightAt = onAbutment
      ? (x: number, y: number): number => {
          const s = surface.surfaceHeight(x, y) + baseLift;
          const a = abutmentTopAt(x, y);
          return a !== undefined && a > s ? a : s;
        }
      : decal.road.bridge
        ? surface.deckHeight
        : surface.surfaceHeight;
    const color = new Color(DECAL_TINTS[decal.tint]);
    for (const { corners, uvs } of decalQuads(decal))
      builder.quad(corners, uvs, lift, heightAt, color);
  }
  return builder.build();
}

interface Slice {
  left: Vec2;
  right: Vec2;
  top: number;
  bottom: number;
  ground?: HeightAt;
  kerbs?: [Vec2, Vec2];
  blendToGround?: number;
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

export function buildBridgesGeometry(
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

  const wfScratch = { height: 0, gx: 0, gy: 0 };
  const gradeAt: HeightAt = (x, y) =>
    surface.waterfront?.sample(x, y, wfScratch) ? wfScratch.height : surface.surfaceHeight(x, y);

  const solids: BufferGeometry[] = [];
  for (const span of spans) {
    const westminster = span.roads.some((road) => road.name === "Westminster Bridge");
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

    const bankFirst = span.stations[0]!;
    const bankLast = span.stations.at(-1)!;
    const isStartBank = (bank: Pick<BridgeStation, "left" | "right">): boolean => {
      const bm = midpoint(bank.left, bank.right);
      const fm = midpoint(bankFirst.left, bankFirst.right);
      const lm = midpoint(bankLast.left, bankLast.right);
      const df = (bm[0] - fm[0]) ** 2 + (bm[1] - fm[1]) ** 2;
      const dl = (bm[0] - lm[0]) ** 2 + (bm[1] - lm[1]) ** 2;
      return df <= dl;
    };
    const hasStartAbut = !trimmedStart && span.abutments.some(([bank]) => isStartBank(bank));
    const hasEndAbut = !trimmedEnd && span.abutments.some(([bank]) => !isStartBank(bank));
    const lines = [stations, ...span.abutments];
    const deckOf = (p: Vec2): number => interpolateDeckHeight(p, lines, level);
    const surfaceColor = ROAD_COLORS[span.roads[0]!.kind];
    const stationSlices: Slice[] = stations.map((station) => ({
      left: station.left,
      right: station.right,
      top: level(station) + DECK_LIFT,
      bottom: level(station) - DECK_DEPTH,
      ground: surface.surfaceHeight,
    }));
    const abutSlabs: BufferGeometry[] = [];
    for (const [bank, tip] of span.abutments) {
      const isStart = isStartBank(bank);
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
        ...[bank, effTip].flatMap((s) => [s.left, s.right].map((p) => gradeAt(...p))),
      );
      const [ax, ay] = direction(bank.left, bank.right);
      const bankKerbs: [Vec2, Vec2] = [
        [bank.left[0] + ax * BRIDGE.footway, bank.left[1] + ay * BRIDGE.footway],
        [bank.right[0] - ax * BRIDGE.footway, bank.right[1] - ay * BRIDGE.footway],
      ];
      const bankMid = midpoint(bank.left, bank.right);
      const tipMid = midpoint(effTip.left, effTip.right);
      const shifted = (p: Vec2): Vec2 => [
        p[0] + tipMid[0] - bankMid[0],
        p[1] + tipMid[1] - bankMid[1],
      ];
      const tipKerbs: [Vec2, Vec2] = [
        streetEdge(tipMid, effTip.left, shifted(bankKerbs[0]), streets),
        streetEdge(tipMid, effTip.right, shifted(bankKerbs[1]), streets),
      ];
      const taperOuter = (kerb: Vec2, outer: Vec2): Vec2 => {
        const [ux, uy] = direction(tipMid, outer);
        const dOuter = Math.hypot(outer[0] - tipMid[0], outer[1] - tipMid[1]);
        const dKerb = Math.hypot(kerb[0] - tipMid[0], kerb[1] - tipMid[1]);
        const d = Math.min(dOuter, dKerb + KERB_WIDTH);
        return [tipMid[0] + ux * d, tipMid[1] + uy * d];
      };
      const tipOuterL = taperOuter(tipKerbs[0], effTip.left);
      const tipOuterR = taperOuter(tipKerbs[1], effTip.right);
      const bankDir: Vec2 = isStart
        ? direction(
            midpoint(stations[1]!.left, stations[1]!.right),
            midpoint(stations[0]!.left, stations[0]!.right),
          )
        : direction(
            midpoint(stations.at(-2)!.left, stations.at(-2)!.right),
            midpoint(stations.at(-1)!.left, stations.at(-1)!.right),
          );
      const [tx, ty] = direction(tipOuterL, tipOuterR);
      let px = -ty;
      let py = tx;
      if (px * (tipMid[0] - bankMid[0]) + py * (tipMid[1] - bankMid[1]) < 0) {
        px = -px;
        py = -py;
      }
      const tipDir: Vec2 = [px, py];

      let startLeft = bank.left;
      let startRight = bank.right;
      let startKerbs: [Vec2, Vec2] = bankKerbs;
      if (bankDir[0] * tipDir[0] + bankDir[1] * tipDir[1] < 0.995 && stations.length >= 2) {
        const mx = bankDir[0] + tipDir[0];
        const my = bankDir[1] + tipDir[1];
        const mLen = Math.hypot(mx, my);
        if (mLen > 1e-4) {
          const miterDir: Vec2 = [mx / mLen, my / mLen];
          let mpx = -miterDir[1];
          let mpy = miterDir[0];
          if (mpx * (bank.right[0] - bank.left[0]) + mpy * (bank.right[1] - bank.left[1]) < 0) {
            mpx = -mpx;
            mpy = -mpy;
          }
          const cosHalf = Math.max(0.7, bankDir[0] * miterDir[0] + bankDir[1] * miterDir[1]);
          const sinHalf = Math.sqrt(Math.max(0, 1 - cosHalf * cosHalf));
          const adj = isStart ? stations[1]! : stations.at(-2)!;
          const adjMid = midpoint(adj.left, adj.right);
          const stationStep = Math.hypot(adjMid[0] - bankMid[0], adjMid[1] - bankMid[1]);
          const bankHalfTotal =
            Math.hypot(bank.right[0] - bank.left[0], bank.right[1] - bank.left[1]) * 0.5;
          if (bankHalfTotal * (sinHalf / cosHalf) < stationStep * 0.85) {
            const miterHalfTotal = bankHalfTotal / cosHalf;
            const miterHalfRoad = (bankHalfTotal - BRIDGE.footway) / cosHalf;
            startLeft = [bankMid[0] - mpx * miterHalfTotal, bankMid[1] - mpy * miterHalfTotal];
            startRight = [bankMid[0] + mpx * miterHalfTotal, bankMid[1] + mpy * miterHalfTotal];
            startKerbs = [
              [bankMid[0] - mpx * miterHalfRoad, bankMid[1] - mpy * miterHalfRoad],
              [bankMid[0] + mpx * miterHalfRoad, bankMid[1] + mpy * miterHalfRoad],
            ];
            const idx = isStart ? 0 : stationSlices.length - 1;
            stationSlices[idx] = {
              ...stationSlices[idx]!,
              left: startLeft,
              right: startRight,
              kerbs: startKerbs,
            };
          }
        }
      }

      const sections: Slice[] = [];
      for (let k = 0; k <= ABUT_STEPS; k++) {
        const f = k / ABUT_STEPS;
        sections.push({
          left: lerp2(startLeft, tipOuterL, f),
          right: lerp2(startRight, tipOuterR, f),
          kerbs: [lerp2(startKerbs[0], tipKerbs[0], f), lerp2(startKerbs[1], tipKerbs[1], f)],
          top: level(bank) + DECK_LIFT,
          bottom: ground - 1,
          ground: gradeAt,
          blendToGround: f,
        });
      }
      abutSlabs.push(deckSlab(sections, surfaceColor, false, false, false, !drivable));
    }
    solids.push(
      deckSlab(stationSlices, surfaceColor, true, !hasStartAbut, !hasEndAbut, !drivable),
      ...abutSlabs,
    );
    const builtPiers: BridgeStation[] = [];
    for (const station of pierStations(stations, westminster, span.cantilever)) {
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
    if (!span.cantilever && (westminster || span.roads.some((road) => road.parapets !== false))) {
      solids.push(...bridgeFraming(stations, level, surface.surfaceHeight, westminster));
    }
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

function streetEdge(centre: Vec2, rim: Vec2, fallback: Vec2, streets: readonly Road[]): Vec2 {
  const span = Math.hypot(rim[0] - centre[0], rim[1] - centre[1]);
  const steps = Math.ceil(span / STREET_EDGE_PROBE);
  for (let k = steps; k >= 0; k--) {
    const t = k / steps;
    const p: Vec2 = [centre[0] + (rim[0] - centre[0]) * t, centre[1] + (rim[1] - centre[1]) * t];
    const onStreet = streets.some((road) =>
      road.points
        .slice(1)
        .some((b, i) => distanceToSegment(p[0], p[1], road.points[i]!, b) <= road.width / 2),
    );
    if (onStreet) return p;
  }
  return fallback;
}

function deckSlab(
  sections: readonly Slice[],
  surfaceColor: string,
  withCornice: boolean,
  capStart = true,
  capEnd = true,
  isPedestrian = false,
): BufferGeometry {
  const builder = new BridgeMeshBuilder();
  const roadColor = new Color(surfaceColor);
  const gutterColor = isPedestrian ? roadColor : roadColor.clone().multiplyScalar(GUTTER_AO);
  const footColor = new Color(FOOTWAY);
  const kerbColor = new Color(BRIDGE_KERB);
  const fasciaColor = new Color(FASCIA);
  const corniceColor = new Color(CORNICE_COLOR);
  const deckSurface: Surface = isPedestrian ? "plaza" : "asphalt";
  const footSurface: Surface = isPedestrian ? "plaza" : "slab";
  const at = (p: Vec2, h: number): Vector3 => new Vector3(p[0], h, -p[1]);
  const widest = Math.max(
    ...sections.map(({ left, right }) => Math.hypot(right[0] - left[0], right[1] - left[1])),
  );
  const lanes = Math.max(1, Math.ceil((widest - 2 * BRIDGE.footway) / ROAD_SPAN));
  const laneColors = Array.from({ length: lanes + 1 }, (_, k) =>
    isPedestrian || (k !== 0 && k !== lanes) ? roadColor : gutterColor,
  );

  const kerbsOf = (s: Slice): [Vec2, Vec2] => {
    if (s.kerbs) return s.kerbs;
    const [dx, dy] = direction(s.left, s.right);
    return [
      [s.left[0] + dx * BRIDGE.footway, s.left[1] + dy * BRIDGE.footway],
      [s.right[0] - dx * BRIDGE.footway, s.right[1] - dy * BRIDGE.footway],
    ];
  };
  const lanesOf = (il: Vec2, ir: Vec2): Vec2[] =>
    Array.from({ length: lanes + 1 }, (_, k): Vec2 => [
      il[0] + ((ir[0] - il[0]) * k) / lanes,
      il[1] + ((ir[1] - il[1]) * k) / lanes,
    ]);
  const FOOT_CLEAR = 0.008;
  const PED_CLEAR = ROAD_LIFT.pedestrian + 0.008;
  const lastSlice = sections.at(-1)!;
  const tipTargets = (() => {
    if (lastSlice.blendToGround === undefined || !lastSlice.ground) return undefined;
    const g = lastSlice.ground;
    const [tIl, tIr] = kerbsOf(lastSlice);
    const roadEnd = (p: Vec2): number => g(...p) + (isPedestrian ? PED_CLEAR : -ROAD_SINK);
    const footEnd = (p: Vec2): number => g(...p) + (isPedestrian ? PED_CLEAR : FOOT_CLEAR);
    return {
      lanes: lanesOf(tIl, tIr).map(roadEnd),
      left: footEnd(lastSlice.left),
      il: footEnd(tIl),
      ir: footEnd(tIr),
      right: footEnd(lastSlice.right),
    };
  })();

  const geom = sections.map((slice) => {
    const [dx, dy] = direction(slice.left, slice.right);
    const shift = (p: Vec2, d: number): Vec2 => [p[0] + dx * d, p[1] + dy * d];
    const [il, ir] = kerbsOf(slice);
    const ground = slice.ground;
    const b = slice.blendToGround;
    const buried = (p: Vec2): number =>
      ground && b === undefined && !withCornice ? ground(...p) + DECK_LIFT - ABUT_BURY : -Infinity;
    const road =
      ground && b !== undefined && tipTargets
        ? (p: Vec2, j: number): number =>
            Math.max(
              slice.top * (1 - b) + tipTargets.lanes[j]! * b,
              ground(...p) + (isPedestrian ? PED_CLEAR : -ROAD_SINK + (1 - b) * 0.005),
            )
        : (p: Vec2, _j: number): number => Math.max(slice.top, buried(p));
    const foot =
      ground && b !== undefined && tipTargets
        ? (p: Vec2, endTarget: number): number =>
            Math.max(
              (slice.top + KERB_RISE) * (1 - b) + endTarget * b,
              ground(...p) + (isPedestrian ? PED_CLEAR : FOOT_CLEAR),
            )
        : (p: Vec2, _endTarget: number): number => Math.max(slice.top + KERB_RISE, buried(p));
    const lane = lanesOf(il, ir);
    return {
      left: slice.left,
      right: slice.right,
      bottom: slice.bottom,
      ground,
      blend: b,
      il,
      ir,
      cl: shift(slice.left, -CORNICE_OUT),
      cr: shift(slice.right, CORNICE_OUT),
      lane,
      laneTop: lane.map(road),
      footLeft: foot(slice.left, tipTargets?.left ?? 0),
      footIl: foot(il, tipTargets?.il ?? 0),
      footIr: foot(ir, tipTargets?.ir ?? 0),
      footRight: foot(slice.right, tipTargets?.right ?? 0),
    };
  });

  for (let k = 1; k < geom.length; k++) {
    const p = geom[k - 1]!;
    const q = geom[k]!;
    const across = at(p.left, 0).sub(at(p.right, 0));
    const back = across.clone().negate();

    for (let j = 1; j <= lanes; j++) {
      builder.quad(
        [
          at(p.lane[j - 1]!, p.laneTop[j - 1]!),
          at(p.lane[j]!, p.laneTop[j]!),
          at(q.lane[j]!, q.laneTop[j]!),
          at(q.lane[j - 1]!, q.laneTop[j - 1]!),
        ],
        builder.upDir,
        roadColor,
        deckSurface,
        [laneColors[j - 1]!, laneColors[j]!, laneColors[j]!, laneColors[j - 1]!],
      );
    }

    builder.quad(
      [at(p.left, p.bottom), at(p.right, p.bottom), at(q.right, q.bottom), at(q.left, q.bottom)],
      builder.downDir,
      fasciaColor,
      "plaza",
    );

    const footColAt = (b: number | undefined): Color =>
      b === undefined
        ? footColor
        : footColor.clone().lerp(isPedestrian ? roadColor : PAVEMENT_BLEND, b);
    const pFootCol = footColAt(p.blend);
    const qFootCol = footColAt(q.blend);
    builder.quad(
      [at(p.left, p.footLeft), at(p.il, p.footIl), at(q.il, q.footIl), at(q.left, q.footLeft)],
      builder.upDir,
      footColor,
      footSurface,
      [pFootCol, pFootCol, qFootCol, qFootCol],
    );
    builder.quad(
      [at(p.ir, p.footIr), at(p.right, p.footRight), at(q.right, q.footRight), at(q.ir, q.footIr)],
      builder.upDir,
      footColor,
      footSurface,
      [pFootCol, pFootCol, qFootCol, qFootCol],
    );

    const pRoadL = p.laneTop[0]!;
    const qRoadL = q.laneTop[0]!;
    const pRoadR = p.laneTop[lanes]!;
    const qRoadR = q.laneTop[lanes]!;
    if (p.footIl > pRoadL + 1e-4 || q.footIl > qRoadL + 1e-4) {
      builder.quad(
        [at(p.il, pRoadL), at(p.il, p.footIl), at(q.il, q.footIl), at(q.il, qRoadL)],
        back,
        kerbColor,
        "slab",
      );
    }
    if (p.footIr > pRoadR + 1e-4 || q.footIr > qRoadR + 1e-4) {
      builder.quad(
        [at(p.ir, pRoadR), at(p.ir, p.footIr), at(q.ir, q.footIr), at(q.ir, qRoadR)],
        across,
        kerbColor,
        "slab",
      );
    }

    builder.quad(
      [at(p.left, p.bottom), at(p.left, p.footLeft), at(q.left, q.footLeft), at(q.left, q.bottom)],
      across,
      fasciaColor,
      "plaza",
    );
    builder.quad(
      [
        at(p.right, p.bottom),
        at(p.right, p.footRight),
        at(q.right, q.footRight),
        at(q.right, q.bottom),
      ],
      back,
      fasciaColor,
      "plaza",
    );

    if (withCornice) {
      for (const [edge, outer, top, outward] of [
        ["left", "cl", "footLeft", across],
        ["right", "cr", "footRight", back],
      ] as const) {
        const pe = p[edge];
        const po = p[outer];
        const qe = q[edge];
        const qo = q[outer];
        const pTop = p[top];
        const qTop = q[top];
        if (
          p.ground &&
          q.ground &&
          Math.min(pTop - p.ground(...pe), qTop - q.ground(...qe)) <= 0.5
        ) {
          continue;
        }
        const pLow = pTop - CORNICE_DEPTH;
        const qLow = qTop - CORNICE_DEPTH;
        builder.quad(
          [at(po, pTop), at(pe, pTop), at(qe, qTop), at(qo, qTop)],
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
          [at(po, pLow), at(po, pTop), at(qo, qTop), at(qo, qLow)],
          outward,
          corniceColor,
          "plaza",
        );
      }
    }
  }

  const cap = (s: (typeof geom)[number], outward: Vector3): void => {
    const rim: [Vec2, number][] = [
      [s.left, s.footLeft],
      [s.il, s.footIl],
      ...s.lane.map((p, j): [Vec2, number] => [p, s.laneTop[j]!]),
      [s.ir, s.footIr],
      [s.right, s.footRight],
    ];
    for (let j = 1; j < rim.length; j++) {
      const [a, ha] = rim[j - 1]!;
      const [b, hb] = rim[j]!;
      builder.quad(
        [at(a, s.bottom), at(a, ha), at(b, hb), at(b, s.bottom)],
        outward,
        fasciaColor,
        "plaza",
      );
    }
  };
  const first = geom[0]!;
  const last = geom.at(-1)!;
  if (capStart) cap(first, at(first.left, 0).sub(at(geom[1]!.left, 0)));
  if (capEnd) cap(last, at(last.left, 0).sub(at(geom.at(-2)!.left, 0)));

  return builder.build();
}

type Point3 = readonly [x: number, y: number, height: number];

function bridgeFraming(
  stations: readonly BridgeStation[],
  level: (station: BridgeStation) => number,
  groundAt: HeightAt,
  westminster: boolean,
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
  const bounds = bayBounds(stations.length, westminster);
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
    return westminster ? [deckArchBay(edge, bayLength)] : build(edge, bayLength, color);
  });
}

type EdgeAt = (key: "left" | "right", f: number, lift: number) => Point3;

function deckArchBay(edge: EdgeAt, bayLength: number): BufferGeometry {
  const builder = new BridgeMeshBuilder();
  const spring = Math.min(5.2, bayLength * 0.16);
  const lower = (f: number): number => -DECK_DEPTH - 0.24 - spring * (2 * f - 1) ** 2;
  const scenePoint = ([x, y, height]: Point3): Vector3 => new Vector3(x, height, -y);
  for (let k = 0; k < ARCH_SEGMENTS; k++) {
    const a = k / ARCH_SEGMENTS;
    const b = (k + 1) / ARCH_SEGMENTS;
    const leftA = scenePoint(edge("left", a, lower(a)));
    const leftB = scenePoint(edge("left", b, lower(b)));
    const rightA = scenePoint(edge("right", a, lower(a)));
    const rightB = scenePoint(edge("right", b, lower(b)));
    const leftTopA = scenePoint(edge("left", a, -DECK_DEPTH + 0.1));
    const leftTopB = scenePoint(edge("left", b, -DECK_DEPTH + 0.1));
    const rightTopA = scenePoint(edge("right", a, -DECK_DEPTH + 0.1));
    const rightTopB = scenePoint(edge("right", b, -DECK_DEPTH + 0.1));
    const outward = leftA.clone().sub(rightA);
    builder.quad([leftTopA, leftA, leftB, leftTopB], outward, WESTMINSTER_IRON, "none");
    builder.quad(
      [rightTopA, rightA, rightB, rightTopB],
      outward.negate(),
      WESTMINSTER_IRON,
      "none",
    );
    builder.quad([leftA, rightA, rightB, leftB], builder.downDir, WESTMINSTER_IRON, "none");
  }
  return builder.build();
}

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

function bayBounds(count: number, westminster: boolean): number[] {
  if (westminster && count >= WESTMINSTER_BAY_BOUNDARIES.length * 2) {
    return WESTMINSTER_BAY_BOUNDARIES.map((fraction) => Math.round(fraction * (count - 1)));
  }
  const bays = Math.max(1, Math.round((count - 1) / PIER_STATIONS));
  return Array.from({ length: bays + 1 }, (_, i) => Math.round((i * (count - 1)) / bays));
}

function midpoint(a: Vec2, b: Vec2): Vec2 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function pierStations(
  stations: readonly BridgeStation[],
  westminster: boolean,
  cantilever?: -1 | 1,
): BridgeStation[] {
  const indices = bayBounds(stations.length, westminster).slice(1, -1);
  if (cantilever && stations.length >= 3) {
    const tipIndex = cantilever === 1 ? stations.length - 2 : 1;
    if (!indices.includes(tipIndex)) indices.push(tipIndex);
  }
  return indices.map((index) => stations[index]!);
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

function buildWater(
  areas: readonly Area[],
  surface: CitySurface,
  bounds: CityData["bounds"] | undefined,
): { water: BufferGeometry | undefined; shore: ShoreField } {
  const rings = areas
    .map((area) => cleanRing(area.polygon))
    .filter((ring) => ring.length >= 3 && ringArea(ring) >= 1);
  const shore = shoreField(rings, bounds);
  const parts = rings.map((ring, body) => {
    const geometry = new ShapeGeometry(shapeOf(ring));
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, surface.waterLevel(ring) + WATER_LIFT, 0);
    geometry.deleteAttribute("uv");
    setShoreUvs(geometry, shore, body);
    return geometry;
  });
  return { water: mergeAndDispose(parts), shore };
}

function insideAnyRamp(x: number, y: number, ramps: readonly RampProp[]): boolean {
  return ramps.some((ramp) => {
    const dx = x - ramp.position[0];
    const dy = y - ramp.position[1];
    const u = dx * Math.cos(ramp.heading) + dy * Math.sin(ramp.heading);
    const v = -dx * Math.sin(ramp.heading) + dy * Math.cos(ramp.heading);
    return Math.abs(u) <= ramp.length / 2 + 0.5 && Math.abs(v) <= ramp.width / 2 + 0.5;
  });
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

const RAMP_GROUP_COUNT = 8;

interface RampBuffers {
  pos: number[][];
  uv: number[][];
}

function emptyRampBuffers(): RampBuffers {
  return {
    pos: Array.from({ length: RAMP_GROUP_COUNT }, () => []),
    uv: Array.from({ length: RAMP_GROUP_COUNT }, () => []),
  };
}

function pushRampTri(
  buf: RampBuffers,
  group: number,
  a: number[],
  b: number[],
  c: number[],
  uva: [number, number] = [0, 0],
  uvb: [number, number] = [0, 0],
  uvc: [number, number] = [0, 0],
): void {
  buf.pos[group]!.push(...a, ...b, ...c);
  buf.uv[group]!.push(...uva, ...uvb, ...uvc);
}

function pushRampQuad(
  buf: RampBuffers,
  group: number,
  p00: number[],
  p10: number[],
  p11: number[],
  p01: number[],
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 1,
): void {
  pushRampTri(buf, group, p00, p10, p11, [u0, v0], [u1, v0], [u1, v1]);
  pushRampTri(buf, group, p00, p11, p01, [u0, v0], [u1, v1], [u0, v1]);
}

function addFramedRamp(
  buf: RampBuffers,
  ramp: RampProp,
  groundAt: HeightAt,
  deckGroup: number,
  wallGroup: number,
): void {
  const isPlaza = ramp.style === "plaza";
  const cos = Math.cos(ramp.heading);
  const sin = Math.sin(ramp.heading);
  const pt = (u: number, v: number): Vec2 => [
    ramp.position[0] + u * cos - v * sin,
    ramp.position[1] + u * sin + v * cos,
  ];
  const at = (p: Vec2, rise: number): number[] => [p[0], groundAt(...p) + rise, -p[1]];

  const halfL = ramp.length / 2;
  const halfW = ramp.width / 2;
  const kerbW = Math.min(isPlaza ? 0.4 : 0.35, halfW * 0.25);
  const kerbRise = isPlaza ? 0.1 : 0.08;
  const innerW = halfW - kerbW;
  const copingLen = Math.min(0.32, ramp.length * 0.15);
  const uDeckEnd = halfL - copingLen;
  const deckStartRise = AREA_LIFT + 0.02;
  const deckEndRise = ramp.height;
  const slopeFrac = (uDeckEnd + halfL) / ramp.length;
  const deckCopingRise = deckStartRise + (deckEndRise - deckStartRise) * slopeFrac;
  const embed = -0.35;

  const pStartL = pt(-halfL, innerW);
  const pStartR = pt(-halfL, -innerW);
  const pCopL = pt(uDeckEnd, innerW);
  const pCopR = pt(uDeckEnd, -innerW);
  const pEndL = pt(halfL, innerW);
  const pEndR = pt(halfL, -innerW);

  const deckU = (innerW * 2) / 3;
  const deckV = (ramp.length - copingLen) / 3;
  // Main driving deck (park turf or plaza stone paving)
  pushRampQuad(
    buf,
    deckGroup,
    at(pStartL, deckStartRise),
    at(pStartR, deckStartRise),
    at(pCopR, deckCopingRise),
    at(pCopL, deckCopingRise),
    0,
    0,
    deckU,
    deckV,
  );
  // Top lip coping cap across launch edge (masonry material)
  pushRampQuad(
    buf,
    wallGroup,
    at(pCopL, deckCopingRise),
    at(pCopR, deckCopingRise),
    at(pEndR, deckEndRise),
    at(pEndL, deckEndRise),
    0,
    0,
    deckU,
    copingLen / 2,
  );

  // Front toe apron beneath driving deck start
  pushRampQuad(
    buf,
    wallGroup,
    at(pStartL, embed),
    at(pStartR, embed),
    at(pStartR, deckStartRise),
    at(pStartL, deckStartRise),
    0,
    0,
    innerW,
    (deckStartRise - embed) / 2,
  );

  // Back retaining wall across full width
  const wallH = deckEndRise - embed;
  pushRampQuad(
    buf,
    wallGroup,
    at(pEndR, embed),
    at(pEndL, embed),
    at(pEndL, deckEndRise),
    at(pEndR, deckEndRise),
    0,
    0,
    innerW,
    wallH / 2,
  );

  // Left and right flanking kerbs + solid retaining walls
  for (const side of [1, -1] as const) {
    const vIn = side * innerW;
    const vOut = side * halfW;
    const vLow = Math.min(vIn, vOut);
    const vHigh = Math.max(vIn, vOut);
    const sIn = pt(-halfL, vIn);
    const eIn = pt(halfL, vIn);
    const sOut = pt(-halfL, vOut);
    const eOut = pt(halfL, vOut);
    const sLow = pt(-halfL, vLow);
    const sHigh = pt(-halfL, vHigh);
    const eLow = pt(halfL, vLow);
    const eHigh = pt(halfL, vHigh);
    const kStart = deckStartRise + kerbRise;
    const kEnd = deckEndRise + kerbRise;

    // Kerb top surface
    pushRampQuad(
      buf,
      wallGroup,
      at(sHigh, kStart),
      at(sLow, kStart),
      at(eLow, kEnd),
      at(eHigh, kEnd),
      0,
      0,
      kerbW / 2,
      ramp.length / 2,
    );
    // Inner cheek facing deck
    if (side === 1) {
      pushRampQuad(
        buf,
        wallGroup,
        at(sIn, deckStartRise),
        at(eIn, deckEndRise),
        at(eIn, kEnd),
        at(sIn, kStart),
        0,
        0,
        ramp.length / 2,
        kerbRise / 2,
      );
      // Outer retaining wall facing +v
      pushRampQuad(
        buf,
        wallGroup,
        at(eOut, embed),
        at(sOut, embed),
        at(sOut, kStart),
        at(eOut, kEnd),
        0,
        0,
        ramp.length / 2,
        (kEnd - embed) / 2,
      );
    } else {
      pushRampQuad(
        buf,
        wallGroup,
        at(eIn, deckEndRise),
        at(sIn, deckStartRise),
        at(sIn, kStart),
        at(eIn, kEnd),
        0,
        0,
        ramp.length / 2,
        kerbRise / 2,
      );
      // Outer retaining wall facing -v
      pushRampQuad(
        buf,
        wallGroup,
        at(sOut, embed),
        at(eOut, embed),
        at(eOut, kEnd),
        at(sOut, kStart),
        0,
        0,
        ramp.length / 2,
        (kEnd - embed) / 2,
      );
    }
    // Front toe cap (-u) and back cap (+u) of kerb
    pushRampQuad(
      buf,
      wallGroup,
      at(sHigh, embed),
      at(sLow, embed),
      at(sLow, kStart),
      at(sHigh, kStart),
      0,
      0,
      kerbW / 2,
      (kStart - embed) / 2,
    );
    pushRampQuad(
      buf,
      wallGroup,
      at(eLow, embed),
      at(eHigh, embed),
      at(eHigh, kEnd),
      at(eLow, kEnd),
      0,
      0,
      kerbW / 2,
      (kEnd - embed) / 2,
    );
  }
}

function addBumpSign(buf: RampBuffers, pos: Vec2, faceHeading: number, groundAt: HeightAt): void {
  const baseZ = groundAt(...pos);
  const fnX = Math.cos(faceHeading);
  const fnY = Math.sin(faceHeading);
  // Viewer's right in Three.js (x, y_up, -y_world) when facing -N
  const rX = -fnY;
  const rY = fnX;
  const pt3 = (forward: number, right: number, height: number): number[] => [
    pos[0] + forward * fnX + right * rX,
    baseZ + height,
    -(pos[1] + forward * fnY + right * rY),
  ];

  // Square post (group 1)
  const postHalf = 0.045;
  const postBot = -0.15;
  const postTop = 2.95;
  const pf = -0.045;
  const pFL = pt3(pf + postHalf, -postHalf, postBot);
  const pFR = pt3(pf + postHalf, postHalf, postBot);
  const pBL = pt3(pf - postHalf, -postHalf, postBot);
  const pBR = pt3(pf - postHalf, postHalf, postBot);
  const pFLt = pt3(pf + postHalf, -postHalf, postTop);
  const pFRt = pt3(pf + postHalf, postHalf, postTop);
  const pBLt = pt3(pf - postHalf, -postHalf, postTop);
  const pBRt = pt3(pf - postHalf, postHalf, postTop);
  pushRampQuad(buf, 1, pFL, pFR, pFRt, pFLt);
  pushRampQuad(buf, 1, pBR, pBL, pBLt, pBRt);
  pushRampQuad(buf, 1, pBL, pFL, pFLt, pBLt);
  pushRampQuad(buf, 1, pFR, pBR, pBRt, pFRt);

  const depth = 0.04;
  const frontZ = 0.025;
  const backZ = frontZ - depth;

  // Triangular warning sign (1.15 m wide x 1.0 m tall, y = 2.15..3.15)
  const triHalfW = 0.575;
  const triBot = 2.15;
  const triTop = 3.15;
  const tFL = pt3(frontZ, -triHalfW, triBot);
  const tFR = pt3(frontZ, triHalfW, triBot);
  const tFT = pt3(frontZ, 0, triTop);
  const tBL = pt3(backZ, -triHalfW, triBot);
  const tBR = pt3(backZ, triHalfW, triBot);
  const tBT = pt3(backZ, 0, triTop);
  pushRampTri(buf, 7, tFL, tFR, tFT, [0, 0.375], [1, 0.375], [0.5, 1]);
  pushRampTri(buf, 1, tBR, tBL, tBT);
  pushRampQuad(buf, 1, tBL, tBR, tFR, tFL);
  pushRampQuad(buf, 1, tBR, tBT, tFT, tFR);
  pushRampQuad(buf, 1, tBT, tBL, tFL, tFT);

  // Supplementary "SPEED BUMP" plate (1.05 m wide x 0.48 m tall, y = 1.58..2.06)
  const plateHalfW = 0.525;
  const plateBot = 1.58;
  const plateTop = 2.06;
  const sFL = pt3(frontZ, -plateHalfW, plateBot);
  const sFR = pt3(frontZ, plateHalfW, plateBot);
  const sFRt = pt3(frontZ, plateHalfW, plateTop);
  const sFLt = pt3(frontZ, -plateHalfW, plateTop);
  const sBL = pt3(backZ, -plateHalfW, plateBot);
  const sBR = pt3(backZ, plateHalfW, plateBot);
  const sBRt = pt3(backZ, plateHalfW, plateTop);
  const sBLt = pt3(backZ, -plateHalfW, plateTop);
  pushRampQuad(buf, 7, sFL, sFR, sFRt, sFLt, 0, 0, 1, 1 / 3);
  pushRampQuad(buf, 1, sBR, sBL, sBLt, sBRt);
  pushRampQuad(buf, 1, sBL, sBR, sFR, sFL);
  pushRampQuad(buf, 1, sFLt, sFRt, sBRt, sBLt);
  pushRampQuad(buf, 1, sBL, sFL, sFLt, sBLt);
  pushRampQuad(buf, 1, sFR, sBR, sBRt, sFRt);
}

function addSpeedBump(buf: RampBuffers, ramp: RampProp, groundAt: HeightAt): void {
  const cos = Math.cos(ramp.heading);
  const sin = Math.sin(ramp.heading);
  const pt = (u: number, v: number): Vec2 => [
    ramp.position[0] + u * cos - v * sin,
    ramp.position[1] + u * sin + v * cos,
  ];
  const at = (p: Vec2, rise: number): number[] => [p[0], groundAt(...p) + rise, -p[1]];

  const halfL = ramp.length / 2;
  const halfW = ramp.width / 2;
  const capW = Math.min(0.35, halfW * 0.2);
  const innerW = halfW - capW;
  const H = ramp.height;

  const ts = [-1, -0.625, -BUMP_SHOULDER_T, 0, BUMP_SHOULDER_T, 0.625, 1];
  const rises = [0.04, 0.425 * H, BUMP_SHOULDER_H * H, H, BUMP_SHOULDER_H * H, 0.425 * H, 0.04];
  const vTex = [0, 0.375, 0.75, 1, 0.75, 0.375, 0];
  const uMax = (2 * innerW) / 1.1;

  for (let i = 0; i < ts.length - 1; i++) {
    const u0 = ts[i]! * halfL;
    const u1 = ts[i + 1]! * halfL;
    const r0 = rises[i]!;
    const r1 = rises[i + 1]!;
    const p0L = pt(u0, innerW);
    const p0R = pt(u0, -innerW);
    const p1L = pt(u1, innerW);
    const p1R = pt(u1, -innerW);
    // Main striped arched deck (group 6)
    pushRampQuad(
      buf,
      6,
      at(p0L, r0),
      at(p0R, r0),
      at(p1R, r1),
      at(p1L, r1),
      0,
      vTex[i]!,
      uMax,
      vTex[i + 1]!,
    );
    // Tapered dark rubber end caps (group 1)
    const e0L = pt(u0, halfW);
    const e1L = pt(u1, halfW);
    pushRampQuad(buf, 1, at(e0L, -0.12), at(p0L, r0), at(p1L, r1), at(e1L, -0.12));
    const e0R = pt(u0, -halfW);
    const e1R = pt(u1, -halfW);
    pushRampQuad(buf, 1, at(p0R, r0), at(e0R, -0.12), at(e1R, -0.12), at(p1R, r1));
  }

  // Front and back apron skirts so ends seat cleanly below road surface
  const pBackL = pt(-halfL, innerW);
  const pBackR = pt(-halfL, -innerW);
  pushRampQuad(buf, 1, at(pBackL, -0.12), at(pBackR, -0.12), at(pBackR, 0.04), at(pBackL, 0.04));
  const pFrontL = pt(halfL, innerW);
  const pFrontR = pt(halfL, -innerW);
  pushRampQuad(
    buf,
    1,
    at(pFrontR, -0.12),
    at(pFrontL, -0.12),
    at(pFrontL, 0.04),
    at(pFrontR, 0.04),
  );
}

export function bumpSignParts(): { body: BufferGeometry; faces: BufferGeometry } {
  const buf = emptyRampBuffers();
  addBumpSign(buf, [0, 0], 0, () => 0);
  const part = (group: number): BufferGeometry => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(buf.pos[group]!), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(buf.uv[group]!), 2));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  };
  return { body: part(1), faces: part(7) };
}

export function buildRampsGeometry(
  ramps: readonly RampProp[],
  groundAt: HeightAt,
): BufferGeometry | undefined {
  if (ramps.length === 0) return undefined;
  const buf = emptyRampBuffers();
  for (const ramp of ramps) {
    if (ramp.style === "park") {
      addFramedRamp(buf, ramp, groundAt, 2, 3);
    } else if (ramp.style === "plaza") {
      addFramedRamp(buf, ramp, groundAt, 4, 5);
    } else if (ramp.style === "bump") {
      addSpeedBump(buf, ramp, groundAt);
    } else {
      const face = rampFaces(ramp, groundAt);
      buf.pos[0]!.push(...face.striped);
      buf.uv[0]!.push(...face.stripedUv);
      buf.pos[1]!.push(...face.sides);
      for (let k = 0; k < face.sides.length / 3; k++) buf.uv[1]!.push(0, 0);
    }
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const geometry = new BufferGeometry();
  let vertexOffset = 0;
  for (let g = 0; g < RAMP_GROUP_COUNT; g++) {
    const pos = buf.pos[g]!;
    if (pos.length === 0) continue;
    const count = pos.length / 3;
    positions.push(...pos);
    uvs.push(...buf.uv[g]!);
    geometry.addGroup(vertexOffset, count, g);
    vertexOffset += count;
  }
  if (positions.length === 0) return undefined;
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
