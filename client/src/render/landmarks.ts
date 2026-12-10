import type { Area, Building, CityData, LatLon, Vec2 } from "@taxiworld/shared";
import {
  DISTRICT_BBOXES,
  LANDMARK_SOLIDS,
  pointInPolygon,
  projectLatLon,
  type DistrictId,
} from "@taxiworld/shared";
import {
  FootprintIndex,
  bboxCentre,
  closestPointOnSegment,
  cumulativeLengths,
  direction,
  longestEdgeAngle,
  pointAlong,
  ringCentroid,
  signedArea,
} from "./cityMath.ts";
import type { FacadeKind } from "./facades.ts";

export interface LandmarkSpec {
  landmark: string;
  at: LatLon;
  model?: string;
  heading?: number | "footprint";
  anchor?: LatLon;
  hide?: boolean;
  centre?: boolean;
  onRoof?: boolean;
  cutout?: { min: Vec2; max: Vec2 };
  restyle?: {
    facade: FacadeKind;
    height: number;
    pinnacles?: boolean;
    turrets?: boolean;
    cap?: boolean;
  };
  estate?: LatLon[];
}

export interface LandmarkCutout {
  origin: Vec2;
  fx: number;
  fy: number;
  min: Vec2;
  max: Vec2;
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
  turrets: boolean;
}

export interface LandmarkPlan {
  models: ModelPlacement[];
  hidden: Set<number>;
  restyled: Map<number, Restyle>;
  cutouts: LandmarkCutout[];
}

type PlanCity = Pick<CityData, "origin" | "landmarks" | "buildings">;

const DEG = Math.PI / 180;

export function planLandmarks(
  city: PlanCity,
  specs: readonly LandmarkSpec[],
  groundAt: (x: number, y: number) => number,
): LandmarkPlan {
  const ids = new Set(city.landmarks.map((landmark) => landmark.id));
  const index = new FootprintIndex(city.buildings.map((building) => building.footprint));
  const plan: LandmarkPlan = { models: [], hidden: new Set(), restyled: new Map(), cutouts: [] };
  const anchorsOf = (spec: LandmarkSpec) => {
    const [ax, ay] = projectLatLon(city.origin, spec.anchor ?? spec.at);
    return index.containing(ax, ay);
  };
  for (const spec of specs) if (anchorsOf(spec).length > 0) ids.add(spec.landmark);
  const active = specs.filter((spec) => ids.has(spec.landmark));

  for (const spec of active) {
    const [anchor] = anchorsOf(spec);
    if (!spec.restyle) continue;
    const targets = new Set<number>();
    if (anchor !== undefined) targets.add(anchor);
    for (const member of estateMembers(city, spec.estate)) targets.add(member);
    city.buildings.forEach((b, i) => {
      if (b.landmark === spec.landmark) targets.add(i);
    });
    if (targets.size === 0) continue;
    const street = groundAt(...projectLatLon(city.origin, spec.anchor ?? spec.at));
    const { facade, height, pinnacles = false, turrets = false, cap = false } = spec.restyle;
    const restyle = (index: number) => {
      const building = city.buildings[index]!;
      const level = street + height - building.base;
      plan.restyled.set(index, {
        facade,
        height: cap ? Math.max(ESTATE_MIN_HEIGHT, level) : Math.max(building.height, level),
        pinnacles,
        turrets,
      });
    };
    for (const index of targets) restyle(index);
  }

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
    if (spec.cutout) {
      const origin = projectLatLon(city.origin, spec.at);
      plan.cutouts.push({
        origin,
        fx: Math.cos(heading),
        fy: Math.sin(heading),
        min: spec.cutout.min,
        max: spec.cutout.max,
      });
    }
    plan.models.push({
      model: spec.model,
      position,
      base: spec.onRoof ? ground + roof : ground,
      heading,
    });
  }
  return plan;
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

export interface FountainSpot {
  position: Vec2;
  scale: number;
  water: Area;
}

const FOUNTAIN_MAX_AREA = 1500;
const FOUNTAIN_REFERENCE_SPAN = 14;

function borderedByPlaza(ring: readonly Vec2[], centre: Vec2, plazas: readonly Area[]): boolean {
  if (plazas.some((plaza) => pointInPolygon(centre[0], centre[1], plaza.polygon))) return true;
  let hits = 0;
  for (const [x, y] of ring) {
    const dx = x - centre[0];
    const dy = y - centre[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const ox = x + (dx / len) * 0.8;
    const oy = y + (dy / len) * 0.8;
    if (plazas.some((plaza) => pointInPolygon(ox, oy, plaza.polygon))) hits++;
  }
  return ring.length > 0 && hits * 2 >= ring.length;
}

export function fountainSpots(areas: readonly Area[]): FountainSpot[] {
  const plazas = areas.filter((area) => area.kind === "plaza");
  return areas.flatMap((area) => {
    if (area.kind !== "water") return [];
    const size = Math.abs(signedArea(area.polygon));
    if (size > FOUNTAIN_MAX_AREA || size < 20) return [];
    const centre = ringCentroid(area.polygon);
    if (!borderedByPlaza(area.polygon, centre, plazas)) return [];
    const span = Math.sqrt(size);
    const scale = Math.min(1.6, Math.max(0.6, span / FOUNTAIN_REFERENCE_SPAN));
    return [{ position: centre, scale, water: area }];
  });
}

function solidSpec(model: string): LandmarkSpec {
  const { landmark, at, heading } = LANDMARK_SOLIDS.find((solid) => solid.model === model)!;
  return { landmark, model, at, heading, hide: true };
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
    restyle: { facade: "gothic", height: 18, pinnacles: true, turrets: true, cap: true },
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
    restyle: { facade: "gothic_pale", height: 26, pinnacles: true },
  },
  solidSpec("abbey_west_front"),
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
    cutout: { min: [-7.8, -19.2], max: [3.2, 19.2] },
  },
  solidSpec("st_martin_steeple"),
  {
    landmark: "st-martin-in-the-fields",
    at: { lat: 51.50887, lon: -0.12658 },
    hide: true,
  },
  {
    landmark: "st-martin-in-the-fields",
    at: { lat: 51.50904, lon: -0.126734 },
    restyle: { facade: "civic", height: 16 },
  },
  {
    landmark: "cleopatra-s-needle",
    model: "cleopatras_needle",
    at: { lat: 51.508515, lon: -0.120316 },
    heading: "footprint",
    hide: true,
    centre: true,
  },
  {
    landmark: "victoria-memorial",
    model: "victoria_memorial",
    at: { lat: 51.50184, lon: -0.140586 },
    heading: 22,
    hide: true,
    centre: true,
  },
  {
    landmark: "bfi-imax",
    model: "bfi_imax",
    at: { lat: 51.504821, lon: -0.113628 },
    heading: 0,
    hide: true,
    centre: true,
  },
  {
    landmark: "piccadilly-circus",
    model: "eros_fountain",
    at: { lat: 51.50992, lon: -0.134082 },
    heading: -30,
  },
  {
    landmark: "chinatown",
    model: "chinatown_gate",
    at: { lat: 51.511452, lon: -0.131995 },
    heading: 30.9,
  },
  {
    landmark: "chinatown",
    model: "chinatown_gate",
    at: { lat: 51.512102, lon: -0.130217 },
    heading: 30.0,
  },
  {
    landmark: "horse-guards",
    model: "horse_guards_cupola",
    at: { lat: 51.504778, lon: -0.127225 },
    heading: -168.7,
    cutout: { min: [-6.0, -9.0], max: [6.0, 9.0] },
  },
  {
    landmark: "horse-guards",
    at: { lat: 51.504997, lon: -0.12713 },
    restyle: { facade: "civic", height: 18 },
  },
  {
    landmark: "horse-guards",
    at: { lat: 51.50456, lon: -0.126978 },
    restyle: { facade: "civic", height: 18 },
  },
];

export function landmarkModelNames(specs: readonly LandmarkSpec[]): string[] {
  return [...new Set(specs.flatMap((spec) => (spec.model ? [spec.model] : [])))];
}

const DISTRICT_LAT_MARGIN = 0.0022;
const DISTRICT_LON_MARGIN = 0.0034;

export function districtLandmarkModelNames(
  specs: readonly LandmarkSpec[],
  district: DistrictId,
): string[] {
  const bbox = DISTRICT_BBOXES[district];
  const south = bbox.south - DISTRICT_LAT_MARGIN;
  const north = bbox.north + DISTRICT_LAT_MARGIN;
  const west = bbox.west - DISTRICT_LON_MARGIN;
  const east = bbox.east + DISTRICT_LON_MARGIN;
  return [
    ...new Set(
      specs.flatMap((spec) =>
        spec.model &&
        spec.at.lat >= south &&
        spec.at.lat <= north &&
        spec.at.lon >= west &&
        spec.at.lon <= east
          ? [spec.model]
          : [],
      ),
    ),
  ];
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

const RIVER_REACH = 60;
const RIVER_FACING = 0.5;
const RIVER_GAP = 6;
const RIVER_MIN_RUN = 8;

function nearestOnRing(point: Vec2, ring: readonly Vec2[]): Vec2 {
  let best: Vec2 = ring[0]!;
  let bestDistance = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const candidate = closestPointOnSegment(
      point[0],
      point[1],
      ring[i]!,
      ring[(i + 1) % ring.length]!,
    );
    const distance = Math.hypot(candidate[0] - point[0], candidate[1] - point[1]);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function facesRiver(a: Vec2, b: Vec2, river: readonly Vec2[], turn: number): boolean {
  const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const shore = nearestOnRing(mid, river);
  const [ox, oy] = [shore[0] - mid[0], shore[1] - mid[1]];
  const reach = Math.hypot(ox, oy);
  const [dx, dy] = direction(a, b);
  return reach <= RIVER_REACH && (ox * dy - oy * dx) * turn >= RIVER_FACING * reach;
}

function stretches(flags: readonly boolean[], value: boolean): number[][] {
  const start = flags.indexOf(!value);
  if (start < 0) return [flags.map((_, i) => i)];
  const result: number[][] = [];
  for (let k = 1; k <= flags.length; k++) {
    const i = (start + k) % flags.length;
    if (flags[i] !== value) continue;
    if (flags[(i + flags.length - 1) % flags.length] !== value) result.push([]);
    result.at(-1)!.push(i);
  }
  return result;
}

function facingRuns(ring: readonly Vec2[], river: readonly Vec2[]): Vec2[][] {
  const turn = Math.sign(signedArea(ring));
  const end = (i: number) => ring[(i + 1) % ring.length]!;
  const edgeLength = (i: number) => Math.hypot(end(i)[0] - ring[i]![0], end(i)[1] - ring[i]![1]);
  const facing = ring.map((a, i) => facesRiver(a, end(i), river, turn));
  if (!facing.includes(true)) return [];
  for (const gap of stretches(facing, false)) {
    if (gap.reduce((sum, i) => sum + edgeLength(i), 0) < RIVER_GAP)
      for (const i of gap) facing[i] = true;
  }
  return stretches(facing, true).flatMap((edges) => {
    const run = [ring[edges[0]!]!, ...edges.map(end)];
    return cumulativeLengths(run).at(-1)! >= RIVER_MIN_RUN ? [run] : [];
  });
}

export function riverFront(ring: readonly Vec2[], river: readonly Vec2[], spacing: number): Vec2[] {
  if (river.length < 3) return [];
  return facingRuns(ring, river).flatMap((run) => {
    const lengths = cumulativeLengths(run);
    const length = lengths.at(-1)!;
    const count = Math.floor(length / spacing) + 1;
    const start = (length - (count - 1) * spacing) / 2;
    return Array.from({ length: count }, (_, k) => pointAlong(run, lengths, start + k * spacing));
  });
}
