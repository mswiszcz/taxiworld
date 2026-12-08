import {
  pointInPolygon,
  type Building,
  type CityData,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import {
  SpatialGrid,
  STREET_REACH,
  cleanRing,
  dedupe,
  direction,
  distanceToSegment,
  facesStreet,
  ringArea,
  signedArea,
} from "../cityMath.ts";
import { FLOOR_METRES } from "../facadeAtlas.ts";
import { facadeStyle, stuccoQuarter, type FacadeStyle } from "../facades.ts";
import type { LandmarkCutout, Restyle } from "../landmarks.ts";
import { roofFaces, roofOutline, surfaceUnder, type HeightOnRoof } from "./roofShape.ts";
import { gridTop, storeyGrid, type StoreyGrid } from "./storeys.ts";
import { CUT, clipSlice, splitTerrace, wallSamples, type TerraceSlice } from "./terrace.ts";

export const MIN_BUILDING_HEIGHT = 3;
export const PARAPET_DROP = 0.6;
export const PARAPET_RISE = 0.45;
export const PLINTH_SINK = 0.3;
export const PLINTH_MIN = 0.15;
export const MAX_PLINTH = 1.2;
export const STEP_RISE = 0.5;
const STEP_FIT = 1e-6;
export const ROOF_EDGE_RISE = 0.5;
const UNDERCROFT_MIN = 0.5;

type HeightAt = (x: number, y: number) => number;

export type EdgeKind = "open" | "party" | "cut";

export interface Edge {
  kind: EdgeKind;
  source: number;
  street: boolean;
  low: number;
  high: number;
}

export interface RoofEnvelope {
  shape: FacadeStyle["roofShape"];
  eaves: number;
  rise: number;
  inner?: Vec2[];
  crest: number;
  heightAt: HeightOnRoof;
}

export interface SliceEnvelope {
  id: number;
  building: number;
  owner: "city" | "landmark";
  ring: Vec2[];
  edges: Edge[];
  foot: number;
  start: number;
  grid: StoreyGrid;
  attic: number;
  wallTop: number;
  roof: RoofEnvelope;
  undercroft?: { low: boolean };
}

export interface CityEnvelope {
  slices: SliceEnvelope[];
  styles: FacadeStyle[];
  tops: Map<number, number>;
}

export interface EnvelopeInput {
  buildings: readonly Building[];
  roads: RoadIndex;
  heightAt: HeightAt;
  hidden?: ReadonlySet<number>;
  restyled?: ReadonlyMap<number, Restyle>;
  ceilings?: ReadonlyMap<number, number>;
  cutouts?: readonly LandmarkCutout[];
  origin?: CityData["origin"];
}

interface StreetSegment {
  a: Vec2;
  b: Vec2;
  half: number;
  street: Street;
}

interface Street {
  id: string;
  axis: Vec2;
  span: number;
  winding: boolean;
  segments: StreetSegment[];
}

export class RoadIndex {
  private readonly grid = new SpatialGrid<StreetSegment>(32);

  constructor(roads: readonly Road[]) {
    const streets = new Map<string, Street>();
    const unnamed = unnamedStreetGroups(roads);
    for (const [index, road] of roads.entries()) {
      if (road.bridge) continue;
      const name = road.name?.trim().toLowerCase();
      const id = name ? `named:${name}` : `way:${unnamed[index]}`;
      const street = streets.get(id) ?? { id, axis: [1, 0], span: 0, winding: false, segments: [] };
      streets.set(id, street);
      const line = dedupe(road.points);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        if (a[0] === b[0] && a[1] === b[1]) continue;
        const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (span > street.span) {
          street.axis = direction(a, b);
          street.span = span;
        }
        const segment = { a, b, half: road.width / 2, street };
        street.segments.push(segment);
        this.grid.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          segment,
        );
      }
    }
    for (const street of streets.values()) {
      const [x, y] = street.axis;
      street.winding = street.segments.some(({ a, b }) => {
        const [dx, dy] = direction(a, b);
        return Math.abs(x * dx + y * dy) < 0.55;
      });
    }
  }

  near(x: number, y: number, reach: number): boolean {
    for (const { a, b, half } of this.grid.near(x, y, reach + 8)) {
      if (distanceToSegment(x, y, a, b) < half + reach) return true;
    }
    return false;
  }

  frontage(a: Vec2, b: Vec2): string | undefined {
    const [dx, dy] = direction(a, b);
    const x = (a[0] + b[0]) / 2;
    const y = (a[1] + b[1]) / 2;
    const px = x + dy * STREET_REACH;
    const py = y - dx * STREET_REACH;
    let closest: StreetSegment | undefined;
    let score = Infinity;
    for (const segment of this.grid.near(px, py, 2 * STREET_REACH + 8)) {
      const kerb = distanceToSegment(px, py, segment.a, segment.b) - segment.half;
      if (kerb >= STREET_REACH) continue;
      const [ux, uy] = direction(segment.a, segment.b);
      const alignment = Math.abs(dx * ux + dy * uy);
      const distance = Math.max(0, kerb) + (1 - alignment) * 5;
      if (distance >= score) continue;
      closest = segment;
      score = distance;
    }
    if (!closest) return undefined;
    const { street, a: start, b: end } = closest;
    if (street.winding) return street.id;
    const [ux, uy] = direction(start, end);
    const forward = Math.sign(ux * street.axis[0] + uy * street.axis[1]);
    const side = Math.sign(forward * (ux * (y - start[1]) - uy * (x - start[0])));
    return `${street.id}:${side}`;
  }
}

function unnamedStreetGroups(roads: readonly Road[]): number[] {
  const groups = roads.map((_, i) => i);
  const links = new Map<string, { road: number; direction: Vec2 }[]>();
  const root = (i: number): number => {
    while (groups[i] !== i) i = groups[i]!;
    return i;
  };
  for (const [i, road] of roads.entries()) {
    if (road.bridge) continue;
    const points = dedupe(road.points);
    if (points.length < 2) continue;
    for (const [end, inner] of [
      [0, 1],
      [points.length - 1, points.length - 2],
    ] as const) {
      const point = points[end]!;
      const vector = direction(point, points[inner]!);
      const key = point.join(",");
      const incident = links.get(key) ?? [];
      incident.push({ road: i, direction: vector });
      links.set(key, incident);
    }
  }
  for (const incident of links.values()) {
    for (const [i, first] of incident.entries()) {
      if (roads[first.road]!.name?.trim()) continue;
      for (const next of incident.slice(i + 1)) {
        if (roads[next.road]!.name?.trim() || first.road === next.road) continue;
        const dot = first.direction[0] * next.direction[0] + first.direction[1] * next.direction[1];
        const sameKind = roads[first.road]!.kind === roads[next.road]!.kind;
        const connects = incident.length === 2 ? dot <= 0 : sameKind && dot < -0.85;
        if (connects) groups[root(first.road)] = root(next.road);
      }
    }
  }
  return groups.map((_, i) => root(i));
}

export function buildEnvelope({
  buildings,
  roads,
  heightAt,
  hidden,
  restyled,
  ceilings,
  cutouts,
  origin,
}: EnvelopeInput): CityEnvelope {
  const env: CityEnvelope = { slices: [], styles: [], tops: new Map() };
  buildings.forEach((building, index) => {
    if (hidden?.has(index)) return;
    const restyle = restyled?.get(index);
    const shaped = restyle ? { ...building, height: restyle.height } : building;
    const style = facadeStyle(shaped, restyle?.facade, origin && stuccoQuarter(origin, building));
    env.styles[index] = style;
    const slices = buildingSlices(shaped, style, {
      landmark: restyle !== undefined,
      ceiling: ceilings?.get(index),
      cutouts,
      roads,
      heightAt,
    });
    for (const slice of slices)
      env.slices.push({ ...slice, id: env.slices.length, building: index });
    if (slices.length > 0) env.tops.set(index, Math.max(...slices.map((slice) => slice.wallTop)));
  });
  return env;
}

interface SliceInput {
  landmark: boolean;
  ceiling: number | undefined;
  cutouts: readonly LandmarkCutout[] | undefined;
  roads: RoadIndex;
  heightAt: HeightAt;
}

function subtractCutout(slice: TerraceSlice, cutout: LandmarkCutout): TerraceSlice[] {
  const [ox, oy] = cutout.origin;
  const { fx, fy } = cutout;
  const lx = -fy;
  const ly = fx;
  const u0 = ox * fx + oy * fy;
  const v0 = ox * lx + oy * ly;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const [x, y] of slice.ring) {
    const u = x * fx + y * fy - u0;
    const v = x * lx + y * ly - v0;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (
    maxU <= cutout.min[0] + 0.05 ||
    minU >= cutout.max[0] - 0.05 ||
    maxV <= cutout.min[1] + 0.05 ||
    minV >= cutout.max[1] - 0.05
  ) {
    return [slice];
  }
  const rightSide = clipSlice(slice, [-lx, -ly], -(v0 + cutout.min[1]));
  const leftSide = clipSlice(slice, [lx, ly], v0 + cutout.max[1]);
  const midBand = clipSlice(slice, [lx, ly], v0 + cutout.min[1]).flatMap((s) =>
    clipSlice(s, [-lx, -ly], -(v0 + cutout.max[1])),
  );
  const backSide = midBand.flatMap((s) => clipSlice(s, [-fx, -fy], -(u0 + cutout.min[0])));
  const frontSide = midBand.flatMap((s) => clipSlice(s, [fx, fy], u0 + cutout.max[0]));
  return [...rightSide, ...leftSide, ...backSide, ...frontSide].filter(
    (s) => s.ring.length >= 3 && ringArea(s.ring) >= 1,
  );
}

function buildingSlices(
  building: Building,
  style: FacadeStyle,
  { landmark, ceiling, cutouts, roads, heightAt }: SliceInput,
): Omit<SliceEnvelope, "id" | "building">[] {
  let ring = cleanRing(building.footprint);
  if (ring.length < 3 || ringArea(ring) < 1) return [];
  const reversed = signedArea(ring) < 0;
  if (reversed) ring = ring.reverse();
  const n = ring.length;
  const party = new Set((building.party ?? []).map((i) => (reversed ? (2 * n - 2 - i) % n : i)));
  const isStreet = (x: number, y: number) => roads.near(x, y, STREET_REACH);
  const street = ring.map((a, i) => !party.has(i) && facesStreet(a, ring[(i + 1) % n]!, isStreet));
  let baseSlices: TerraceSlice[] = [{ ring, edges: ring.map((_, i) => i) }];
  if (cutouts && cutouts.length > 0) {
    for (const cutout of cutouts) {
      baseSlices = baseSlices.flatMap((slice) => subtractCutout(slice, cutout));
    }
    if (baseSlices.length === 0) return [];
  }
  const uphill =
    Math.max(
      ...ring.flatMap((a, i) =>
        street[i] ? wallSamples(a, ring[(i + 1) % n]!).map(([x, y]) => heightAt(x, y)) : [],
      ),
    ) + PLINTH_MIN;
  const rule = {
    maxPlinth: MAX_PLINTH,
    floor: (ground: number) => stepDown(uphill, ground + PLINTH_MIN),
  };
  const pieces = landmark
    ? baseSlices
    : baseSlices.flatMap((slice) => splitTerrace(slice, street, heightAt, rule));
  const edges = pieces.map((piece) =>
    piece.ring.map((a, i): Edge => {
      const source = piece.edges[i]!;
      const kind = source === CUT ? "cut" : party.has(source) ? "party" : "open";
      const ground = wallSamples(a, piece.ring[(i + 1) % piece.ring.length]!).map(([x, y]) =>
        heightAt(x, y),
      );
      return {
        kind,
        source,
        street: source !== CUT && street[source]!,
        low: Math.min(...ground),
        high: Math.max(...ground),
      };
    }),
  );
  const floors = edges.map(facadeStart);
  const highest = Math.max(...floors);
  const fronts = floors.map((front) => stepDown(highest, front));
  const lowest = Math.min(...fronts);
  if (ceiling !== undefined && ceiling <= lowest + UNDERCROFT_MIN) return [];
  const undercroft =
    ceiling === undefined ? undefined : { low: ceiling - Math.max(...fronts) < FLOOR_METRES };
  const roof = Math.min(
    building.base + Math.max(MIN_BUILDING_HEIGHT, building.height),
    (ceiling ?? Infinity) - (undercroft && !undercroft.low ? ROOF_EDGE_RISE : 0),
  );
  const attic = style.cornice && !undercroft ? PARAPET_DROP : 0;
  const lifted = landmark || undercroft !== undefined;
  const grid = storeyGrid(style, 0, roof - lowest, attic, lifted ? Math.floor : Math.round);
  const body = undercroft?.low ? Math.max(UNDERCROFT_MIN, roof - lowest) : gridTop(grid) + attic;
  return pieces.map((piece, k) => {
    const raised = lifted ? Math.max(fronts[k]!, roof - body) : fronts[k]!;
    const wallTop = Math.min(raised + body, ceiling ?? Infinity);
    const start = Math.min(raised, wallTop - UNDERCROFT_MIN);
    const own = edges[k]!;
    const gables = new Set(own.flatMap((edge, i) => (edge.kind === "open" ? [] : [i])));
    return {
      owner: landmark ? "landmark" : "city",
      ring: piece.ring,
      edges: own,
      foot: Math.min(...own.map((edge) => edge.low), building.base) - PLINTH_SINK,
      start,
      grid: { ...grid, origin: start },
      attic,
      wallTop,
      roof: roofEnvelope(
        piece.ring,
        gables,
        undercroft ? "flat" : style.roofShape,
        wallTop,
        wallTop + (attic > 0 ? PARAPET_RISE : 0),
      ),
      ...(undercroft && { undercroft }),
    };
  });
}

function stepDown(from: number, floor: number): number {
  return from - Math.floor((from - floor) / STEP_RISE + STEP_FIT) * STEP_RISE;
}

function facadeStart(edges: readonly Edge[]): number {
  const fronts = edges.filter((edge) => edge.street);
  return Math.max(...(fronts.length > 0 ? fronts : edges).map((edge) => edge.high)) + PLINTH_MIN;
}

export function roofEnvelope(
  ring: Vec2[],
  party: ReadonlySet<number>,
  shape: FacadeStyle["roofShape"],
  wallTop: number,
  eaves: number,
): RoofEnvelope {
  const outline = roofOutline(ring, party, shape);
  if (!outline)
    return {
      shape: "flat",
      eaves,
      rise: 0,
      crest: eaves,
      heightAt: (x, y) => (pointInPolygon(x, y, ring) ? wallTop : undefined),
    };
  const crest = eaves + outline.rise;
  return {
    shape,
    eaves,
    rise: outline.rise,
    inner: outline.ring,
    crest,
    heightAt: surfaceUnder(roofFaces(ring, party, outline.ring, eaves, crest)),
  };
}
