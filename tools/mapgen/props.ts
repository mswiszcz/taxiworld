import {
  AIR_GRAVITY,
  DEEP_WATER_M2,
  SMASHABLE_RADIUS,
  TICK_DT,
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
  existingRamps?: RampProp[];
}

const MAX_AREA_RAMPS = 40;
const MAX_KICKERS = 36;
const RAMP_SPACING = 45;
const KICKER_SPACING = 85;
const BUMP_AREA_SPACING = 35;
const MIN_RAMP_AREA = 900;
const MEDIUM_AREA = 5_000;
const LARGE_AREA = 15_000;
const MIN_BUMP_SEGMENT = 24;
const MIN_BUMP_ROAD_WIDTH = 5.5;
const MIN_FOUNTAIN_AREA = 15;
export const JUNCTION_CLEARANCE = 30;
const BUMP_END_CLEARANCE = 22;
const DEAD_END_CLEARANCE = 32;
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

interface FlightCheckOptions {
  corridorRadius: number;
  landingRadius: number;
  rolloutDistance: number;
  approachDistance: number;
  splayCheck: boolean;
  measureExtra: boolean;
}

interface FlightResult {
  landDist: number;
  airTime: number;
  clearAfter: number;
}

function isDryWide(
  point: Vec2,
  heading: number,
  wallRadius: number,
  waterHalfWidth: number,
  isClear: (point: Vec2, radius: number) => boolean,
): boolean {
  if (!isClear(point, wallRadius)) return false;
  if (waterHalfWidth > 0) {
    if (!isClear(offset(point, heading, 0, waterHalfWidth), 0.5)) return false;
    if (!isClear(offset(point, heading, 0, -waterHalfWidth), 0.5)) return false;
  }
  return true;
}

function checkFlight(
  ramp: RampProp,
  heading: number,
  speed: number,
  heightAt: (x: number, y: number) => number,
  isClear: (point: Vec2, radius: number) => boolean,
  isAirClear: (point: Vec2, radius: number) => boolean,
  opts: FlightCheckOptions,
): FlightResult | null {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const half = ramp.length / 2;

  for (let d = -half - opts.approachDistance; d <= -half; d += 3) {
    if (!isDryWide(offset(ramp.position, heading, d), heading, opts.corridorRadius, 2.2, isClear)) {
      return null;
    }
  }

  let launchD: number;
  let z: number;
  let vz: number;
  let vHoriz: number;
  if (ramp.style === "bump") {
    const t0 = heightAt(...offset(ramp.position, heading, -half));
    const t1 = heightAt(...ramp.position);
    launchD = 0;
    vHoriz = speed * 0.92;
    z = t1 + ramp.height;
    vz = vHoriz * (0.31 * ramp.height + (t1 - t0) / half);
  } else {
    const lip = offset(ramp.position, heading, half);
    const tail = offset(ramp.position, heading, -half);
    launchD = half;
    vHoriz = speed * 0.97;
    z = heightAt(...lip) + ramp.height;
    vz =
      vHoriz * (ramp.height / ramp.length + (heightAt(...lip) - heightAt(...tail)) / ramp.length);
  }

  let d = launchD;
  let t = 0;
  let landed = false;
  for (let step = 0; step < 120; step++) {
    t += TICK_DT;
    d += vHoriz * TICK_DT;
    vz -= AIR_GRAVITY * TICK_DT;
    z += vz * TICK_DT;
    const pt: Vec2 = [ramp.position[0] + d * cos, ramp.position[1] + d * sin];
    if (!isAirClear(pt, opts.corridorRadius)) return null;
    if (z <= heightAt(pt[0], pt[1])) {
      landed = true;
      break;
    }
  }
  if (!landed || t < 0.35 || d > 75) return null;
  const landDist = d;

  for (let rd = Math.max(half + 1, landDist - 3); rd <= landDist + opts.rolloutDistance; rd += 3) {
    if (!isDryWide(offset(ramp.position, heading, rd), heading, opts.landingRadius, 2.4, isClear)) {
      return null;
    }
  }
  if (opts.splayCheck) {
    for (const splay of [-0.09, 0.09]) {
      const splayedHeading = heading + splay;
      for (let rd = landDist; rd <= landDist + Math.min(opts.rolloutDistance, 24); rd += 4) {
        if (!isClear(offset(ramp.position, splayedHeading, rd), 2.4)) return null;
      }
    }
  }

  let clearAfter = opts.rolloutDistance;
  if (opts.measureExtra) {
    for (let rd = landDist + opts.rolloutDistance + 4; rd <= landDist + 90; rd += 4) {
      if (
        !isDryWide(offset(ramp.position, heading, rd), heading, opts.landingRadius, 2.2, isClear)
      ) {
        break;
      }
      clearAfter = rd - landDist;
    }
  }
  return { landDist, airTime: t, clearAfter };
}

function corridorsConflict(a: RampProp, b: RampProp): boolean {
  const insideCorridor = (src: RampProp, target: RampProp): boolean => {
    const dx = target.position[0] - src.position[0];
    const dy = target.position[1] - src.position[1];
    const cos = Math.cos(src.heading);
    const sin = Math.sin(src.heading);
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    const reach = propReach(target) + 2.5;
    if (Math.abs(v) > src.width / 2 + reach) return false;
    const minU = src.style === "bump" ? -78 : -38;
    return u >= minU - reach && u <= 78 + reach;
  };
  return insideCorridor(a, b) || insideCorridor(b, a);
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
      if (span < 4 || span > 28) continue;

      for (const gap of [2.5, 4.5]) {
        const length = round1(clamp(7.5 + span * 0.14, 8.5, 11.5));
        const width = 6.5;
        const height = round1(clamp(length * 0.25, 2.1, 2.8));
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
        const fCruise = checkFlight(ramp, heading, 36, heightAt, site.isClear, isAirClear, {
          corridorRadius: 2.7,
          landingRadius: 3.0,
          rolloutDistance: 28,
          approachDistance: 30,
          splayCheck: true,
          measureExtra: false,
        });
        if (!fCruise || fCruise.landDist < length / 2 + gap + span + 1) continue;
        const fFast = checkFlight(ramp, heading, 46, heightAt, site.isClear, isAirClear, {
          corridorRadius: 2.7,
          landingRadius: 3.0,
          rolloutDistance: 30,
          approachDistance: 30,
          splayCheck: true,
          measureExtra: true,
        });
        if (!fFast) continue;

        const score = 140 + span * 1.5 + Math.min(40, fFast.clearAfter * 0.5);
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
  isAirClear: (point: Vec2, radius: number) => boolean,
  roadIndex: RoadIndex,
  hosts: readonly Area[],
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
  const insideHost = (point: Vec2): boolean =>
    hosts.some((h) => pointInPolygon(point[0], point[1], h.polygon));

  for (let x = minX + 5; x <= maxX - 5; x += step) {
    for (let y = minY + 5; y <= maxY - 5; y += step) {
      if (!pointInPolygon(x, y, area.polygon)) continue;
      const position = roundVec([x, y]);
      if (!site.isClear(position, 3.0) || roadIndex.roadHitAt(position, 1.5)) continue;
      const gx = (heightAt(x + 8, y) - heightAt(x - 8, y)) / 16;
      const gy = (heightAt(x, y + 8) - heightAt(x, y - 8)) / 16;
      const angles = Math.hypot(gx, gy) > 0.01 ? [...baseAngles, Math.atan2(-gy, -gx)] : baseAngles;

      for (const rawAng of angles) {
        const heading = roundAngle(Math.atan2(Math.sin(rawAng), Math.cos(rawAng)));
        const lipProbe = offset(position, heading, 5);
        const drop35 = heightAt(...lipProbe) - heightAt(...offset(lipProbe, heading, 35));
        const drop20 = heightAt(...lipProbe) - heightAt(...offset(lipProbe, heading, 20));
        if (drop35 < -0.5 || drop20 < -0.3) continue;

        const length = drop35 >= 2.5 ? 11 : 10;
        const width = 6.8;
        const height = round1(length * 0.24);
        const ramp: RampProp = { kind: "ramp", style, position, heading, length, width, height };
        if (!keepsDistance(site, ramp)) continue;
        if (
          !site.isClear(offset(position, heading, -30), 2.5) ||
          !site.isClear(offset(position, heading, 55), 3.0)
        ) {
          continue;
        }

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

        const fMed = checkFlight(ramp, heading, 29, heightAt, site.isClear, isAirClear, {
          corridorRadius: 2.7,
          landingRadius: 3.2,
          rolloutDistance: 28,
          approachDistance: 32,
          splayCheck: true,
          measureExtra: false,
        });
        if (!fMed) continue;
        const fFast = checkFlight(ramp, heading, 46, heightAt, site.isClear, isAirClear, {
          corridorRadius: 2.7,
          landingRadius: 3.2,
          rolloutDistance: 30,
          approachDistance: 32,
          splayCheck: true,
          measureExtra: true,
        });
        if (!fFast) continue;

        const lip = offset(position, heading, length / 2);
        let crossRoad: Road | null = null;
        for (let d = 6; d <= Math.min(28, fMed.landDist - 2); d += 2) {
          const hit = roadIndex.roadHitAt(offset(lip, heading, d), 0);
          if (hit && Math.abs(Math.sin(heading - hit.angle)) >= 0.55) {
            crossRoad = hit.road;
            break;
          }
        }
        const landPt = offset(position, heading, fFast.landDist);
        const landRoad = roadIndex.roadHitAt(landPt, 2);
        const alignedExit =
          landRoad !== null && Math.abs(Math.cos(heading - landRoad.angle)) >= 0.9;
        const landInPark = insideHost(landPt);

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
          for (let d = 16; d <= fFast.landDist + 24; d += 4) {
            const hit = roadIndex.roadHitAt(offset(position, heading, d), 3);
            if (hit && hit.road !== enterRoad) {
              exitRoad = hit.road;
              break;
            }
          }
        }

        let score = 0;
        let hasPurpose = false;
        if (crossRoad) {
          score += (crossRoad.kind === "major" ? 85 : 65) + (landInPark || alignedExit ? 20 : 0);
          hasPurpose = true;
        }
        if (alignedExit) {
          score += 55;
          hasPurpose = true;
        }
        if (enterRoad && exitRoad) {
          score += 50;
          hasPurpose = true;
        }
        if (drop35 >= 0.8) {
          const runDrop = Math.max(
            0,
            heightAt(...offset(position, heading, -length / 2 - 25)) -
              heightAt(...offset(position, heading, -length / 2)),
          );
          score += drop35 * 20 + runDrop * 6;
          hasPurpose = true;
        }
        if (!hasPurpose) continue;
        score += Math.min(25, fFast.clearAfter * 0.3);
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
  const wanted = size >= LARGE_AREA ? 4 : size >= MEDIUM_AREA ? 2 : 1;
  const picked: Scored<RampProp>[] = [];
  for (const cand of candidates) {
    if (picked.length >= wanted) break;
    if (
      picked.every(
        (p) =>
          distance(p.prop.position, cand.prop.position) >= 48 &&
          !corridorsConflict(p.prop, cand.prop),
      )
    ) {
      picked.push(cand);
    }
  }
  return picked;
}

function speedBumps(
  site: PropSite,
  heightAt: (x: number, y: number) => number,
  isAirClear: (point: Vec2, radius: number) => boolean,
  ends: Vec2[],
  deadEnds: Vec2[],
  junctionKeepouts: readonly [number, number, number][],
  { item: road }: Sourced<Road>,
): Scored<RampProp>[] {
  if ((road.kind !== "major" && road.kind !== "minor") || road.bridge) return [];
  if (road.width < MIN_BUMP_ROAD_WIDTH) return [];
  const width = round1(clamp(road.width - 1.0, 4.5, 11));
  const laneRadius = clamp(road.width / 2 - 0.8, 2.4, 3.0);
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
    const posSet = new Set<number>();
    for (let pos = 12; pos <= segLen - 12; pos += 18) posSet.add(round1(pos));
    for (const cs of road.crossings ?? []) {
      const localS = cs - segStart;
      for (const delta of [-9, 9]) {
        const p = round1(localS + delta);
        if (p >= 12 && p <= segLen - 12) posSet.add(p);
      }
    }

    const cands: Scored<RampProp>[] = [];
    for (const posAlong of posSet) {
      const pt = offset(a, ang, posAlong);
      const dropFwd = heightAt(...pt) - heightAt(...offset(pt, ang, 40));
      const dropBack = heightAt(...pt) - heightAt(...offset(pt, ang + Math.PI, 40));
      const downDrop = Math.max(dropFwd, dropBack);
      const downDir = dropFwd >= dropBack ? ang : ang + Math.PI;
      const drop65 = heightAt(...pt) - heightAt(...offset(pt, downDir, 65));

      let bonus = 0;
      let hasReason = false;
      if (downDrop >= 1.0) {
        const upperShare = dropFwd >= dropBack ? 1 - posAlong / segLen : posAlong / segLen;
        bonus += 55 + downDrop * 20 + Math.max(0, drop65 - downDrop) * 6 + upperShare * 8;
        hasReason = true;
      }
      if (road.kind === "major") {
        bonus += 45 + road.width * 2;
        hasReason = true;
      }
      for (const cs of road.crossings ?? []) {
        const localS = cs - segStart;
        if (Math.abs(posAlong - localS) >= 7 && Math.abs(posAlong - localS) <= 13) {
          bonus += 30;
          hasReason = true;
          break;
        }
      }
      if (!hasReason) continue;

      const position = roundVec(pt);
      if (ends.some((e) => distance(e, position) < BUMP_END_CLEARANCE)) continue;
      if (deadEnds.some((e) => distance(e, position) < DEAD_END_CLEARANCE)) continue;
      if (
        junctionKeepouts.some(
          ([kx, ky, kr]) => Math.hypot(position[0] - kx, position[1] - ky) < kr + 6,
        )
      ) {
        continue;
      }
      const ramp: RampProp = {
        kind: "ramp",
        style: "bump",
        position,
        heading,
        length: 8,
        width,
        height: downDrop >= 2.5 ? 1.35 : 1.25,
      };
      if (!keepsDistance(site, ramp)) continue;
      if (
        !site.isClear(offset(position, heading, 55), laneRadius) ||
        !site.isClear(offset(position, heading, -55), laneRadius)
      ) {
        continue;
      }
      if (!rampSamples(ramp).every((p) => site.isClear(p, 0.5))) continue;

      const medOpts: FlightCheckOptions = {
        corridorRadius: laneRadius,
        landingRadius: laneRadius,
        rolloutDistance: 26,
        approachDistance: 28,
        splayCheck: false,
        measureExtra: false,
      };
      if (!checkFlight(ramp, heading, 29, heightAt, site.isClear, isAirClear, medOpts)) continue;
      if (!checkFlight(ramp, heading + Math.PI, 29, heightAt, site.isClear, isAirClear, medOpts)) {
        continue;
      }

      const fastOpts: FlightCheckOptions = {
        corridorRadius: laneRadius,
        landingRadius: laneRadius,
        rolloutDistance: 28,
        approachDistance: 28,
        splayCheck: false,
        measureExtra: true,
      };
      const fwdFast = checkFlight(ramp, heading, 43, heightAt, site.isClear, isAirClear, fastOpts);
      if (!fwdFast) continue;
      const bwdFast = checkFlight(
        ramp,
        heading + Math.PI,
        43,
        heightAt,
        site.isClear,
        isAirClear,
        fastOpts,
      );
      if (!bwdFast) continue;

      const minClear = Math.min(fwdFast.clearAfter, bwdFast.clearAfter);
      const centerBias = (1 - Math.abs((2 * posAlong) / segLen - 1)) * 2;
      cands.push({ prop: ramp, score: bonus + Math.min(35, minClear * 0.45) + centerBias });
    }

    cands.sort(byScore);
    const pickedSeg: Vec2[] = [];
    for (const cand of cands) {
      if (pickedSeg.some((p) => distance(p, cand.prop.position) < KICKER_SPACING)) continue;
      found.push(cand);
      pickedSeg.push(cand.prop.position);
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
  const hosts = site.areas
    .map((a) => a.item)
    .filter((item) => item.kind === "park" || item.kind === "plaza");

  const areaCandidates = [
    ...fountainRamps(site, heightAt, isAirClear, roadIndex),
    ...site.areas.flatMap((area) => areaRamps(site, heightAt, isAirClear, roadIndex, hosts, area)),
  ];
  const endpointCounts = new Map<string, number>();
  for (const { item } of site.roads) {
    for (const p of item.points) {
      const key = `${p[0]},${p[1]}`;
      endpointCounts.set(key, (endpointCounts.get(key) ?? 0) + 1);
    }
  }
  const ends = site.roads.flatMap(({ item }) => [
    item.points[0]!,
    item.points[item.points.length - 1]!,
  ]);
  const deadEnds = ends.filter((p) => (endpointCounts.get(`${p[0]},${p[1]}`) ?? 0) === 1);
  const junctionKeepouts = drivableJunctionKeepouts(site.roads.map((r) => r.item));
  const bumpCandidates = site.roads.flatMap((road) =>
    speedBumps(site, heightAt, isAirClear, ends, deadEnds, junctionKeepouts, road),
  );

  const existing = site.existingRamps ?? [];
  const chosen: RampProp[] = [];
  const fits = (ramp: RampProp, gap: number, among: readonly RampProp[]): boolean =>
    among.every((r) => distance(r.position, ramp.position) >= gap && !corridorsConflict(r, ramp));
  for (const { prop } of areaCandidates.sort(byScore)) {
    if (
      chosen.length < MAX_AREA_RAMPS &&
      fits(prop, RAMP_SPACING, chosen) &&
      fits(prop, RAMP_SPACING, existing)
    ) {
      chosen.push(prop);
    }
  }
  const bumps: RampProp[] = [];
  for (const { prop } of bumpCandidates.sort(byScore)) {
    if (bumps.length >= MAX_KICKERS) break;
    if (
      fits(prop, BUMP_AREA_SPACING, chosen) &&
      fits(prop, BUMP_AREA_SPACING, existing) &&
      fits(prop, KICKER_SPACING, bumps)
    ) {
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
    if (road.kind === "pedestrian" && osmId !== 0) {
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
        const touchesDrivable = site.roads.some(
          ({ item: other }) =>
            other.kind !== "pedestrian" &&
            !other.bridge &&
            other.points.some(
              (b, i) =>
                i > 0 &&
                distance(end, closestPointOnSegment(end, other.points[i - 1]!, b)) <=
                  other.width / 2 + 3,
            ),
        );
        const rank = hashUnit(osmId, 300 + e) * (touchesDrivable ? 0.2 : 1);
        for (let along = 1; along <= BOLLARD_REACH; along += BOLLARD_STEP) {
          const row = [-BOLLARD_GAP, 0, BOLLARD_GAP].map((lateral) =>
            offset(end, angle, along, lateral),
          );
          if (row.some((point) => onCarriageway(site.roads, point, SMASHABLE_RADIUS.bollard))) {
            continue;
          }
          for (const point of row) add("bollard", point, angle, rank);
          break;
        }
      });
    } else if (road.kind === "major" || road.kind === "minor") {
      alongRoad(road.points, ROAD_BIN_SPACING, (point, angle, i) => {
        const kerb = road.width / 2 + BIN_KERB;
        add("bin", offset(point, angle, 0, kerb), angle, hashUnit(osmId, 400 + i));
      });
      if (road.kind === "minor" && road.deadEnd && road.points.length >= 2) {
        const ends: [Vec2, Vec2][] = [
          [road.points[0]!, road.points[1]!],
          [road.points[road.points.length - 1]!, road.points[road.points.length - 2]!],
        ];
        ends.forEach(([end, prev], e) => {
          const connected = site.roads.some(({ item: other }) => {
            if (other === road) return false;
            const reach = other.width / 2 + road.width / 2 + 4;
            return other.points.some(
              (b, i) =>
                i > 0 && distance(end, closestPointOnSegment(end, other.points[i - 1]!, b)) < reach,
            );
          });
          if (connected) return;
          const angle = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
          const startAlong = road.width / 2 + 1.0;
          for (let along = startAlong; along <= road.width / 2 + 3.5; along += BOLLARD_STEP) {
            const row = [-BOLLARD_GAP, 0, BOLLARD_GAP].map((lateral) =>
              offset(end, angle, along, lateral),
            );
            if (
              row.some(
                (point) =>
                  onCarriageway(site.roads, point, SMASHABLE_RADIUS.bollard) ||
                  !site.isClear(point, SMASHABLE_RADIUS.bollard + 0.3),
              )
            ) {
              continue;
            }
            for (const point of row) add("bollard", point, angle, hashUnit(osmId, 350 + e) * 0.15);
            break;
          }
        });
      }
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
