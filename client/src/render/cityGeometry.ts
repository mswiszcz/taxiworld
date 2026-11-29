import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
  type ExtrudeGeometryOptions,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  pointInPolygon,
  type Area,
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
import { ATLAS_ROWS, NO_ATLAS, facadeStyle, groundRow, type FacadeStyle } from "./facades.ts";
import { wallSpan } from "./facadeAtlas.ts";
import { surfaceWeights, type Surface } from "./groundDetail.ts";
import type { ExtraBuilding, Restyle } from "./landmarks.ts";
import { roadMarkings, type MarkingColor } from "./streetMarkings.ts";

export const CHUNK_SIZE = 256;
export const MIN_BUILDING_HEIGHT = 3;
export const DRAPE_STEP = 3;
export const WATER_LIFT = 0.35;
export const KERB_RISE = 0.06;
export const KERB_WIDTH = 0.45;
export const KERB_FOOT = 0.02;
export const KERB_STEP = 6;
export const ROAD_SPAN = 2.5;
export const MARKING_LIFT = 0.03;
export const PARAPET_DROP = 0.6;
export const PARAPET_RISE = 0.45;
export const PARAPET_OVERHANG = 0.35;
const ABUTMENT_LENGTH = 16;
const PARAPET_HEIGHT = 1;
const PARAPET_THICKNESS = 0.4;
const PIER_SPACING = 36;
const PIER_SIZE = 2.2;
const AWNING_TOP = 3.3;
const AWNING_DEPTH = 1.4;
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

export const ROAD_LIFT: Record<RoadKind, number> = {
  pedestrian: 0.1,
  service: 0.11,
  minor: 0.12,
  major: 0.13,
};

const ROAD_COLORS: Record<RoadKind, string> = {
  major: "#4A4E5A",
  minor: "#525663",
  service: "#5A5E6A",
  pedestrian: "#DCD2BE",
};
const KERB_COLOR = "#9A9488";
const MARKING_COLORS: Record<MarkingColor, string> = { white: "#F5F5F5", yellow: "#FFD23F" };
const STONE_COLOR = "#D9CFB8";
const CHIMNEY_COLOR = "#B5543F";
const PLANT_COLOR = "#A9AFB7";
const LIFT_COLOR = "#CFC8BB";
const SKYLIGHT_COLOR = "#9FC0D6";
const BIG_ROOF_AREA = 300;
const CROWDED_ROOF_AREA = 1200;
const ROOF_MARGIN = 1;
const ROOF_EDGE_RISE = 0.5;
const ROOF_EDGE_INSET = 0.35;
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
  deckHeight(x: number, y: number): number;
  waterLevel(polygon: readonly Vec2[]): number;
}

export interface CityDetail {
  cornices: boolean;
  awnings: boolean;
  roofDetail: boolean;
  roadSpan: number;
}

export const FULL_DETAIL: CityDetail = {
  cornices: true,
  awnings: true,
  roofDetail: true,
  roadSpan: ROAD_SPAN,
};

export interface BuildingDecor {
  hidden?: ReadonlySet<number>;
  restyled?: ReadonlyMap<number, Restyle>;
  extras?: readonly ExtraBuilding[];
  detail?: CityDetail;
}

export interface CityGeometry {
  buildingChunks: BufferGeometry[];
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
  return {
    buildingChunks: buildBuildingChunks(city.buildings, city.roads, surface, decor),
    roads: buildRoads(
      city.roads.filter((road) => !road.bridge),
      surface,
      (decor.detail ?? FULL_DETAIL).roadSpan,
    ),
    markings: buildMarkings(city.roads, surface),
    bridges: buildBridges(
      city.roads.filter((road) => road.bridge),
      surface,
    ),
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

const wallUv: ExtrudeGeometryOptions["UVGenerator"] = {
  generateTopUV: () => [new Vector2(), new Vector2(), new Vector2()],
  generateSideWallUV: (_geometry, vertices, indexA, indexB, indexC, indexD) => {
    const length = wallSpan(
      Math.hypot(
        vertices[indexB * 3]! - vertices[indexA * 3]!,
        vertices[indexB * 3 + 1]! - vertices[indexA * 3 + 1]!,
      ),
    );
    return [
      new Vector2(0, vertices[indexA * 3 + 2]!),
      new Vector2(length, vertices[indexB * 3 + 2]!),
      new Vector2(length, vertices[indexC * 3 + 2]!),
      new Vector2(0, vertices[indexD * 3 + 2]!),
    ];
  },
};

function setFacade(geometry: BufferGeometry, wall: [number, number], roof: [number, number]): void {
  const normals = geometry.getAttribute("normal");
  const facade = new Float32Array(normals.count * 2);
  for (let i = 0; i < normals.count; i++) facade.set(normals.getY(i) > 0.5 ? roof : wall, i * 2);
  geometry.setAttribute("facade", new BufferAttribute(facade, 2));
}

const PLAIN: [number, number] = [NO_ATLAS, NO_ATLAS];

function dropFloor(geometry: BufferGeometry): void {
  const normal = geometry.getAttribute("normal");
  const keep: number[] = [];
  for (let i = 0; i < normal.count; i += 3) if (normal.getY(i) > -0.5) keep.push(i);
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
}

function buildingParts(
  building: Building,
  style: FacadeStyle,
  context: BuildingContext,
): BufferGeometry[] {
  let ring = cleanRing(building.footprint);
  if (ring.length < 3 || ringArea(ring) < 1) return [];
  const reversed = signedArea(ring) < 0;
  if (reversed) ring = ring.reverse();
  const n = ring.length;
  const party = new Set((building.party ?? []).map((i) => (reversed ? (2 * n - 2 - i) % n : i)));
  const height = Math.max(MIN_BUILDING_HEIGHT, building.height);
  const top = building.base + height;
  const body = new ExtrudeGeometry(shapeOf(ring), {
    depth: height,
    bevelEnabled: false,
    UVGenerator: wallUv,
  });
  body.rotateX(-Math.PI / 2);
  body.translate(0, building.base, 0);
  dropFloor(body);
  paint(body, new Color(style.wall), new Color(style.roof));
  setFacade(body, [style.windows, groundRow(style)], PLAIN);
  const parts: BufferGeometry[] = [body];
  const { detail } = context;
  const corniced = detail.cornices && style.cornice;
  if (corniced) parts.push(...parapet(ring, top, style, party, detail.roofDetail));
  if (detail.awnings && style.shops && height >= 6) {
    const awnings = shopAwnings(ring, style, context, party);
    if (awnings) parts.push(awnings);
  }
  if (!detail.roofDetail) return parts;
  const eaves = top + (corniced ? PARAPET_RISE : 0);
  const roof = roofGeometry(ring, party, eaves, style);
  if (roof) parts.push(roof.geometry);
  else if (!corniced) parts.push(...roofEdge(ring, top, style, party));
  parts.push(...roofDetail(ring, eaves, style, height, roof));
  return parts;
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

function roofGeometry(
  ring: Vec2[],
  party: ReadonlySet<number>,
  eaves: number,
  style: FacadeStyle,
): { geometry: BufferGeometry; rise: number; top: Vec2[] } | undefined {
  const outline = roofOutline(ring, party, style.roofShape);
  if (!outline) return undefined;
  const { ring: inner, rise } = outline;
  const ridge = eaves + rise;
  const slate = new Color(style.roof);
  const gable = new Color(style.wall);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const quads: Quad[] = ring.map((a, i) => {
    const j = (i + 1) % ring.length;
    return {
      corners: [at(a, eaves), at(ring[j]!, eaves), at(inner[j]!, ridge), at(inner[i]!, ridge)],
      uv: FLAT_UV,
      color: party.has(i) ? gable : slate,
      facade: PLAIN,
    };
  });
  const cap = ShapeUtils.triangulateShape(
    inner.map(([x, y]) => new Vector2(x, y)),
    [],
  );
  const top = slate.clone().multiplyScalar(0.9);
  for (const triangle of cap) {
    const [a, b, c] = triangle.map((k) => inner[k]!) as [Vec2, Vec2, Vec2];
    const upward = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    const corners = (upward ? [a, b, c] : [a, c, b]).map((p) => at(p, ridge));
    quads.push({ corners, uv: FLAT_UV, color: top, facade: PLAIN });
  }
  const geometry = quadGeometry(quads);
  return geometry ? { geometry, rise, top: inner } : undefined;
}

export function parapetRing(ring: readonly Vec2[], party: ReadonlySet<number>): Vec2[] {
  return offsetEdges(
    ring,
    ring.map((_, i) => (party.has(i) ? 0 : PARAPET_OVERHANG)),
  );
}

function parapet(
  ring: Vec2[],
  top: number,
  style: FacadeStyle,
  party: ReadonlySet<number>,
  soffit: boolean,
): BufferGeometry[] {
  const outer = parapetRing(ring, party);
  if (signedArea(outer) <= signedArea(ring)) return [];
  const trim = new Color(style.trim);
  const shadow = trim.clone().multiplyScalar(0.62);
  const low = top - PARAPET_DROP;
  const high = top + PARAPET_RISE;
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const flat = FLAT_UV;
  const quads: Quad[] = [];
  for (let i = 0; i < ring.length; i++) {
    if (party.has(i)) continue;
    const j = (i + 1) % ring.length;
    const [oa, ob, ra, rb] = [outer[i]!, outer[j]!, ring[i]!, ring[j]!];
    quads.push(
      {
        corners: [at(oa, low), at(ob, low), at(ob, high), at(oa, high)],
        uv: flat,
        color: trim,
        facade: PLAIN,
      },
      {
        corners: [at(oa, high), at(ob, high), at(rb, high), at(ra, high)],
        uv: flat,
        color: trim,
        facade: PLAIN,
      },
    );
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

const FLAT_UV: [number, number][] = [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];

interface Quad {
  corners: [number, number, number][];
  uv: [number, number][];
  color: Color;
  facade: [number, number];
}

function quadGeometry(quads: readonly Quad[]): BufferGeometry | undefined {
  if (quads.length === 0) return undefined;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const facades: number[] = [];
  for (const quad of quads) {
    for (const k of quad.corners.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
      positions.push(...quad.corners[k]!);
      uvs.push(...quad.uv[k]!);
      colors.push(quad.color.r, quad.color.g, quad.color.b);
      facades.push(...quad.facade);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("facade", new BufferAttribute(new Float32Array(facades), 2));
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
    if (length < AWNING_MIN_WALL) continue;
    const [dx, dy] = direction(a, b);
    const mx = (a[0] + b[0]) / 2 + dy * STREET_REACH;
    const my = (a[1] + b[1]) / 2 - dx * STREET_REACH;
    if (isStreet(mx, my)) edges.push([a, b]);
  }
  return edges;
}

function shopAwnings(
  ring: Vec2[],
  style: FacadeStyle,
  { roads, surface }: BuildingContext,
  party: ReadonlySet<number>,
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
      const ground = surface.surfaceHeight(cx + dy * 0.5, cy - dx * 0.5);
      const at = (along: number, out: number, height: number): [number, number, number] => [
        cx + dx * along + dy * out,
        ground + height,
        -(cy + dy * along - dx * out),
      ];
      const h0 = -width / 2;
      const h1 = width / 2;
      const low = AWNING_TOP - AWNING_DROP;
      const slope = [
        at(h0, 0.05, AWNING_TOP),
        at(h0, AWNING_DEPTH, low),
        at(h1, AWNING_DEPTH, low),
        at(h1, 0.05, AWNING_TOP),
      ];
      const valance = [
        at(h0, AWNING_DEPTH, low),
        at(h0, AWNING_DEPTH, low - AWNING_VALANCE),
        at(h1, AWNING_DEPTH, low - AWNING_VALANCE),
        at(h1, AWNING_DEPTH, low),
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
  roofTop: number,
  style: FacadeStyle,
  height: number,
  roof: { rise: number; top: Vec2[] } | undefined,
): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const rise = roof?.rise ?? 0;
  if (style.roofDetail === "chimneys") {
    const angle = longestEdgeAngle(ring);
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const start = ring.reduce((best, point) => {
      const along = point[0] * dx + point[1] * dy;
      return along < best[0] * dx + best[1] * dy ? point : best;
    }, ring[0]!);
    const centre = ringCentroid(ring);
    const span = ring.reduce(
      (max, p) => Math.max(max, (p[0] - start[0]) * dx + (p[1] - start[1]) * dy),
      0,
    );
    for (const t of [0.2, 0.8]) {
      const along = span * t;
      const px = start[0] + dx * along;
      const py = start[1] + dy * along;
      const x = px + (centre[0] - px) * 0.35;
      const y = py + (centre[1] - py) * 0.35;
      if (!pointInPolygon(x, y, ring)) continue;
      parts.push(roofBox([x, y], angle, [0.9, rise + CHIMNEY_STACK, 0.6], roofTop, CHIMNEY_COLOR));
    }
  }
  const deck = rise === 0 ? ring : style.roofShape === "mansard" ? roof?.top : undefined;
  if (style.roofDetail === "none" || !deck || height <= 8) return parts;
  const furniture = roofFurniture(deck, style.roof);
  for (const box of [...roofPatches(deck, style.roof), ...furniture])
    parts.push(roofBox(box.at, box.angle, box.size, roofTop + rise, box.color));
  if (furniture.length === 0 && style.roofDetail === "plant") {
    const centre = ringCentroid(deck);
    if (pointInPolygon(centre[0], centre[1], deck) && ringArea(deck) > 150) {
      const size: [number, number, number] = [3, 1.4, 2.2];
      parts.push(roofBox(centre, longestEdgeAngle(deck), size, roofTop + rise, PLANT_COLOR));
    }
  }
  return parts;
}

export interface RoofBox {
  at: Vec2;
  angle: number;
  size: [number, number, number];
  color: string;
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
  const tryPlace = (u: number, v: number, size: [number, number, number], color: string) => {
    const halfU = size[0] / 2 + ROOF_MARGIN;
    const halfV = size[2] / 2 + ROOF_MARGIN;
    const clear = placed.every(
      (other) =>
        Math.abs(other.u - u) > other.halfU + halfU - ROOF_MARGIN ||
        Math.abs(other.v - v) > other.halfV + halfV - ROOF_MARGIN,
    );
    if (!clear || !frame.inside(u, v, halfU, halfV)) return false;
    placed.push({ u, v, halfU, halfV });
    boxes.push({ at: world(u, v), angle, size, color });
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
  if (!tryPlace(along(0.2 + 0.6 * roll(21)), across(0.3 + 0.4 * roll(22)), LIFT_SIZE, LIFT_COLOR))
    tryPlace(0, 0, LIFT_SIZE, LIFT_COLOR);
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
    if (tryPlace(along(roll(30 + k)), across(roll(50 + k)), PLANT_SIZE, PLANT_COLOR)) count++;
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

function roofBox(
  at: Vec2,
  angle: number,
  size: [number, number, number],
  base: number,
  color: string,
): BufferGeometry {
  const geometry = new BoxGeometry(...size).toNonIndexed();
  dropFloor(geometry);
  geometry.rotateY(angle);
  geometry.translate(at[0], base + size[1] / 2, -at[1]);
  const tint = new Color(color);
  paint(geometry, tint, tint.clone().multiplyScalar(0.85));
  setFacade(geometry, PLAIN, PLAIN);
  return geometry;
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
): BufferGeometry[] {
  const context: BuildingContext = {
    roads: new RoadIndex(roads),
    surface,
    detail: decor.detail ?? FULL_DETAIL,
  };
  const chunks = new Map<string, BufferGeometry[]>();
  const add = (building: Building, style: FacadeStyle) => {
    const parts = buildingParts(building, style, context);
    if (parts.length === 0) return;
    const key = chunkKey(building.footprint);
    const list = chunks.get(key);
    if (list) list.push(...parts);
    else chunks.set(key, parts);
  };
  buildings.forEach((building, index) => {
    if (decor.hidden?.has(index)) return;
    const restyle = decor.restyled?.get(index);
    if (!restyle) return add(building, facadeStyle(building));
    const shaped = { ...building, height: restyle.height };
    add(shaped, facadeStyle(shaped, restyle.facade));
  });
  for (const extra of decor.extras ?? [])
    add(extra.building, facadeStyle(extra.building, extra.facade));
  return [...chunks.values()].flatMap((parts) => mergeAndDispose(parts) ?? []);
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
      [inner, top],
      [inner, roadLift],
    ],
    [
      [-inner, roadLift],
      [-inner, top],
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
    color: Color,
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
      for (const [offset, lift] of sections) {
        const px = x + nx * offset * scale;
        const py = y + ny * offset * scale;
        this.positions.push(px, (drape ? heightAt(px, py) : centre) + lift, -py);
        this.colors.push(color.r, color.g, color.b);
        if (this.textured) this.surfaces.push(...weights);
      }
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

function buildRoads(
  roads: readonly Road[],
  surface: CitySurface,
  span: number,
): BufferGeometry | undefined {
  const builder = new RibbonBuilder(true);
  const kerb = new Color(KERB_COLOR);
  for (const road of roads) {
    if (road.kind === "pedestrian") continue;
    const line = drapeLine(road.points, KERB_STEP);
    for (const profile of kerbProfiles(road.width, ROAD_LIFT[road.kind])) {
      builder.add(line, profile, surface.surfaceHeight, kerb, "slab");
    }
  }
  for (const kind of ROAD_DRAW_ORDER) {
    for (const road of roads) {
      if (road.kind !== kind) continue;
      builder.add(
        drapeLine(road.points),
        carriageway(road.width, ROAD_LIFT[kind], span),
        surface.surfaceHeight,
        new Color(ROAD_COLORS[kind]),
        kind === "pedestrian" ? "plaza" : "asphalt",
      );
    }
  }
  return builder.build();
}

function buildMarkings(roads: readonly Road[], surface: CitySurface): BufferGeometry | undefined {
  const builder = new RibbonBuilder();
  for (const strip of roadMarkings(roads)) {
    const lift = ROAD_LIFT[strip.road.kind] + MARKING_LIFT;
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

function endKey(point: Vec2): string {
  return `${point[0]},${point[1]}`;
}

function outerEnds(bridges: readonly Road[]): { end: Vec2; inner: Vec2; road: Road }[] {
  const counts = new Map<string, number>();
  for (const road of bridges) {
    for (const end of [road.points[0]!, road.points.at(-1)!]) {
      counts.set(endKey(end), (counts.get(endKey(end)) ?? 0) + 1);
    }
  }
  return bridges.flatMap((road) => {
    const points = dedupe(road.points);
    if (points.length < 2) return [];
    const pairs: [Vec2, Vec2][] = [
      [points[0]!, points[1]!],
      [points.at(-1)!, points.at(-2)!],
    ];
    return pairs
      .filter(([end]) => counts.get(endKey(end)) === 1)
      .map(([end, inner]) => ({ end, inner, road }));
  });
}

function buildBridges(bridges: readonly Road[], surface: CitySurface): BufferGeometry | undefined {
  if (bridges.length === 0) return undefined;
  const deck = new RibbonBuilder();
  const solids: BufferGeometry[] = [];
  const stone = new Color(STONE_COLOR);
  const deckAt: HeightAt = (x, y) => surface.deckHeight(x, y) + ROAD_LIFT.major;

  for (const road of bridges) {
    const line = drapeLine(road.points);
    const color = new Color(ROAD_COLORS[road.kind]);
    deck.add(line, carriageway(road.width + 1, 0, Infinity), deckAt, color, "none", false);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      for (const side of [1, -1]) {
        solids.push(
          parapetSegment(a, b, side * (road.width / 2 + 0.5), deckAt(...a), deckAt(...b), stone),
        );
      }
    }
    let travelled = PIER_SPACING / 2;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      travelled += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (travelled < PIER_SPACING) continue;
      travelled = 0;
      solids.push(pillar(b, PIER_SIZE, surface.surfaceHeight(...b) - 1, deckAt(...b) - 0.4, stone));
    }
  }

  for (const { end, inner, road } of outerEnds(bridges)) {
    const [ux, uy] = direction(inner, end);
    const tip: Vec2 = [end[0] + ux * ABUTMENT_LENGTH, end[1] + uy * ABUTMENT_LENGTH];
    const level = deckAt(...end);
    const flat: HeightAt = () => level;
    deck.add(
      [end, tip],
      carriageway(road.width + 1, 0, Infinity),
      flat,
      new Color(ROAD_COLORS[road.kind]),
      "none",
      false,
    );
    const ground = Math.min(surface.surfaceHeight(...end), surface.surfaceHeight(...tip));
    solids.push(abutmentBlock(end, tip, road.width + 1, ground - 1, level - 0.05, stone));
  }

  const deckGeometry = deck.build();
  const parts = deckGeometry ? [deckGeometry.toNonIndexed(), ...solids] : solids;
  deckGeometry?.dispose();
  for (const part of parts) part.deleteAttribute("uv");
  return mergeAndDispose(parts);
}

function parapetSegment(
  a: Vec2,
  b: Vec2,
  offset: number,
  heightA: number,
  heightB: number,
  color: Color,
): BufferGeometry {
  const [dx, dy] = direction(a, b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const run = Math.hypot(length, heightB - heightA);
  const geometry = new BoxGeometry(run, PARAPET_HEIGHT, PARAPET_THICKNESS).toNonIndexed();
  geometry.rotateZ(Math.atan2(heightB - heightA, length));
  geometry.rotateY(Math.atan2(dy, dx));
  const mx = (a[0] + b[0]) / 2 - dy * offset;
  const my = (a[1] + b[1]) / 2 + dx * offset;
  geometry.translate(mx, (heightA + heightB) / 2 + PARAPET_HEIGHT / 2, -my);
  paint(geometry, color, color);
  return geometry;
}

function pillar(at: Vec2, size: number, bottom: number, top: number, color: Color): BufferGeometry {
  const height = Math.max(0.1, top - bottom);
  const geometry = new BoxGeometry(size, height, size).toNonIndexed();
  geometry.translate(at[0], bottom + height / 2, -at[1]);
  paint(geometry, color, color);
  return geometry;
}

function abutmentBlock(
  a: Vec2,
  b: Vec2,
  width: number,
  bottom: number,
  top: number,
  color: Color,
): BufferGeometry {
  const [dx, dy] = direction(a, b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const height = Math.max(0.1, top - bottom);
  const geometry = new BoxGeometry(length, height, width).toNonIndexed();
  geometry.rotateY(Math.atan2(dy, dx));
  geometry.translate((a[0] + b[0]) / 2, bottom + height / 2, -(a[1] + b[1]) / 2);
  paint(geometry, color, color);
  return geometry;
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
