import type { Area, Building, CityData, Vec2 } from "@taxiworld/shared";
import { pointInPolygon } from "@taxiworld/shared";
import {
  FootprintIndex,
  bboxCentre,
  longestEdgeAngle,
  ringCentroid,
  signedArea,
} from "./cityMath.ts";
import { facadeStyle, type FacadeKind } from "./facades.ts";

export interface LatLon {
  lat: number;
  lon: number;
}

export interface LandmarkSpec {
  landmark: string;
  at: LatLon;
  model?: string;
  heading?: number | "footprint";
  anchor?: LatLon;
  hide?: boolean;
  centre?: boolean;
  onRoof?: boolean;
  restyle?: { facade: FacadeKind; height: number; pinnacles?: boolean; cap?: boolean };
  estate?: LatLon[];
  body?: { length: number; width: number; height: number; facade: FacadeKind };
}

export interface ModelPlacement {
  model: string;
  position: Vec2;
  base: number;
  heading: number;
}

export interface Restyle {
  facade: FacadeKind;
  height: number;
  pinnacles: boolean;
}

export interface ExtraBuilding {
  building: Building;
  facade: FacadeKind;
}

export interface ModelBox {
  min: Vec2;
  max: Vec2;
}

export interface LandmarkPlan {
  models: ModelPlacement[];
  hidden: Set<number>;
  restyled: Map<number, Restyle>;
  extras: ExtraBuilding[];
}

type PlanCity = Pick<CityData, "origin" | "landmarks" | "buildings">;

const EARTH_RADIUS = 6_371_008.8;
const DEG = Math.PI / 180;

export function projectLatLon(origin: LatLon, point: LatLon): Vec2 {
  const metresPerDegLat = EARTH_RADIUS * DEG;
  const metresPerDegLon = metresPerDegLat * Math.cos(origin.lat * DEG);
  return [(point.lon - origin.lon) * metresPerDegLon, (point.lat - origin.lat) * metresPerDegLat];
}

export function planLandmarks(
  city: PlanCity,
  specs: readonly LandmarkSpec[],
  groundAt: (x: number, y: number) => number,
  boxes: ReadonlyMap<string, ModelBox> = new Map(),
): LandmarkPlan {
  const ids = new Set(city.landmarks.map((landmark) => landmark.id));
  const index = new FootprintIndex(city.buildings.map((building) => building.footprint));
  const plan: LandmarkPlan = { models: [], hidden: new Set(), restyled: new Map(), extras: [] };
  const active = specs.filter((spec) => ids.has(spec.landmark));
  const anchorsOf = (spec: LandmarkSpec) => {
    const [ax, ay] = projectLatLon(city.origin, spec.anchor ?? spec.at);
    return index.containing(ax, ay);
  };

  for (const spec of active) {
    const [anchor] = anchorsOf(spec);
    if (anchor === undefined || !spec.restyle) continue;
    const street = groundAt(...projectLatLon(city.origin, spec.anchor ?? spec.at));
    const { facade, height, pinnacles = false, cap = false } = spec.restyle;
    const restyle = (index: number) => {
      const building = city.buildings[index]!;
      const level = street + height - building.base;
      plan.restyled.set(index, {
        facade,
        height: cap ? Math.max(ESTATE_MIN_HEIGHT, level) : Math.max(building.height, level),
        pinnacles,
      });
    };
    restyle(anchor);
    for (const member of estateMembers(city, spec.estate)) restyle(member);
  }

  const solids: Vec2[][] = [];
  for (const spec of active) {
    const anchors = anchorsOf(spec);
    const anchor = anchors[0];
    const building = anchor === undefined ? undefined : city.buildings[anchor];
    if (spec.hide) for (const hidden of anchors) plan.hidden.add(hidden);
    if (!spec.model) continue;
    const position =
      spec.centre && building
        ? bboxCentre(building.footprint)
        : projectLatLon(city.origin, spec.at);
    const heading = headingOf(spec, building);
    const roof = building ? (plan.restyled.get(anchor!)?.height ?? building.height) : 0;
    const ground = building ? building.base : groundAt(...position);
    plan.models.push({
      model: spec.model,
      position,
      base: spec.onRoof ? ground + roof : ground,
      heading,
    });
    const box = boxes.get(spec.model);
    if (box && !spec.onRoof) solids.push(boxRing(position, heading, box.min, box.max));
    if (!spec.body) continue;
    const body = bodyBehind(position, heading, box?.min[0] ?? 0, ground, spec.body);
    plan.extras.push(body);
    solids.push(body.building.footprint);
  }
  carveAround(city, solids, plan);
  return plan;
}

const MIN_CARVED_AREA = 0.5;
const MIN_PIECE_AREA = 4;

function carveAround(city: PlanCity, solids: readonly Vec2[][], plan: LandmarkPlan): void {
  city.buildings.forEach((building, index) => {
    if (plan.hidden.has(index) || plan.restyled.has(index)) return;
    const pieces = solids.reduce(
      (rings, solid) => rings.flatMap((ring) => ringMinusConvex(ring, solid)),
      [building.footprint],
    );
    const kept = pieces.reduce((sum, ring) => sum + signedArea(ring), 0);
    if (signedArea(building.footprint) - kept <= MIN_CARVED_AREA) return;
    plan.hidden.add(index);
    const facade = facadeStyle(building).kind;
    for (const footprint of pieces) {
      plan.extras.push({
        building: { height: building.height, base: building.base, footprint },
        facade,
      });
    }
  });
}

type Side = (point: Vec2) => number;

function clipRing(ring: readonly Vec2[], side: Side): Vec2[] {
  const out: Vec2[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}

function ringMinusConvex(ring: readonly Vec2[], convex: readonly Vec2[]): Vec2[][] {
  if (!boxesOverlap(ring, convex)) return [[...ring]];
  const insides: Side[] = convex.map((a, i) => {
    const b = convex[(i + 1) % convex.length]!;
    return (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  });
  return insides.flatMap((inside, i) => {
    const piece = insides.slice(0, i).reduce(
      (part, previous) => clipRing(part, previous),
      clipRing(ring, (p) => -inside(p)),
    );
    return Math.abs(signedArea(piece)) >= MIN_PIECE_AREA ? [piece] : [];
  });
}

function boxesOverlap(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  const box = (ring: readonly Vec2[]) => {
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  };
  const [ax0, ay0, ax1, ay1] = box(a);
  const [bx0, by0, bx1, by1] = box(b);
  return ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1;
}

const ESTATE_MIN_HEIGHT = 6;

function estateMembers(city: PlanCity, estate: readonly LatLon[] | undefined): number[] {
  if (!estate) return [];
  const polygon = estate.map((corner) => projectLatLon(city.origin, corner));
  return city.buildings.flatMap((building, index) => {
    if (building.height < ESTATE_MIN_HEIGHT) return [];
    const [x, y] = bboxCentre(building.footprint);
    return pointInPolygon(x, y, polygon) ? [index] : [];
  });
}

function headingOf(spec: LandmarkSpec, building: Building | undefined): number {
  if (spec.heading === "footprint") return building ? longestEdgeAngle(building.footprint) : 0;
  return (spec.heading ?? 0) * DEG;
}

function boxRing(origin: Vec2, heading: number, min: Vec2, max: Vec2): Vec2[] {
  const fx = Math.cos(heading);
  const fy = Math.sin(heading);
  const corner = (u: number, v: number): Vec2 => [
    origin[0] + u * fx - v * fy,
    origin[1] + u * fy + v * fx,
  ];
  return [
    corner(min[0], min[1]),
    corner(max[0], min[1]),
    corner(max[0], max[1]),
    corner(min[0], max[1]),
  ];
}

function bodyBehind(
  front: Vec2,
  heading: number,
  near: number,
  base: number,
  body: NonNullable<LandmarkSpec["body"]>,
): ExtraBuilding {
  const half = body.width / 2;
  const footprint = boxRing(front, heading, [near - body.length, -half], [near, half]);
  return { building: { height: body.height, base, footprint }, facade: body.facade };
}

export interface FountainSpot {
  position: Vec2;
  scale: number;
  water: Area;
}

const FOUNTAIN_MAX_AREA = 1500;
const FOUNTAIN_REFERENCE_SPAN = 14;

export function fountainSpots(areas: readonly Area[]): FountainSpot[] {
  const plazas = areas.filter((area) => area.kind === "plaza");
  return areas.flatMap((area) => {
    if (area.kind !== "water") return [];
    const size = Math.abs(signedArea(area.polygon));
    if (size > FOUNTAIN_MAX_AREA || size < 20) return [];
    const centre = ringCentroid(area.polygon);
    if (!plazas.some((plaza) => pointInPolygon(centre[0], centre[1], plaza.polygon))) return [];
    const span = Math.sqrt(size);
    const scale = Math.min(1.6, Math.max(0.6, span / FOUNTAIN_REFERENCE_SPAN));
    return [{ position: centre, scale, water: area }];
  });
}

export const LONDON_LANDMARKS: readonly LandmarkSpec[] = [
  {
    landmark: "big-ben",
    model: "elizabeth_tower",
    at: { lat: 51.50073, lon: -0.12462 },
    heading: "footprint",
    hide: true,
    centre: true,
  },
  {
    landmark: "palace-of-westminster",
    at: { lat: 51.4999, lon: -0.1247 },
    restyle: { facade: "gothic", height: 18, pinnacles: true, cap: true },
    estate: [
      { lat: 51.50094, lon: -0.12604 },
      { lat: 51.50094, lon: -0.1234 },
      { lat: 51.49782, lon: -0.12354 },
      { lat: 51.49782, lon: -0.12604 },
    ],
  },
  {
    landmark: "palace-of-westminster",
    model: "palace_spire",
    at: { lat: 51.499471, lon: -0.12475 },
    onRoof: true,
  },
  {
    landmark: "palace-of-westminster",
    model: "victoria_tower",
    at: { lat: 51.49826, lon: -0.12536 },
  },
  {
    landmark: "london-eye",
    model: "london_eye",
    at: { lat: 51.503342, lon: -0.119677 },
    heading: 172.7,
    hide: true,
  },
  {
    landmark: "london-eye",
    at: { lat: 51.503302, lon: -0.119599 },
    hide: true,
  },
  {
    landmark: "trafalgar-square",
    model: "nelsons_column",
    at: { lat: 51.50775, lon: -0.12802 },
    heading: "footprint",
    hide: true,
    centre: true,
  },
  {
    landmark: "westminster-abbey",
    at: { lat: 51.49929, lon: -0.12731 },
    restyle: { facade: "gothic", height: 26, pinnacles: true },
  },
  {
    landmark: "westminster-abbey",
    model: "abbey_west_front",
    at: { lat: 51.499467, lon: -0.128552 },
    heading: 175.3,
  },
  {
    landmark: "national-gallery",
    at: { lat: 51.5089, lon: -0.1283 },
    restyle: { facade: "civic", height: 15 },
  },
  {
    landmark: "national-gallery",
    model: "gallery_portico",
    at: { lat: 51.50855, lon: -0.128608 },
    heading: -85,
  },
  {
    landmark: "st-martin-in-the-fields",
    model: "st_martin_steeple",
    at: { lat: 51.508827, lon: -0.127033 },
    anchor: { lat: 51.50887, lon: -0.12658 },
    heading: 180,
    hide: true,
    body: { length: 23, width: 24, height: 16, facade: "civic" },
  },
  {
    landmark: "cleopatra-s-needle",
    model: "cleopatras_needle",
    at: { lat: 51.508515, lon: -0.120316 },
    heading: "footprint",
    hide: true,
    centre: true,
  },
];

export function landmarkModelNames(specs: readonly LandmarkSpec[]): string[] {
  return [...new Set(specs.flatMap((spec) => (spec.model ? [spec.model] : [])))];
}

export function roofline(ring: readonly Vec2[], spacing: number): Vec2[] {
  const points: Vec2[] = [];
  let carry = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = carry;
    while (s < length) {
      const t = s / length;
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      s += spacing;
    }
    carry = s - length;
  }
  return points;
}
