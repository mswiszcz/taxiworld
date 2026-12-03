import { pointInPolygon, type Building, type Road, type Vec2 } from "@taxiworld/shared";
import {
  SpatialGrid,
  STREET_REACH,
  cleanRing,
  dedupe,
  distanceToSegment,
  facesStreet,
  ringArea,
  signedArea,
} from "../cityMath.ts";
import { FLOOR_METRES } from "../facadeAtlas.ts";
import { facadeStyle, type FacadeStyle } from "../facades.ts";
import type { Restyle } from "../landmarks.ts";
import { roofFaces, roofOutline, surfaceUnder, type HeightOnRoof } from "./roofShape.ts";
import { gridTop, storeyGrid, type StoreyGrid } from "./storeys.ts";
import { CUT, terraceSlices, wallSamples } from "./terrace.ts";

export const MIN_BUILDING_HEIGHT = 3;
export const PARAPET_DROP = 0.6;
export const PARAPET_RISE = 0.45;
export const PLINTH_SINK = 0.3;
export const PLINTH_MIN = 0.15;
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
}

export class RoadIndex {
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

export function buildEnvelope({
  buildings,
  roads,
  heightAt,
  hidden,
  restyled,
  ceilings,
}: EnvelopeInput): CityEnvelope {
  const env: CityEnvelope = { slices: [], styles: [], tops: new Map() };
  buildings.forEach((building, index) => {
    if (hidden?.has(index)) return;
    const restyle = restyled?.get(index);
    const shaped = restyle ? { ...building, height: restyle.height } : building;
    const style = facadeStyle(shaped, restyle?.facade);
    env.styles[index] = style;
    const slices = buildingSlices(shaped, style, {
      landmark: restyle !== undefined,
      ceiling: ceilings?.get(index),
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
  roads: RoadIndex;
  heightAt: HeightAt;
}

function buildingSlices(
  building: Building,
  style: FacadeStyle,
  { landmark, ceiling, roads, heightAt }: SliceInput,
): Omit<SliceEnvelope, "id" | "building">[] {
  let ring = cleanRing(building.footprint);
  if (ring.length < 3 || ringArea(ring) < 1) return [];
  const reversed = signedArea(ring) < 0;
  if (reversed) ring = ring.reverse();
  const n = ring.length;
  const party = new Set((building.party ?? []).map((i) => (reversed ? (2 * n - 2 - i) % n : i)));
  const isStreet = (x: number, y: number) => roads.near(x, y, STREET_REACH);
  const street = ring.map((a, i) => !party.has(i) && facesStreet(a, ring[(i + 1) % n]!, isStreet));
  const pieces =
    landmark || style.kind === "civic" || style.kind === "gothic"
      ? [{ ring, edges: ring.map((_, i) => i) }]
      : terraceSlices(ring, street, heightAt);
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
  const fronts = edges.map(facadeStart);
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
