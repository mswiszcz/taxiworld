import {
  DEEP_WATER_M2,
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
  LANDMARK_PROP_DISTANCE,
  createSegmentGrid,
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
  heightAt?: (x: number, y: number) => number;
  isAirClear?: (point: Vec2, radius: number) => boolean;
}

const MAX_AREA_RAMPS = 46;
const MAX_KICKERS = 36;
const RAMP_SPACING = 38;
const KICKER_SPACING = 85;
const BUMP_AREA_SPACING = 35;
const MIN_RAMP_AREA = 900;
const MEDIUM_AREA = 5_000;
const LARGE_AREA = 15_000;
const MIN_BUMP_SEGMENT = 45;
const MIN_FOUNTAIN_AREA = 15;
export const JUNCTION_CLEARANCE = 30;
const BUMP_END_CLEARANCE = 22;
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

interface Scored<T> {
  prop: T;
  score: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface RoadIndex {
  roadHitAt: (point: Vec2, pad: number) => { road: Road; angle: number } | null;
}

function createDrivableRoadIndex(roads: readonly Road[]): RoadIndex {
  const sorted = [...roads].sort((a, b) => {
    const pa = a.points[0]!;
    const pb = b.points[0]!;
    return pa[0] - pb[0] || pa[1] - pb[1] || a.width - b.width;
  });
  const near = createSegmentGrid(sorted, (road) => road.width / 2 + 4);
  return {
    roadHitAt: (point, pad) => {
      for (const { a, b, road } of near(point)) {
        if (distance(point, closestPointOnSegment(point, a, b)) < road.width / 2 + pad) {
          return { road, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
        }
      }
      return null;
    },
  };
}

function isLineClear(
  start: Vec2,
  heading: number,
  from: number,
  to: number,
  step: number,
  radius: number,
  check: (point: Vec2, radius: number) => boolean,
): boolean {
  for (let d = from; d <= to; d += step) {
    if (!check(offset(start, heading, d), radius)) return false;
  }
  return true;
}

function fountainRamps(
  site: PropSite,
  heightAt: (x: number, y: number) => number,
  isAirClear: (point: Vec2, radius: number) => boolean,
  roadIndex: RoadIndex,
): Scored<RampProp>[] {
  const hosts = site.areas.filter(({ item }) => item.kind === "park" || item.kind === "plaza");
  const results: Scored<RampProp>[] = [];

  for (const { item: area } of site.areas) {
    if (area.kind !== "water") continue;
    const size = Math.abs(signedArea(area.polygon));
    if (size < MIN_FOUNTAIN_AREA || size >= DEEP_WATER_M2) continue;

    const xs = area.polygon.map((p) => p[0]);
    const ys = area.polygon.map((p) => p[1]);
    const wc: Vec2 = [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
    ];
    let best: Scored<RampProp> | undefined;

    for (let k = 0; k < 16; k++) {
      const heading = roundAngle((k * Math.PI) / 8);
      let dEnter = 0;
      let dExit = 0;
      for (let d = -1; d >= -40; d--) {
        if (pointInPolygon(...offset(wc, heading, d), area.polygon)) dEnter = d;
        else if (dEnter < 0) break;
      }
      for (let d = 1; d <= 40; d++) {
        if (pointInPolygon(...offset(wc, heading, d), area.polygon)) dExit = d;
        else if (dExit > 0) break;
      }
      const span = dExit - dEnter;
      if (span < 4 || span > 32) continue;

      for (const gap of [2.5, 4.5]) {
        const length = round1(clamp(7.5 + span * 0.14, 8.5, 11.5));
        const width = 6.5;
        const height = round1(clamp(length * 0.25, 2.1, 2.9));
        const position = roundVec(offset(wc, heading, dEnter - gap - length / 2));
        const host = hosts.find(({ item }) =>
          pointInPolygon(position[0], position[1], item.polygon),
        );
        if (!host) continue;

        const ramp: RampProp = {
          kind: "ramp",
          style: host.item.kind as "park" | "plaza",
          position,
          heading,
          length,
          width,
          height,
        };
        if (!keepsDistance(site, ramp)) continue;
        const samples = rampSamples(ramp);
        if (
          !samples.every(
            (p) =>
              pointInPolygon(p[0], p[1], host.item.polygon) &&
              !roadIndex.roadHitAt(p, 0.5) &&
              site.isClear(p, 0.5),
          )
        ) {
          continue;
        }
        if (
          !isLineClear(position, heading, -length / 2 - 28, -length / 2, 2, width / 2, site.isClear)
        ) {
          continue;
        }
        if (
          !isLineClear(
            position,
            heading,
            length / 2,
            length / 2 + gap + span + 2,
            2,
            width / 2,
            isAirClear,
          )
        ) {
          continue;
        }
        if (
          !isLineClear(
            position,
            heading,
            length / 2 + gap + span + 2,
            length / 2 + gap + span + 16,
            2,
            width / 2,
            site.isClear,
          )
        ) {
          continue;
        }

        const lip = offset(position, heading, length / 2);
        const drop = heightAt(...lip) - heightAt(...offset(lip, heading, gap + span + 8));
        if (drop < -2.0) continue;
        const score = 120 + span * 1.5 + drop * 12;
        if (!best || score > best.score) best = { prop: ramp, score };
      }
    }
    if (best) results.push(best);
  }

  return results;
}

function areaRamps(
  site: PropSite,
  heightAt: (x: number, y: number) => number,
  roadIndex: RoadIndex,
  { item: area }: Sourced<Area>,
): Scored<RampProp>[] {
  const size = Math.abs(signedArea(area.polygon));
  if ((area.kind !== "park" && area.kind !== "plaza") || size < MIN_RAMP_AREA) return [];
  const style = area.kind;
  const xs = area.polygon.map((p) => p[0]);
  const ys = area.polygon.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const step = size >= LARGE_AREA ? 16 : 10;
  const { angle: axisAngle } = longestAxis(area.polygon);
  const baseAngles = [
    ...Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4),
    axisAngle,
    axisAngle + Math.PI,
  ];
  const candidates: Scored<RampProp>[] = [];

  for (let x = minX + 5; x <= maxX - 5; x += step) {
    for (let y = minY + 5; y <= maxY - 5; y += step) {
      if (!pointInPolygon(x, y, area.polygon)) continue;
      const gx = (heightAt(x + 8, y) - heightAt(x - 8, y)) / 16;
      const gy = (heightAt(x, y + 8) - heightAt(x, y - 8)) / 16;
      const angles = Math.hypot(gx, gy) > 0.01 ? [...baseAngles, Math.atan2(-gy, -gx)] : baseAngles;
      const position = roundVec([x, y]);

      for (const rawAng of angles) {
        const heading = roundAngle(Math.atan2(Math.sin(rawAng), Math.cos(rawAng)));
        const lipProbe = offset(position, heading, 5);
        const drop35 = heightAt(...lipProbe) - heightAt(...offset(lipProbe, heading, 35));
        const drop20 = heightAt(...lipProbe) - heightAt(...offset(lipProbe, heading, 20));
        if (drop35 < -0.5 || drop20 < -0.3) continue;

        const length = drop35 >= 3 ? 11 : 10;
        const width = 6.8;
        const height = round1(length * 0.24);
        const ramp: RampProp = { kind: "ramp", style, position, heading, length, width, height };
        if (!keepsDistance(site, ramp)) continue;

        const samples = rampSamples(ramp);
        if (
          !samples.every(
            (p) =>
              pointInPolygon(p[0], p[1], area.polygon) &&
              !roadIndex.roadHitAt(p, 0.5) &&
              site.isClear(p, 0.5),
          )
        ) {
          continue;
        }
        if (!isLineClear(position, heading, -length / 2 - 36, -length / 2, 3, 2.8, site.isClear)) {
          continue;
        }
        if (!isLineClear(position, heading, length / 2, length / 2 + 24, 3, 2.8, site.isClear)) {
          continue;
        }

        const lip = offset(position, heading, length / 2);
        let crossRoad: Road | null = null;
        for (let d = 6; d <= 24; d += 2) {
          const hit = roadIndex.roadHitAt(offset(lip, heading, d), 0);
          if (hit && Math.abs(Math.sin(heading - hit.angle)) >= 0.55) {
            crossRoad = hit.road;
            break;
          }
        }
        let enterRoad: Road | null = null;
        for (let d = 4; d <= 36; d += 4) {
          const hit = roadIndex.roadHitAt(offset(position, heading, -length / 2 - d), 3);
          if (hit) {
            enterRoad = hit.road;
            break;
          }
        }
        let exitRoad: Road | null = null;
        if (enterRoad) {
          for (let d = 14; d <= 44; d += 4) {
            const hit = roadIndex.roadHitAt(offset(lip, heading, d), 3);
            if (hit && hit.road !== enterRoad) {
              exitRoad = hit.road;
              break;
            }
          }
        }

        let score = 0;
        if (crossRoad) score += crossRoad.kind === "major" ? 85 : 60;
        if (enterRoad && exitRoad) score += 65;
        if (drop35 >= 0.9) {
          const runDrop = Math.max(
            0,
            heightAt(...offset(position, heading, -length / 2 - 25)) -
              heightAt(...offset(position, heading, -length / 2)),
          );
          score += drop35 * 18 + runDrop * 6;
        }
        if (score < 16) continue;
        candidates.push({ prop: ramp, score });
      }
    }
  }

  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      a.prop.position[0] - b.prop.position[0] ||
      a.prop.position[1] - b.prop.position[1] ||
      a.prop.heading - b.prop.heading,
  );
  const wanted = size >= LARGE_AREA ? 3 : size >= MEDIUM_AREA ? 2 : 1;
  const picked: Scored<RampProp>[] = [];
  for (const cand of candidates) {
    if (picked.length >= wanted) break;
    if (picked.every((p) => distance(p.prop.position, cand.prop.position) >= 45)) picked.push(cand);
  }
  return picked;
}

function speedBumps(
  site: PropSite,
  heightAt: (x: number, y: number) => number,
  ends: Vec2[],
  junctionKeepouts: readonly [number, number, number][],
  { item: road }: Sourced<Road>,
): Scored<RampProp>[] {
  if ((road.kind !== "major" && road.kind !== "minor") || road.bridge) return [];
  const width = round1(clamp(road.width - 1.0, 3.5, 11));
  const lane = Math.min(width / 2, 2.5);
  const found: Scored<RampProp>[] = [];
  let travelled = 0;

  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1]!;
    const b = road.points[i]!;
    const segLen = distance(a, b);
    const segStart = travelled;
    travelled += segLen;
    if (segLen < MIN_BUMP_SEGMENT) continue;

    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const heading = roundAngle(Math.atan2(Math.sin(ang), Math.cos(ang)));
    const ha = heightAt(...a);
    const hb = heightAt(...b);
    const grade = Math.abs(ha - hb) / segLen;
    const downFromA = ha > hb;

    const cands: { posAlong: number; score: number; downhillDrop: number }[] = [];
    if (segLen >= 50 && grade >= 0.03) {
      const posAlong = downFromA
        ? clamp(segLen * 0.35, 20, segLen - 30)
        : clamp(segLen * 0.65, 30, segLen - 20);
      const pt = offset(a, ang, posAlong);
      const downAng = downFromA ? ang : ang + Math.PI;
      const drop35 = heightAt(...pt) - heightAt(...offset(pt, downAng, 35));
      if (drop35 >= 1.0) {
        cands.push({
          posAlong,
          score: 60 + drop35 * 20 + (road.kind === "major" ? 30 : 0) + road.width * 2,
          downhillDrop: drop35,
        });
      }
    }
    for (const cs of road.crossings ?? []) {
      const localS = cs - segStart;
      if (localS < 18 || localS > segLen - 18) continue;
      for (const delta of [-9, 9]) {
        const posAlong = localS + delta;
        if (posAlong < 18 || posAlong > segLen - 18) continue;
        cands.push({
          posAlong,
          score: 55 + (road.kind === "major" ? 30 : 0) + road.width * 2,
          downhillDrop: 0,
        });
      }
    }
    if (road.kind === "major" && segLen >= 55) {
      const base = 50 + Math.min(30, segLen * 0.15) + road.width * 2;
      cands.push({ posAlong: segLen / 2, score: base, downhillDrop: 0 });
      if (segLen >= 130) {
        cands.push({ posAlong: segLen / 2 - 35, score: base - 1, downhillDrop: 0 });
        cands.push({ posAlong: segLen / 2 + 35, score: base - 1, downhillDrop: 0 });
        cands.push({ posAlong: segLen * 0.25, score: base - 2, downhillDrop: 0 });
        cands.push({ posAlong: segLen * 0.75, score: base - 2, downhillDrop: 0 });
      }
    }

    cands.sort((x, y) => y.score - x.score || x.posAlong - y.posAlong);
    const pickedSeg: Vec2[] = [];
    for (const cand of cands) {
      const position = roundVec(offset(a, ang, cand.posAlong));
      if (pickedSeg.some((p) => distance(p, position) < KICKER_SPACING)) continue;
      const ramp: RampProp = {
        kind: "ramp",
        style: "bump",
        position,
        heading,
        length: 8,
        width,
        height: cand.downhillDrop >= 2.5 ? 1.45 : 1.35,
      };
      if (!keepsDistance(site, ramp)) continue;
      if (ends.some((e) => distance(e, position) < BUMP_END_CLEARANCE)) continue;
      if (
        junctionKeepouts.some(
          ([kx, ky, kr]) => Math.hypot(position[0] - kx, position[1] - ky) < kr + 4,
        )
      ) {
        continue;
      }
      if (!rampSamples(ramp).every((p) => site.isClear(p, 0.5))) continue;
      if (
        !isLineClear(position, heading, -26, -4, 2, lane, site.isClear) ||
        !isLineClear(position, heading, 4, 26, 2, lane, site.isClear)
      ) {
        continue;
      }
      found.push({ prop: ramp, score: cand.score });
      pickedSeg.push(position);
    }
  }
  return found;
}

interface Candidate<T> {
  prop: T;
  rank: number;
}

const byRank = <T extends Prop>(a: Candidate<T>, b: Candidate<T>): number =>
  a.rank - b.rank ||
  a.prop.position[0] - b.prop.position[0] ||
  a.prop.position[1] - b.prop.position[1];

const byScore = (a: Scored<RampProp>, b: Scored<RampProp>): number =>
  b.score - a.score || byPosition(a.prop, b.prop) || a.prop.heading - b.prop.heading;

function selectRamps(site: PropSite): RampProp[] {
  const heightAt = site.heightAt ?? (() => 0);
  const isAirClear = site.isAirClear ?? site.isClear;
  const drivableRoads = site.roads
    .map((r) => r.item)
    .filter((r) => (r.kind === "major" || r.kind === "minor") && !r.bridge);
  const roadIndex = createDrivableRoadIndex(drivableRoads);

  const areaCandidates = [
    ...fountainRamps(site, heightAt, isAirClear, roadIndex),
    ...site.areas.flatMap((area) => areaRamps(site, heightAt, roadIndex, area)),
  ];
  const ends = site.roads.flatMap(({ item }) => [
    item.points[0]!,
    item.points[item.points.length - 1]!,
  ]);
  const junctionKeepouts = drivableJunctionKeepouts(site.roads.map((r) => r.item));
  const bumpCandidates = site.roads.flatMap((road) =>
    speedBumps(site, heightAt, ends, junctionKeepouts, road),
  );

  const chosen: RampProp[] = [];
  const spaced = (ramp: RampProp, gap: number, among: RampProp[]): boolean =>
    among.every((r) => distance(r.position, ramp.position) >= gap);
  for (const { prop } of areaCandidates.sort(byScore)) {
    if (chosen.length < MAX_AREA_RAMPS && spaced(prop, RAMP_SPACING, chosen)) chosen.push(prop);
  }
  const bumps: RampProp[] = [];
  for (const { prop } of bumpCandidates.sort(byScore)) {
    if (bumps.length >= MAX_KICKERS) break;
    if (spaced(prop, BUMP_AREA_SPACING, chosen) && spaced(prop, KICKER_SPACING, bumps)) {
      chosen.push(prop);
      bumps.push(prop);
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
