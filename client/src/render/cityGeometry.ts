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
import {
  BRIDGE,
  Waterfront,
  throughRiver,
  bridgeSpans,
  pointInPolygon,
  type Area,
  type BridgeSpan,
  type BridgeStation,
  type Building,
  type CityData,
  type Prop,
  type RampProp,
  type Road,
  type RoadKind,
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
  MIN_BUILDING_HEIGHT,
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
import { footwayAt, junctionPatches } from "./junctionPatches.ts";
import { enclosedHoles, triangleGrid, type Triangle } from "./roadHoles.ts";
import { type FilledGap, findLaneGapStrips, insideFilledGap } from "./laneGaps.ts";
import { snapRoadEndpoints } from "./roadSnap.ts";
import { shopAwnings } from "./buildings/decor/awnings.ts";
import { fasciaSpans, shopfrontMeshes } from "./buildings/decor/shopSigns.ts";
import {
  planShopfronts,
  shopSites,
  type ShopFrontage,
  type ShopSite,
} from "./buildings/decor/shopLayout.ts";
import { bodyQuads } from "./buildings/decor/walls.ts";
import { streetTrims, type TrimPlacement } from "./buildings/decor/streetTrims.ts";
import { balconyPlacements } from "./buildings/decor/balconies.ts";
import { gableCopings, type Gable } from "./buildings/decor/gables.ts";
import {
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
  findJunctions,
  isContinuation,
  outgoingArms,
  roadMarkings,
  type MarkingColor,
  type MarkingLayout,
  type ZebraCrossing,
} from "./streetMarkings.ts";
import { mountWallAds, wallAdKeepOuts, type WallAdMount } from "./buildings/wallAds.ts";
import { setShoreUvs, shoreField, type ShoreField } from "./shoreField.ts";
import { waterfrontGeometry, type ParapetRun, type WaterfrontStyle } from "./waterfrontGeometry.ts";
import {
  DECK_SINK,
  ROAD_SINK,
  RoadSink,
  rasteriseRoadMask,
  skirtRoads,
  type RoadMask,
} from "./roadSink.ts";

export const CHUNK_SIZE = 256;
const FRONTAGE_REACH = 12;
export const DRAPE_STEP = 3;
export const WATER_LIFT = 0.35;
export const KERB_BEVEL = 0.03;
export const KERB_WIDTH = 0.45;
export const KERB_FOOT = 0.02;
export const KERB_APRON = 0.5;
export const KERB_RISE = KERB_FOOT + DECK_SINK;
export const KERB_STEP = 2.5;
const DROPPED_KERB = 1;
export const ROAD_SPAN = 2.5;
export const MARKING_LIFT = 0.03;
export const PARAPET_OVERHANG = 0.35;
export const BASEMENT_SILL = 0.6;
export const PLINTH_RISE = 0.6;
const PLINTH_SNAP = 0.02;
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
const ABUT_STEPS = 8;
const ABUT_BURY = 0.1;
const LANDING = 0.02;
const STREET_EDGE_PROBE = 0.25;
const HOLE_PROBE_STEP = 12;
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
  service: -0.01 - ROAD_SINK,
  minor: -ROAD_SINK,
  major: 0.01 - ROAD_SINK,
};
const DECK_LIFT = -DECK_SINK;

const ROAD_COLORS: Record<RoadKind, string> = {
  major: "#6D6B74",
  minor: "#74727B",
  service: "#7C7981",
  pedestrian: "#CBC4B4",
};
const PAVEMENT_BLEND = new Color("#C2BBB1");
const ROAD_RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };
const KERB_SHADE = [
  new Color("#C2BBB1"),
  new Color("#CFC5B6"),
  new Color("#E4DCCD"),
  new Color("#99928B"),
  new Color("#67626A"),
] as const;
const KERB_SHADE_REV = [...KERB_SHADE].reverse();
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

export interface CityDetail {
  cornices: boolean;
  ledges: LedgeSet;
  awnings: boolean;
  roofDetail: boolean;
  chimneys: number;
  dormers: boolean;
  projections: ProjectionSet;
  roadSpan: number;
  waterfront: WaterfrontStyle;
  trims: boolean;
}

export const FULL_DETAIL: CityDetail = {
  cornices: true,
  ledges: "every",
  awnings: true,
  roofDetail: true,
  chimneys: 1,
  dormers: true,
  projections: "all",
  roadSpan: ROAD_SPAN,
  waterfront: "full",
  trims: true,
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
  | "awning"
  | "shopSign"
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
  trims: readonly TrimPlacement[];
  wallAdMounts: ReadonlyMap<number, WallAdMount>;
  drawnTops: ReadonlyMap<number, number>;
  sliceRings: readonly SliceRing[];
  shops: readonly ShopSite[];
  areas: BufferGeometry | undefined;
  grass: BufferGeometry | undefined;
  banks: BufferGeometry | undefined;
  bankPaving: BufferGeometry | undefined;
  parapetRuns: readonly ParapetRun[];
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
    Partial<Pick<CityData, "props" | "adSlots" | "bounds" | "origin">>,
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
    city.adSlots,
    city.origin,
  );
  const buildingPolys = new PolygonGrid(
    city.buildings.flatMap((b, i) => (skipped.has(i) ? [] : [b.footprint])),
  );
  const snappedRoads = snapRoadEndpoints(city.roads, (x, y) => buildingPolys.contains(x, y));
  const markings = roadMarkings(snappedRoads);
  const roadWidths = buildRoadWidths(snappedRoads);
  const roadIndex = new DrivableRoadIndex(snappedRoads, roadWidths.effWidth);
  const plazas = new PolygonGrid(
    city.areas.filter((area) => area.kind === "plaza").map((area) => area.polygon),
  );
  const parks = new PolygonGrid(
    city.areas.filter((area) => area.kind === "park").map((area) => area.polygon),
  );
  const water = city.areas.filter((area) => area.kind === "water");
  const wet = waterBoxes(water);
  const river = city.bounds ? throughRiver(water, city.bounds) : undefined;
  const shore =
    river && city.bounds
      ? (surface.waterfront ??
        new Waterfront(river, city.bounds, city.roads, surface.surfaceHeight))
      : undefined;
  const avoidJunctionCluster = (x: number, y: number): boolean =>
    plazas.contains(x, y) ||
    parks.contains(x, y) ||
    buildingPolys.contains(x, y) ||
    insideWaterBoxes(x, y, wet);
  const droppedKerbs = droppedKerbGrid(markings.crossings);
  const { geometry: asphalt, holes: roadHoles } = buildRoads(
    snappedRoads.filter((road) => !road.bridge),
    surface,
    (decor.detail ?? FULL_DETAIL).roadSpan,
    roadIndex,
    (x, y) => plazas.contains(x, y) || !parks.contains(x, y),
    buildingPolys,
    roadWidths,
    avoidJunctionCluster,
    (city.props ?? [])
      .filter((p): p is Extract<Prop, { kind: "blockade" }> => p.kind === "blockade")
      .map((p) => p.position),
    city.bounds,
    (x, y) =>
      [...droppedKerbs.near(x, y, 0)].some(([kx, ky]) => Math.hypot(kx - x, ky - y) < DROPPED_KERB),
  );
  const roadMask = rasteriseRoadMask(asphalt);
  const decks = new PolygonGrid(spans.flatMap(deckQuads));
  const roads = withTier(
    asphalt,
    asphalt &&
      roadMask &&
      skirtRoads(asphalt, roadMask, {
        heightAt: surface.surfaceHeight,
        color: PAVEMENT_BLEND,
        blocked: (x, y) => decks.contains(x, y),
      }),
  );
  const banks =
    shore && river
      ? waterfrontGeometry(
          shore,
          surface.waterLevel(river.polygon) + WATER_LIFT,
          surface.surfaceHeight,
          { roads, spans, style: (decor.detail ?? FULL_DETAIL).waterfront },
        )
      : { banks: undefined, bankPaving: undefined, parapetRuns: [] };
  const sink = new RoadSink(roadMask);
  return {
    buildingChunks: buildings.chunks,
    trims: buildings.trims,
    wallAdMounts: buildings.wallAdMounts,
    drawnTops: buildings.drawnTops,
    shops: buildings.shops,
    sliceRings: buildings.sliceRings,
    areas: buildAreas(city.areas, surface, roadIndex, plazas),
    grass: grassGeometry(
      city.areas,
      (x, y) => surface.surfaceHeight(x, y) + AREA_LIFT,
      (x, y) =>
        !insideWaterBoxes(x, y, wet) &&
        !plazas.contains(x, y) &&
        !buildingPolys.contains(x, y) &&
        !roadIndex.insideOther(x, y, undefined, 2.2),
    ),
    ...banks,
    roads,
    roadMask,
    markings: buildMarkings(markings, surface, plazas, buildingPolys),
    crossings: markings.crossings.filter(
      (crossing) => !isCovered(crossing, ...crossing.centre, plazas, buildingPolys),
    ),
    roadHoles,
    bridges: buildBridges(city.roads, surface, spans, city.buildings, skipped, buildings.drawnTops),
    ...buildWater(water, surface, city.bounds),
    ramps: buildRamps(ramps, (x, y) => surface.surfaceHeight(x, y) - sink.depth(x, y)),
  };
}

function droppedKerbGrid(crossings: readonly ZebraCrossing[]): SpatialGrid<Vec2> {
  const grid = new SpatialGrid<Vec2>(32);
  for (const { centre, tangent, kerbs, bridge } of crossings) {
    if (bridge) continue;
    for (const kerb of kerbs) {
      const x = centre[0] - tangent[1] * kerb;
      const y = centre[1] + tangent[0] * kerb;
      grid.insertBox(x - DROPPED_KERB, y - DROPPED_KERB, x + DROPPED_KERB, y + DROPPED_KERB, [
        x,
        y,
      ]);
    }
  }
  return grid;
}

function deckQuads(span: BridgeSpan): Vec2[][] {
  return [span.stations, ...span.abutments].flatMap((line) =>
    line.slice(1).map((b, i) => [line[i]!.left, line[i]!.right, b.right, b.left]),
  );
}

function withTier(
  base: BufferGeometry | undefined,
  extra: BufferGeometry | undefined,
): BufferGeometry | undefined {
  if (!base || !extra) return base;
  const tiers = base.groups.length > 0 ? base.groups : [{ start: 0, count: base.index!.count }];
  const merged = mergeGeometries([base, extra], false)!;
  for (const { start, count } of tiers) merged.addGroup(start, count, 0);
  merged.addGroup(base.index!.count, extra.index!.count, 0);
  merged.computeBoundingSphere();
  base.dispose();
  extra.dispose();
  return merged;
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

  constructor(roads: readonly Road[], effWidth?: ReadonlyMap<Road, number>) {
    for (const road of roads) {
      if (road.bridge || road.kind === "pedestrian") continue;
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

    if (!Number.isFinite(minDeckH)) return;
    const bTop = building.base + Math.max(MIN_BUILDING_HEIGHT, building.height);
    if (bTop > minDeckH + 1.0) skipped.add(index);
    else ceilings.set(index, minDeckH - DECK_DEPTH - 0.35);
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

function groundBand(style: FacadeStyle): number {
  return style.shops ? style.windows : NO_ATLAS;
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
  shopfronts: readonly ShopFrontage[],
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
    edge.kind === "cut" ? PLAIN : [style.windows, groundBand(style)],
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
        fasciaSpans(ring, shopfronts),
        ledgeColor(style),
        bayParts(ring, projections),
      ),
    );
    if (ledges) parts.push(ledges);
    drawn("ledge", ledges);
  }
  const pilasters = slice.undercroft
    ? undefined
    : quadGeometry(pilasterQuads(slice, plots.joints, shopfronts, style));
  if (pilasters) parts.push(pilasters);
  drawn("pilaster", pilasters);
  const depth = projectionQuads(slice, style, projections);
  for (const kind of PROJECTION_KINDS) {
    const geometry = quadGeometry(depth[kind]);
    if (geometry) parts.push(geometry);
    drawn(kind, geometry);
  }
  const shops = shopfrontMeshes(ring, shopfronts, start);
  if (shops) parts.push(shops);
  drawn("shopSign", shops);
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
    { detail: detail.roofDetail && !low, chimneys: low ? 0 : detail.chimneys },
  );
  parts.push(...line.parapets);
  drawn("parapet", ...line.parapets);
  if (detail.awnings && style.shops && top - start >= 6) {
    const awnings = shopAwnings(ring, style, context.roads, shopfronts, start);
    if (awnings) parts.push(awnings);
    drawn("awning", awnings);
  }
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
  { detail, chimneys: share }: RoofDress,
  profile: Profile = CORNICE,
): RooflineParts {
  const roof = shape.inner
    ? roofGeometry(ring, party, shape, shape.inner, [top, start], style, plots, dormers)
    : undefined;
  const band = roof ? { surface: KIND_SURFACE[style.kind], start } : undefined;
  const corniced = attic > 0;
  const cornice = corniced
    ? quadGeometry(
        corniceQuads(
          ring,
          spans,
          top - attic,
          detail ? profile : profile.slice(1),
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
    const stones = columns.reduce<{ from: number; to: number; top: [number, number] }[]>(
      (runs, { from, to, top }) => {
        const last = runs.at(-1);
        const level = top[0] === top[1];
        if (last && level && last.top[0] === last.top[1] && last.top[1] === top[0]) last.to = to;
        else runs.push({ from, to, top });
        return runs;
      },
      [],
    );
    for (const { from, to, top } of stones)
      face([from, to], [bottom, bottom], top, grid, stone, PLAIN, WALL_SURFACE.stone);
    for (const { from, to, windowed, storeys, origin, top } of columns) {
      const level: [number, number] = [origin, origin];
      face([from, to], top, level, grid, wallColor, PLAIN, wall);
      if (storeys > 0)
        face(
          [from, to],
          level,
          [start, start],
          { origin, ground: 0, storey, rows: storeys },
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
  shops: ShopSite[];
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
  const shopfronts = planShopfronts(env, context.roads, buildings, footprints, frontage);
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
      shopfronts.get(slice.id) ?? [],
      fronts,
      plots,
      runs.get(index) ?? [],
      sliceFrontage,
      outlines,
    );
    runs.set(index, drawing.recent);
    trims.push(...drawing.trims);
    const copings = gableCopings(slice, drawing.gables, exposed.get(slice.id)!, env.slices);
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
    shops: shopSites(env.slices, shopfronts),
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
      [outer + KERB_APRON, 0],
      [outer, KERB_FOOT],
      [inner + KERB_BEVEL, KERB_FOOT],
      [inner, KERB_FOOT - KERB_BEVEL],
      [inner, roadLift],
    ],
    [
      [-inner, roadLift],
      [-inner, KERB_FOOT - KERB_BEVEL],
      [-inner - KERB_BEVEL, KERB_FOOT],
      [-outer, KERB_FOOT],
      [-outer - KERB_APRON, 0],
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
      this.positions.push(x, heightAt(x, y) + lift, -y);
      this.colors.push(color.r, color.g, color.b);
      if (this.textured) this.surfaces.push(...weights);
    }
    for (let i = 1; i + 1 < ring.length; i++) {
      this.indices.push(base, base + i, base + i + 1);
    }
  }

  asphaltTriangles(): Triangle[] {
    const asphalt = surfaceWeights("asphalt")[0];
    const triangles: Triangle[] = [];
    for (let k = 0; k < this.indices.length; k += 3) {
      const [a, b, c] = [this.indices[k]!, this.indices[k + 1]!, this.indices[k + 2]!];
      if ([a, b, c].some((v) => this.surfaces[v * 4] !== asphalt)) continue;
      triangles.push([
        this.positions[a * 3]!,
        -this.positions[a * 3 + 2]!,
        this.positions[b * 3]!,
        -this.positions[b * 3 + 2]!,
        this.positions[c * 3]!,
        -this.positions[c * 3 + 2]!,
      ]);
    }
    return triangles;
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
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export const AREA_LIFT = 0.03;
const AREA_COLORS = { plaza: "#C2BBB1", park: "#698C4E", parkEdge: "#B3ACA0" } as const;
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
    const surf: Surface = kind === "plaza" ? "slab" : "grass";
    builder.tier();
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

function fillLaneGaps(
  roads: readonly Road[],
  effWidth: ReadonlyMap<Road, number>,
  builder: RibbonBuilder,
  surface: CitySurface,
): SpatialGrid<FilledGap> {
  const { strips, gaps } = findLaneGapStrips(roads, {
    drapeStep: DRAPE_STEP,
    lifts: ROAD_LIFT,
    ranks: ROAD_RANK,
    effWidth,
  });
  for (const strip of strips) {
    builder.strip(
      strip.leftRun,
      strip.rightRun,
      strip.lift,
      surface.surfaceHeight,
      new Color(ROAD_COLORS[strip.kind]),
      "asphalt",
    );
  }
  return gaps;
}

const WIDTH_TAPER_LEN = 8;
const OUTLIER_MAX_LEN = 40;
const OUTLIER_MAX_JUMP = 8;

interface RoadWidthPlan {
  effWidth: Map<Road, number>;
  contStart: Map<Road, Road>;
  contEnd: Map<Road, Road>;
}

function buildRoadWidths(roads: readonly Road[]): RoadWidthPlan {
  const nonBridge = roads.filter((r) => !r.bridge && r.kind !== "pedestrian");
  const effWidth = new Map<Road, number>();
  for (const r of nonBridge) effWidth.set(r, r.width);

  const contStart = new Map<Road, Road>();
  const contEnd = new Map<Road, Road>();
  const junctions = findJunctions(nonBridge);
  for (const j of junctions.values()) {
    if (!isContinuation(j)) continue;
    const arms = outgoingArms(j);
    if (arms.length !== 2) continue;
    const [a, b] = [arms[0]!.road, arms[1]!.road];
    const [jx, jy] = j.point;
    const attach = (r: Road, other: Road) => {
      const line = dedupe(r.points);
      if (line.length < 2) return;
      if (line[0]![0] === jx && line[0]![1] === jy) contStart.set(r, other);
      else if (line.at(-1)![0] === jx && line.at(-1)![1] === jy) contEnd.set(r, other);
    };
    attach(a, b);
    attach(b, a);
  }

  for (const r of nonBridge) {
    const s = contStart.get(r);
    const e = contEnd.get(r);
    if (!s || !e || s.kind !== r.kind || e.kind !== r.kind) continue;
    if (r.name && (s.name !== r.name || e.name !== r.name)) continue;
    const line = dedupe(r.points);
    let len = 0;
    for (let i = 1; i < line.length; i++) {
      len += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
    }
    if (len >= OUTLIER_MAX_LEN) continue;
    const neighbourMin = Math.min(s.width, e.width);
    if (neighbourMin > r.width && neighbourMin - r.width <= OUTLIER_MAX_JUMP) {
      effWidth.set(r, neighbourMin);
    }
  }
  return { effWidth, contStart, contEnd };
}

function vertexHalfWidths(
  road: Road,
  line: readonly Vec2[],
  plan: RoadWidthPlan,
): number[] | undefined {
  const baseWidth = plan.effWidth.get(road) ?? road.width;
  const baseHalf = baseWidth / 2;
  const sRoad = plan.contStart.get(road);
  const eRoad = plan.contEnd.get(road);
  const wStart = sRoad ? (plan.effWidth.get(sRoad) ?? sRoad.width) : baseWidth;
  const wEnd = eRoad ? (plan.effWidth.get(eRoad) ?? eRoad.width) : baseWidth;
  if (Math.abs(wStart - baseWidth) <= 0.05 && Math.abs(wEnd - baseWidth) <= 0.05) {
    return undefined;
  }
  const cum: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    cum.push(
      cum[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]),
    );
  }
  const total = cum.at(-1)!;
  const taper = Math.min(WIDTH_TAPER_LEN, total * 0.45);
  if (taper <= 0.5) return undefined;
  return cum.map((s) => {
    let h = baseHalf;
    if (Math.abs(wStart - baseWidth) > 0.05 && s < taper) {
      const mid = (baseWidth + wStart) / 4;
      h = mid + (baseHalf - mid) * (s / taper);
    }
    if (Math.abs(wEnd - baseWidth) > 0.05 && total - s < taper) {
      const mid = (baseWidth + wEnd) / 4;
      const d = total - s;
      h = h + (mid - h) * (1 - d / taper);
    }
    return h;
  });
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
  junctionGrid: PolygonGrid,
  buildingPolys: PolygonGrid,
  surface: CitySurface,
  colors: readonly Color[],
  halfs: readonly number[] | undefined,
  dropped: (x: number, y: number) => boolean,
): void {
  let run: Vec2[] = [];
  let runHalfs: number[] = [];
  const flush = (): void => {
    if (run.length >= 2) {
      const widthProfile = halfs
        ? { halfs: runHalfs, base: halfWidth, mode: "shift" as const }
        : undefined;
      builder.add(run, profile, surface.surfaceHeight, colors, "slab", true, widthProfile);
      builder.capEnds(profile);
    }
    run = [];
    runHalfs = [];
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
    const ha = halfs ? halfs[i - 1]! : halfWidth;
    const hb = halfs ? halfs[i]! : halfWidth;
    const hm = (ha + hb) * 0.5;
    const probeOffset = (hm + KERB_WIDTH * 0.6) * sideSign;
    const blockedAt = (t: number): boolean => {
      const cx = a[0] + dx * t;
      const cy = a[1] + dy * t;
      const px = cx + nx * probeOffset;
      const py = cy + ny * probeOffset;
      return (
        dropped(cx + nx * hm * sideSign, cy + ny * hm * sideSign) ||
        roadIndex.insideOther(px, py, road, 0.15) ||
        insideFilledGap(px, py, filledGaps) ||
        junctionGrid.contains(px, py) ||
        (road.kind === "service" &&
          (buildingPolys.contains(cx, cy) || buildingPolys.contains(px, py)))
      );
    };
    if (blockedAt(0.5) || (blockedAt(0.25) && blockedAt(0.75))) {
      flush();
    } else {
      if (run.length === 0) {
        run.push(a);
        if (halfs) runHalfs.push(ha);
      }
      run.push(b);
      if (halfs) runHalfs.push(hb);
    }
  }
  flush();
}

interface LineRun {
  pts: Vec2[];
  halfs: number[] | undefined;
}

const MIN_ORPHAN_SERVICE_LEN = 25;
const JOINT_SIDES = 12;

function polylineLength(pts: readonly Vec2[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  return len;
}

function serviceRoadRuns(
  road: Road,
  line: Vec2[],
  halfs: number[] | undefined,
  buildingPolys: PolygonGrid,
  roadIndex: DrivableSegmentIndex,
  junctionGrid: PolygonGrid,
): LineRun[] {
  const runs: LineRun[] = [];
  let curPts: Vec2[] = [];
  let curHalfs: number[] = [];
  let wasClipped = false;
  const flush = (): void => {
    if (curPts.length >= 2) {
      runs.push({ pts: curPts, halfs: halfs ? curHalfs : undefined });
    }
    curPts = [];
    curHalfs = [];
  };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const mx = (a[0] + b[0]) * 0.5;
    const my = (a[1] + b[1]) * 0.5;
    if (
      buildingPolys.contains(a[0], a[1]) ||
      buildingPolys.contains(mx, my) ||
      buildingPolys.contains(b[0], b[1])
    ) {
      wasClipped = true;
      flush();
    } else {
      if (curPts.length === 0) {
        curPts.push(a);
        if (halfs) curHalfs.push(halfs[i - 1]!);
      }
      curPts.push(b);
      if (halfs) curHalfs.push(halfs[i]!);
    }
  }
  flush();
  if (!wasClipped) return runs;
  return runs.filter(
    ({ pts }) =>
      polylineLength(pts) >= MIN_ORPHAN_SERVICE_LEN ||
      pts.some(([x, y]) => roadIndex.insideOther(x, y, road, 1.5) || junctionGrid.contains(x, y)),
  );
}

function buildRoads(
  roads: readonly Road[],
  surface: CitySurface,
  span: number,
  roadIndex: DrivableSegmentIndex,
  paved: (x: number, y: number) => boolean,
  buildingPolys: PolygonGrid,
  roadWidths: RoadWidthPlan,
  avoidJunctionCluster: (x: number, y: number) => boolean,
  blockades: readonly Vec2[] = [],
  bounds?: CityData["bounds"],
  dropped: (x: number, y: number) => boolean = () => false,
): { geometry: BufferGeometry | undefined; holes: Vec2[][] } {
  const builder = new RibbonBuilder(true);
  const filledGaps = fillLaneGaps(roads, roadWidths.effWidth, builder, surface);
  const patches = junctionPatches(roads, avoidJunctionCluster);
  const junctionGrid = new PolygonGrid(patches.map((p) => p.ring));

  const drivableDeg = new Map<string, number>();
  const pedGrid = new SpatialGrid<{ a: Vec2; b: Vec2; half: number }>(32);
  for (const road of roads) {
    const line = dedupe(road.points);
    if (road.kind === "pedestrian") {
      const half = road.width / 2;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        pedGrid.insertBox(
          Math.min(a[0], b[0]) - half,
          Math.min(a[1], b[1]) - half,
          Math.max(a[0], b[0]) + half,
          Math.max(a[1], b[1]) + half,
          { a, b, half },
        );
      }
      continue;
    }
    const seen = new Set<string>();
    for (const p of line) {
      const k = `${p[0]},${p[1]}`;
      if (seen.has(k)) continue;
      seen.add(k);
      drivableDeg.set(k, (drivableDeg.get(k) ?? 0) + 1);
    }
  }
  const onPedestrian = (x: number, y: number, margin: number): boolean => {
    for (const seg of pedGrid.near(x, y, margin + 2)) {
      if (distanceToSegment(x, y, seg.a, seg.b) < seg.half + margin) return true;
    }
    return false;
  };
  const endCapArc = (ep: Vec2, nb: Vec2, endHalf: number, road: Road): Vec2[] | undefined => {
    if (road.kind !== "minor" && road.kind !== "service") return undefined;
    if ((drivableDeg.get(`${ep[0]},${ep[1]}`) ?? 0) > 1) return undefined;
    if (
      roadIndex.insideOther(ep[0], ep[1], road, 0.5) ||
      junctionGrid.contains(ep[0], ep[1]) ||
      insideFilledGap(ep[0], ep[1], filledGaps) ||
      buildingPolys.contains(ep[0], ep[1]) ||
      blockades.some(([bx, by]) => Math.hypot(bx - ep[0], by - ep[1]) < 12) ||
      (bounds &&
        (ep[0] <= bounds.minX + 2 ||
          ep[0] >= bounds.maxX - 2 ||
          ep[1] <= bounds.minY + 2 ||
          ep[1] >= bounds.maxY - 2))
    ) {
      return undefined;
    }
    const outAngle = Math.atan2(ep[1] - nb[1], ep[0] - nb[0]);
    const tipX = ep[0] + Math.cos(outAngle) * endHalf;
    const tipY = ep[1] + Math.sin(outAngle) * endHalf;
    if (buildingPolys.contains(tipX, tipY)) return undefined;
    const steps = 6;
    const arc: Vec2[] = [];
    for (let k = 0; k <= steps; k++) {
      const a = outAngle - Math.PI / 2 + (Math.PI * k) / steps;
      arc.push([ep[0] + Math.cos(a) * endHalf, ep[1] + Math.sin(a) * endHalf]);
    }
    return arc;
  };
  const emitEndCapKerb = (ep: Vec2, nb: Vec2, endHalf: number, road: Road): void => {
    const arc = endCapArc(ep, nb, endHalf, road);
    if (!arc) return;
    const [profile] = kerbProfiles(0, ROAD_LIFT[road.kind]);
    for (let k = 1; k < arc.length; k++) {
      const a = arc[k - 1]!;
      const b = arc[k]!;
      const [ux, uy] = direction(a, b);
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      const ox = mx + uy * (KERB_WIDTH * 0.6);
      const oy = my - ux * (KERB_WIDTH * 0.6);
      if (
        roadIndex.insideOther(ox, oy, road, 0.15) ||
        roadIndex.insideOther(mx, my, road, 0.15) ||
        insideFilledGap(ox, oy, filledGaps) ||
        insideFilledGap(mx, my, filledGaps) ||
        junctionGrid.contains(ox, oy) ||
        junctionGrid.contains(mx, my) ||
        buildingPolys.contains(ox, oy) ||
        buildingPolys.contains(mx, my) ||
        onPedestrian(ox, oy, 0.6) ||
        onPedestrian(mx, my, 0.6)
      ) {
        continue;
      }
      builder.add([b, a], profile!, surface.surfaceHeight, KERB_SHADE, "slab");
    }
  };
  const emitEndCapAsphalt = (
    ep: Vec2,
    nb: Vec2,
    endHalf: number,
    road: Road,
    color: Color,
  ): void => {
    const arc = endCapArc(ep, nb, endHalf, road);
    if (!arc) return;
    const faces = ShapeUtils.triangulateShape(
      arc.map(([x, y]) => new Vector2(x, y)),
      [],
    );
    for (const [i0, i1, i2] of faces) {
      addAdaptiveTriangle(
        builder,
        [arc[i0!]!, arc[i1!]!, arc[i2!]!],
        [],
        ROAD_LIFT[road.kind],
        surface.surfaceHeight,
        color,
        "asphalt",
      );
    }
  };

  const emitJoint = (node: Vec2, half: number, road: Road, color: Color): void => {
    const rim = Array.from({ length: JOINT_SIDES }, (_, k): Vec2 => {
      const angle = (2 * Math.PI * k) / JOINT_SIDES;
      return [node[0] + Math.cos(angle) * half, node[1] + Math.sin(angle) * half];
    });
    for (let k = 0; k < JOINT_SIDES; k++) {
      addAdaptiveTriangle(
        builder,
        [node, rim[k]!, rim[(k + 1) % JOINT_SIDES]!],
        [],
        ROAD_LIFT[road.kind],
        surface.surfaceHeight,
        color,
        "asphalt",
      );
    }
  };
  const emitJoints = (road: Road, run: readonly Vec2[], halfs: readonly number[], color: Color) => {
    const line = road.points;
    const samePoint = (a: Vec2, b: Vec2): boolean => a[0] === b[0] && a[1] === b[1];
    if (roadWidths.contStart.has(road) && samePoint(run[0]!, line[0]!)) {
      emitJoint(run[0]!, halfs[0]!, road, color);
    }
    if (roadWidths.contEnd.has(road) && samePoint(run.at(-1)!, line.at(-1)!)) {
      emitJoint(run.at(-1)!, halfs.at(-1)!, road, color);
    }
  };

  for (const road of roads) {
    if (road.kind === "pedestrian") continue;
    const line = drapeLine(road.points, KERB_STEP);
    if (line.length < 2) continue;
    const baseWidth = roadWidths.effWidth.get(road) ?? road.width;
    const halfs = vertexHalfWidths(road, line, roadWidths);
    const profiles = kerbProfiles(baseWidth, ROAD_LIFT[road.kind]);
    const half = baseWidth / 2;
    const kerbRuns =
      road.kind === "service"
        ? serviceRoadRuns(road, line, halfs, buildingPolys, roadIndex, junctionGrid)
        : [{ pts: line, halfs }];
    for (const run of kerbRuns) {
      addTrimmedKerb(
        builder,
        run.pts,
        profiles[0]!,
        1,
        half,
        road,
        roadIndex,
        filledGaps,
        junctionGrid,
        buildingPolys,
        surface,
        KERB_SHADE,
        run.halfs,
        dropped,
      );
      addTrimmedKerb(
        builder,
        run.pts,
        profiles[1]!,
        -1,
        half,
        road,
        roadIndex,
        filledGaps,
        junctionGrid,
        buildingPolys,
        surface,
        KERB_SHADE_REV,
        run.halfs,
        dropped,
      );
      emitEndCapKerb(run.pts[0]!, run.pts[1]!, run.halfs ? run.halfs[0]! : half, road);
      emitEndCapKerb(run.pts.at(-1)!, run.pts.at(-2)!, run.halfs ? run.halfs.at(-1)! : half, road);
    }
  }
  for (const patch of patches) {
    const attached = new Set(
      roads.filter(
        (r) =>
          r.kind !== "pedestrian" &&
          r.points.some(
            (p) =>
              pointInPolygon(p[0], p[1], patch.ring) ||
              Math.hypot(p[0] - patch.centre[0], p[1] - patch.centre[1]) < 1,
          ),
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
    builder.tier();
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
            paved(mx, my) ||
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
      const baseWidth = roadWidths.effWidth.get(road) ?? road.width;
      const halfs = vertexHalfWidths(road, line, roadWidths);
      const sections = carriageway(baseWidth, ROAD_LIFT[kind], span);
      const colors = sections.map((_, k) =>
        k === 0 || k === sections.length - 1 ? gutter : color,
      );
      if (kind === "service") {
        const runs = serviceRoadRuns(road, line, halfs, buildingPolys, roadIndex, junctionGrid);
        for (const run of runs) {
          const widthProfile = run.halfs
            ? { halfs: run.halfs, base: baseWidth / 2, mode: "scale" as const }
            : undefined;
          builder.add(
            run.pts,
            sections,
            surface.surfaceHeight,
            colors,
            "asphalt",
            true,
            widthProfile,
          );
          emitEndCapAsphalt(
            run.pts[0]!,
            run.pts[1]!,
            run.halfs ? run.halfs[0]! : baseWidth / 2,
            road,
            color,
          );
          emitEndCapAsphalt(
            run.pts.at(-1)!,
            run.pts.at(-2)!,
            run.halfs ? run.halfs.at(-1)! : baseWidth / 2,
            road,
            color,
          );
          emitJoints(road, run.pts, run.halfs ?? [baseWidth / 2, baseWidth / 2], color);
        }
        continue;
      }
      const widthProfile = halfs
        ? { halfs, base: baseWidth / 2, mode: "scale" as const }
        : undefined;
      builder.add(line, sections, surface.surfaceHeight, colors, "asphalt", true, widthProfile);
      emitEndCapAsphalt(line[0]!, line[1]!, halfs ? halfs[0]! : baseWidth / 2, road, color);
      emitEndCapAsphalt(
        line.at(-1)!,
        line.at(-2)!,
        halfs ? halfs.at(-1)! : baseWidth / 2,
        road,
        color,
      );
      emitJoints(road, line, halfs ?? [baseWidth / 2, baseWidth / 2], color);
    }
    builder.tier();
    for (const patch of patches) {
      if (patch.kind !== kind) continue;
      const ring = signedArea(patch.ring) < 0 ? [...patch.ring].reverse() : patch.ring;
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
  const holes = fillRoadHoles(builder, roads, surface, avoidJunctionCluster);
  return { geometry: builder.build(), holes };
}

function fillRoadHoles(
  builder: RibbonBuilder,
  roads: readonly Road[],
  surface: CitySurface,
  avoid: (x: number, y: number) => boolean,
): Vec2[][] {
  const probes = new Map<string, { point: Vec2; kinds: Set<RoadKind> }>();
  for (const road of roads) {
    if (road.bridge || road.kind === "pedestrian") continue;
    for (const [x, y] of drapeLine(road.points, HOLE_PROBE_STEP)) {
      const cx = Math.round(x / HOLE_PROBE_STEP);
      const cy = Math.round(y / HOLE_PROBE_STEP);
      const key = `${cx},${cy}`;
      const probe = probes.get(key) ?? {
        point: [cx * HOLE_PROBE_STEP, cy * HOLE_PROBE_STEP] as Vec2,
        kinds: new Set<RoadKind>(),
      };
      probe.kinds.add(road.kind);
      probes.set(key, probe);
    }
  }
  const shared = [...probes.values()];
  const footway = footwayAt(roads);
  const holes = enclosedHoles(
    triangleGrid(builder.asphaltTriangles()),
    shared.map(({ point }) => point),
    (x, y) => avoid(x, y) || footway(x, y),
  );
  if (holes.length === 0) return [];
  builder.tier();
  for (const { ring, centre } of holes) {
    const kind = ROAD_DRAW_ORDER.findLast((k) => shared[centre]!.kinds.has(k))!;
    const color = new Color(ROAD_COLORS[kind]);
    for (let i = 1; i + 1 < ring.length; i++) {
      addAdaptiveTriangle(
        builder,
        [ring[0]!, ring[i]!, ring[i + 1]!],
        [],
        ROAD_LIFT[kind],
        surface.surfaceHeight,
        color,
        "asphalt",
      );
    }
  }
  return holes.map(({ ring }) => ring);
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

function buildMarkings(
  { strips, decals }: MarkingLayout,
  surface: CitySurface,
  plazas: PolygonGrid,
  buildingPolys: PolygonGrid,
): BufferGeometry | undefined {
  const { u0, v0, u1, v1 } = uvRect("solid");
  const builder = new RibbonBuilder(false, [(u0 + u1) / 2, (v0 + v1) / 2]);
  for (const strip of strips) {
    if (strip.points.length < 2) continue;
    const mid = strip.points[Math.floor(strip.points.length / 2)]!;
    const mx =
      strip.points.length === 2 ? (strip.points[0]![0] + strip.points[1]![0]) * 0.5 : mid[0];
    const my =
      strip.points.length === 2 ? (strip.points[0]![1] + strip.points[1]![1]) * 0.5 : mid[1];
    if (isCovered(strip.road, mx, my, plazas, buildingPolys)) continue;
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
  for (const decal of decals) {
    if (isCovered(decal.road, ...decal.centre, plazas, buildingPolys)) continue;
    const lift = (decal.road.bridge ? DECK_LIFT : ROAD_LIFT[decal.road.kind]) + MARKING_LIFT;
    const heightAt = decal.road.bridge ? surface.deckHeight : surface.surfaceHeight;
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
      const sections: Slice[] = [];
      for (let k = 0; k <= ABUT_STEPS; k++) {
        const f = k / ABUT_STEPS;
        sections.push({
          left: lerp2(bank.left, effTip.left, f),
          right: lerp2(bank.right, effTip.right, f),
          kerbs: [lerp2(bankKerbs[0], tipKerbs[0], f), lerp2(bankKerbs[1], tipKerbs[1], f)],
          top: bank.height + (tip.height - bank.height) * f * fMax + DECK_LIFT,
          bottom: ground - 1,
          ground: surface.surfaceHeight,
        });
      }
      const raised = sections.findLastIndex((section) => !landed(section, surface.surfaceHeight));
      if (raised >= 0) {
        solids.push(deckSlab(sections.slice(0, Math.max(2, raised + 2)), surfaceColor, false));
      }
    }
    const builtPiers: BridgeStation[] = [];
    for (const station of pierStations(stations, westminster)) {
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
    if (westminster || span.roads.some((road) => road.parapets !== false)) {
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

function landed({ left, right, top }: Slice, groundAt: HeightAt): boolean {
  const ramp = top - DECK_LIFT;
  return [left, midpoint(left, right), right].every((p) => ramp <= groundAt(...p) + LANDING);
}

function deckSlab(
  sections: readonly Slice[],
  surfaceColor: string,
  withCornice: boolean,
): BufferGeometry {
  const builder = new BridgeMeshBuilder();
  const roadColor = new Color(surfaceColor);
  const gutterColor = roadColor.clone().multiplyScalar(GUTTER_AO);
  const footColor = new Color(FOOTWAY);
  const kerbColor = new Color(BRIDGE_KERB);
  const fasciaColor = new Color(FASCIA);
  const corniceColor = new Color(CORNICE_COLOR);
  const at = (p: Vec2, h: number): Vector3 => new Vector3(p[0], h, -p[1]);
  const widest = Math.max(
    ...sections.map(({ left, right }) => Math.hypot(right[0] - left[0], right[1] - left[1])),
  );
  const lanes = Math.max(1, Math.ceil((widest - 2 * BRIDGE.footway) / ROAD_SPAN));
  const laneColors = Array.from({ length: lanes + 1 }, (_, k) =>
    k === 0 || k === lanes ? gutterColor : roadColor,
  );

  const geom = sections.map((slice) => {
    const [dx, dy] = direction(slice.left, slice.right);
    const shift = (p: Vec2, d: number): Vec2 => [p[0] + dx * d, p[1] + dy * d];
    const [il, ir] = slice.kerbs ?? [
      shift(slice.left, BRIDGE.footway),
      shift(slice.right, -BRIDGE.footway),
    ];
    const ground = slice.ground;
    const buried = (p: Vec2): number => (ground ? ground(...p) + DECK_LIFT - ABUT_BURY : -Infinity);
    const road = (p: Vec2): number => Math.max(slice.top, buried(p));
    const foot = (p: Vec2): number => Math.max(slice.top + KERB_RISE, buried(p));
    const lane = Array.from({ length: lanes + 1 }, (_, k): Vec2 => [
      il[0] + ((ir[0] - il[0]) * k) / lanes,
      il[1] + ((ir[1] - il[1]) * k) / lanes,
    ]);
    return {
      left: slice.left,
      right: slice.right,
      bottom: slice.bottom,
      il,
      ir,
      cl: shift(slice.left, -CORNICE_OUT),
      cr: shift(slice.right, CORNICE_OUT),
      lane,
      laneTop: lane.map(road),
      footLeft: foot(slice.left),
      footIl: foot(il),
      footIr: foot(ir),
      footRight: foot(slice.right),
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
        "asphalt",
        [laneColors[j - 1]!, laneColors[j]!, laneColors[j]!, laneColors[j - 1]!],
      );
    }

    builder.quad(
      [at(p.left, p.bottom), at(p.right, p.bottom), at(q.right, q.bottom), at(q.left, q.bottom)],
      builder.downDir,
      fasciaColor,
      "plaza",
    );

    builder.quad(
      [at(p.left, p.footLeft), at(p.il, p.footIl), at(q.il, q.footIl), at(q.left, q.footLeft)],
      builder.upDir,
      footColor,
      "slab",
    );
    builder.quad(
      [at(p.ir, p.footIr), at(p.right, p.footRight), at(q.right, q.footRight), at(q.ir, q.footIr)],
      builder.upDir,
      footColor,
      "slab",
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
  cap(first, at(first.left, 0).sub(at(geom[1]!.left, 0)));
  cap(last, at(last.left, 0).sub(at(geom.at(-2)!.left, 0)));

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

function pierStations(stations: readonly BridgeStation[], westminster: boolean): BridgeStation[] {
  return bayBounds(stations.length, westminster)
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

function buildRamps(ramps: readonly RampProp[], groundAt: HeightAt): BufferGeometry | undefined {
  if (ramps.length === 0) return undefined;
  const faces = ramps.map((ramp) => rampFaces(ramp, groundAt));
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
