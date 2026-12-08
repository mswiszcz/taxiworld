import {
  SMASHABLE_RADIUS,
  drivableJunctionKeepouts,
  pointInPolygon,
  type Area,
  type Landmark,
  type Prop,
  type RampProp,
  type Road,
  type SmashableKind,
  type SmashableProp,
  type Vec2,
} from "@taxiworld/shared";
import { closestPointOnSegment, round1, signedArea } from "./geometry.ts";
import { hashUnit } from "./hash.ts";
import {
  CLEARANCE,
  LANDING,
  LANDMARK_PROP_DISTANCE,
  RUN_UP,
  propReach,
  rampSamples,
} from "./validate.ts";

export interface Sourced<T> {
  item: T;
  osmId: number;
}

export interface PropSite {
  roads: Sourced<Road>[];
  areas: Sourced<Area>[];
  landmarks: Landmark[];
  spawnPoints: Vec2[];
  isClear: (point: Vec2, radius: number) => boolean;
}

const MAX_AREA_RAMPS = 26;
const MAX_KICKERS = 14;
const RAMP_SPACING = 40;
const KICKER_SPACING = 150;
const MIN_RAMP_AREA = 1500;
const LARGE_AREA = 20_000;
const MIN_KICKER_SEGMENT = 80;
export const JUNCTION_CLEARANCE = 30;
const MIN_STALL_PLAZA = 600;
const STALL_SPACING = 9;
const STALL_SHARE = 0.35;
const STALLS_PER_PLAZA = 12;
const PEDESTRIAN_BIN_SPACING = 20;
const ROAD_BIN_SPACING = 80;
const BOLLARD_GAP = 1.6;
const BIN_KERB = 0.8;
const BOLLARD_STEP = 0.5;
const BOLLARD_REACH = 12;
const MAX_SMASHABLES = 400;
const SMASHABLE_SPACING = 1.2;

const distance = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const offset = (p: Vec2, angle: number, along: number, left = 0): Vec2 => [
  p[0] + along * Math.cos(angle) - left * Math.sin(angle),
  p[1] + along * Math.sin(angle) + left * Math.cos(angle),
];
const roundVec = (p: Vec2): Vec2 => [round1(p[0]), round1(p[1])];
const roundAngle = (a: number): number => Math.round(a * 1000) / 1000;

function centroid(polygon: Vec2[]): Vec2 {
  const area = signedArea(polygon);
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i]!;
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    const cross = ax * by - bx * ay;
    cx += (ax + bx) * cross;
    cy += (ay + by) * cross;
  }
  return [cx / (6 * area), cy / (6 * area)];
}

export function longestAxis(polygon: Vec2[]): { angle: number; extent: number } {
  const span = (angle: number): number => {
    const along = polygon.map(([x, y]) => x * Math.cos(angle) + y * Math.sin(angle));
    return Math.max(...along) - Math.min(...along);
  };
  let best = { angle: 0, width: Infinity };
  for (let step = 0; step < 36; step++) {
    const angle = (step * Math.PI) / 36;
    const width = span(angle + Math.PI / 2);
    if (width < best.width - 1e-9) best = { angle, width };
  }
  return { angle: best.angle, extent: span(best.angle) };
}

export function keepsDistance(
  site: Pick<PropSite, "landmarks" | "spawnPoints">,
  prop: Prop,
): boolean {
  const reach = propReach(prop);
  return (
    site.landmarks.every(
      (l) => distance(l.position, prop.position) >= LANDMARK_PROP_DISTANCE + reach,
    ) && site.spawnPoints.every((s) => distance(s, prop.position) >= CLEARANCE + reach)
  );
}

function rampFits(site: PropSite, ramp: RampProp): boolean {
  if (!keepsDistance(site, ramp)) return false;
  if (!rampSamples(ramp).every((p) => site.isClear(p, 0.5))) return false;
  const half = ramp.length / 2;
  const lane = ramp.width / 2;
  for (let d = 0; d <= RUN_UP; d += 2) {
    if (!site.isClear(offset(ramp.position, ramp.heading, -half - d), lane)) return false;
  }
  for (let d = 0; d <= LANDING; d += 2) {
    if (!site.isClear(offset(ramp.position, ramp.heading, half + d), lane)) return false;
  }
  return true;
}

function areaRamps(site: PropSite, { item: area, osmId }: Sourced<Area>): RampProp[] {
  const size = Math.abs(signedArea(area.polygon));
  if ((area.kind !== "park" && area.kind !== "plaza") || size < MIN_RAMP_AREA) return [];
  const { angle, extent } = longestAxis(area.polygon);
  const centre = centroid(area.polygon);
  const flip = hashUnit(osmId, 1) < 0.5 ? 0 : Math.PI;
  const length = round1(8 + 4 * hashUnit(osmId, 2));
  const dims = {
    length,
    width: round1(6 + 2 * hashUnit(osmId, 3)),
    height: round1(length * (0.2 + 0.08 * hashUnit(osmId, 4))),
  };
  const wanted = size >= LARGE_AREA ? 2 : 1;
  const found: RampProp[] = [];
  const shifts = [0];
  for (let s = 6; s <= extent / 2; s += 6) shifts.push(s, -s);
  for (const turn of [flip, flip + Math.PI]) {
    for (const lateral of [0, 12, -12]) {
      for (const shift of shifts) {
        const position = roundVec(offset(centre, angle, shift, lateral));
        if (!pointInPolygon(position[0], position[1], area.polygon)) continue;
        const ramp: RampProp = {
          kind: "ramp",
          position,
          heading: roundAngle(angle + turn),
          ...dims,
        };
        if (found.some((r) => distance(r.position, position) < 60)) continue;
        if (!rampFits(site, ramp)) continue;
        found.push(ramp);
        if (found.length >= wanted) return found;
      }
    }
  }
  return found;
}

function kickerRamps(
  site: PropSite,
  ends: Vec2[],
  { item: road, osmId }: Sourced<Road>,
): RampProp[] {
  if ((road.kind !== "major" && road.kind !== "minor") || road.bridge) return [];
  const width = round1(Math.min(4, road.width / 2 - 0.5));
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1]!;
    const b = road.points[i]!;
    const length = distance(a, b);
    if (length < MIN_KICKER_SEGMENT) continue;
    const forward = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const heading = hashUnit(osmId, 10 + i) < 0.5 ? forward : forward + Math.PI;
    const shifts = [0];
    for (let s = 4; s < length / 2 - JUNCTION_CLEARANCE; s += 4) shifts.push(s, -s);
    for (const shift of shifts) {
      const centre = offset(a, forward, length / 2 + shift);
      const ramp: RampProp = {
        kind: "ramp",
        position: roundVec(offset(centre, heading, 0, road.width / 4)),
        heading: roundAngle(Math.atan2(Math.sin(heading), Math.cos(heading))),
        length: 6,
        width,
        height: round1(1.2 + 0.4 * hashUnit(osmId, 20 + i)),
      };
      if (ends.some((e) => distance(e, ramp.position) < JUNCTION_CLEARANCE)) continue;
      if (rampFits(site, ramp)) return [ramp];
    }
  }
  return [];
}

interface Candidate<T> {
  prop: T;
  rank: number;
}

const byRank = <T extends Prop>(a: Candidate<T>, b: Candidate<T>): number =>
  a.rank - b.rank ||
  a.prop.position[0] - b.prop.position[0] ||
  a.prop.position[1] - b.prop.position[1];

function selectRamps(site: PropSite): RampProp[] {
  const areaCandidates = site.areas.flatMap((area) =>
    areaRamps(site, area).map((prop) => ({ prop, rank: hashUnit(area.osmId, 5) })),
  );
  const ends = site.roads.flatMap(({ item }) => [
    item.points[0]!,
    item.points[item.points.length - 1]!,
  ]);
  const kickerCandidates = site.roads.flatMap((road) =>
    kickerRamps(site, ends, road).map((prop) => ({ prop, rank: hashUnit(road.osmId, 6) })),
  );
  const chosen: RampProp[] = [];
  const spaced = (ramp: RampProp, gap: number, among: RampProp[]): boolean =>
    among.every((r) => distance(r.position, ramp.position) >= gap);
  for (const { prop } of areaCandidates.sort(byRank)) {
    if (chosen.length < MAX_AREA_RAMPS && spaced(prop, RAMP_SPACING, chosen)) chosen.push(prop);
  }
  const kickers: RampProp[] = [];
  for (const { prop } of kickerCandidates.sort(byRank)) {
    if (kickers.length >= MAX_KICKERS) break;
    if (spaced(prop, RAMP_SPACING, chosen) && spaced(prop, KICKER_SPACING, kickers)) {
      chosen.push(prop);
      kickers.push(prop);
    }
  }
  return chosen;
}

export function alongRoad(
  points: Vec2[],
  spacing: number,
  visit: (point: Vec2, angle: number, index: number) => void,
): void {
  let next = spacing / 2;
  let travelled = 0;
  let index = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = distance(a, b);
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    while (next <= travelled + length) {
      visit(offset(a, angle, next - travelled), angle, index++);
      next += spacing;
    }
    travelled += length;
  }
}

function onCarriageway(roads: readonly Sourced<Road>[], point: Vec2, radius: number): boolean {
  return roads.some(
    ({ item: road }) =>
      road.kind !== "pedestrian" &&
      !road.bridge &&
      road.points.some(
        (b, i) =>
          i > 0 &&
          distance(point, closestPointOnSegment(point, road.points[i - 1]!, b)) <
            road.width / 2 + radius,
      ),
  );
}

function smashableCandidates(site: PropSite): Candidate<SmashableProp>[] {
  const candidates: Candidate<SmashableProp>[] = [];
  const add = (kind: SmashableKind, position: Vec2, heading: number, rank: number): void => {
    candidates.push({
      prop: { kind, position: roundVec(position), heading: roundAngle(heading) },
      rank,
    });
  };

  for (const { item: area, osmId } of site.areas) {
    if (area.kind !== "plaza" || Math.abs(signedArea(area.polygon)) < MIN_STALL_PLAZA) continue;
    const { angle, extent } = longestAxis(area.polygon);
    const centre = centroid(area.polygon);
    let placed = 0;
    let k = 0;
    for (let u = -extent / 2; u <= extent / 2; u += STALL_SPACING) {
      for (let v = -extent / 2; v <= extent / 2; v += STALL_SPACING) {
        const point = offset(centre, angle, u, v);
        k++;
        if (placed >= STALLS_PER_PLAZA || hashUnit(osmId, 100 + k) >= STALL_SHARE) continue;
        if (!pointInPolygon(point[0], point[1], area.polygon)) continue;
        add("stall", point, angle, hashUnit(osmId, 1000 + k));
        placed++;
      }
    }
  }

  for (const { item: road, osmId } of site.roads) {
    if (road.bridge) continue;
    if (road.kind === "pedestrian") {
      alongRoad(road.points, PEDESTRIAN_BIN_SPACING, (point, angle, i) => {
        const side = i % 2 === 0 ? 1 : -1;
        add(
          "bin",
          offset(point, angle, 0, side * (road.width / 2 - 0.6)),
          angle,
          hashUnit(osmId, 200 + i),
        );
      });
      const ends: [Vec2, Vec2][] = [
        [road.points[0]!, road.points[1]!],
        [road.points[road.points.length - 1]!, road.points[road.points.length - 2]!],
      ];
      ends.forEach(([end, toward], e) => {
        const angle = Math.atan2(toward[1] - end[1], toward[0] - end[0]);
        for (let along = 1; along <= BOLLARD_REACH; along += BOLLARD_STEP) {
          const row = [-BOLLARD_GAP, 0, BOLLARD_GAP].map((lateral) =>
            offset(end, angle, along, lateral),
          );
          if (row.some((point) => onCarriageway(site.roads, point, SMASHABLE_RADIUS.bollard))) {
            continue;
          }
          for (const point of row) add("bollard", point, angle, hashUnit(osmId, 300 + e));
          break;
        }
      });
    } else if (road.kind === "major" || road.kind === "minor") {
      alongRoad(road.points, ROAD_BIN_SPACING, (point, angle, i) => {
        const kerb = road.width / 2 + BIN_KERB;
        add("bin", offset(point, angle, 0, kerb), angle, hashUnit(osmId, 400 + i));
      });
    }
  }
  return candidates;
}

function selectSmashables(site: PropSite, ramps: RampProp[]): SmashableProp[] {
  const chosen: SmashableProp[] = [];
  const junctionKeepouts = drivableJunctionKeepouts(site.roads.map((r) => r.item));
  for (const { prop } of smashableCandidates(site).sort(byRank)) {
    if (chosen.length >= MAX_SMASHABLES) break;
    const radius = SMASHABLE_RADIUS[prop.kind];
    if (
      junctionKeepouts.some(
        ([kx, ky, kr]) => Math.hypot(prop.position[0] - kx, prop.position[1] - ky) < kr,
      )
    ) {
      continue;
    }
    if (chosen.some((c) => distance(c.position, prop.position) < SMASHABLE_SPACING + radius))
      continue;
    if (ramps.some((r) => distance(r.position, prop.position) < propReach(r) + radius + 2))
      continue;
    if (!keepsDistance(site, prop) || !site.isClear(prop.position, radius + 0.3)) continue;
    if (onCarriageway(site.roads, prop.position, radius)) continue;
    chosen.push(prop);
  }
  return chosen;
}

const byPosition = (a: Prop, b: Prop): number =>
  a.position[0] - b.position[0] || a.position[1] - b.position[1];

export function generateProps(site: PropSite): Prop[] {
  const ramps = selectRamps(site).sort(byPosition);
  return [...ramps, ...selectSmashables(site, ramps).sort(byPosition)];
}
