import {
  buildRoadLayout,
  pointInPolygon,
  type BusStop,
  type LatLon,
  type Road,
  type Shortcut,
  type Vec2,
} from "@taxiworld/shared";
import { closestPointOnSegment, round1 } from "./geometry.ts";
import type { OsmElement } from "./osm.ts";

export interface ExtractedStreetElements {
  busStops: BusStop[];
  signals: Vec2[];
  roadsWithCrossings: Road[];
}

const STOP_SNAP_MAX = 18;
const STOP_JUNCTION_CLEAR = 10;
const STOP_CROSSING_CLEAR = 8;
const STOP_BUILDING_CLEAR = 2.2;
const STOP_DEDUP_DIST = 25;
const STOP_KERB_STANDOFF = 1.8;
const SIGNAL_SNAP_MAX = 20;
const CROSSING_SNAP_MAX = 8;
const CROSSING_DEDUP = 20;

const dist = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

function elementPoint(el: OsmElement, project: (p: LatLon) => Vec2): Vec2 | null {
  if (el.type === "node") return project(el);
  if (el.type === "way" && el.bounds) {
    return project({
      lat: (el.bounds.minlat + el.bounds.maxlat) / 2,
      lon: (el.bounds.minlon + el.bounds.maxlon) / 2,
    });
  }
  return null;
}

function cumLengths(pts: readonly Vec2[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1]! + dist(pts[i - 1]!, pts[i]!));
  return out;
}

function pointAt(
  pts: readonly Vec2[],
  lengths: readonly number[],
  s: number,
): { pt: Vec2; dir: Vec2 } {
  const total = lengths.at(-1) ?? 0;
  const clamped = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < pts.length - 1 && lengths[i]! < clamped) i++;
  const a = pts[i - 1]!;
  const b = pts[i] ?? a;
  const span = lengths[i]! - lengths[i - 1]! || 1;
  const f = (clamped - lengths[i - 1]!) / span;
  const len = dist(a, b) || 1;
  return {
    pt: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
    dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len],
  };
}

function projectOntoPolyline(
  pt: Vec2,
  pts: readonly Vec2[],
  lengths: readonly number[],
): { s: number; closest: Vec2; dist: number; dir: Vec2 } {
  let bestDist = Infinity;
  let bestS = 0;
  let bestClosest: Vec2 = pts[0]!;
  let bestDir: Vec2 = [1, 0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = closestPointOnSegment(pt, a, b);
    const d = dist(pt, c);
    if (d < bestDist) {
      bestDist = d;
      bestClosest = c;
      bestS = lengths[i - 1]! + dist(a, c);
      const len = dist(a, b) || 1;
      bestDir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    }
  }
  return { s: bestS, closest: bestClosest, dist: bestDist, dir: bestDir };
}

export function extractStreetElements(
  elements: readonly OsmElement[],
  project: (p: LatLon) => Vec2,
  roads: readonly Road[],
  buildings: readonly Vec2[][],
  water: readonly Vec2[][],
  shortcuts: readonly Shortcut[],
  isClear: (p: Vec2, r: number) => boolean,
  driveSide: "left" | "right" = "left",
): ExtractedStreetElements {
  const onewaySide: 1 | -1 = driveSide === "left" ? 1 : -1;
  const layout = buildRoadLayout(roads);
  const drivableEdges = layout.edges.filter(
    (e) => !e.road.bridge && (e.road.kind === "major" || e.road.kind === "minor"),
  );

  // 1) Signals: snap OSM highway=traffic_signals to canonical degree >= 3 nodes.
  const signalNodes = new Map<number, Vec2>();
  const crossingPts: Vec2[] = [];
  const rawStops: { pt: Vec2; shelter: boolean; name?: string }[] = [];

  for (const el of elements) {
    const t = el.tags;
    if (!t) continue;
    if (el.type === "node" && t.highway === "traffic_signals") {
      const p = project(el);
      let bestNode: number | undefined;
      let bestD = SIGNAL_SNAP_MAX;
      for (const node of layout.nodes) {
        if (node.degree < 3) continue;
        const d = dist(p, node.point);
        if (d < bestD) {
          bestD = d;
          bestNode = node.id;
        }
      }
      if (bestNode !== undefined && !signalNodes.has(bestNode)) {
        signalNodes.set(bestNode, layout.nodes[bestNode]!.point);
      }
    } else if (el.type === "node" && t.highway === "crossing") {
      crossingPts.push(project(el));
    } else if (t.highway === "bus_stop" || (t.public_transport === "platform" && t.bus === "yes")) {
      const p = elementPoint(el, project);
      if (p) {
        rawStops.push({
          pt: p,
          shelter: t.shelter === "yes" || t.bench === "yes",
          ...(t.name ? { name: t.name } : {}),
        });
      }
    }
  }

  // 2) Mid-block crossings: snap OSM crossing nodes onto road edges well clear of junctions.
  const roadCrossings = roads.map(() => [] as number[]);
  for (const cp of crossingPts) {
    let best: { edgeIdx: number; roadIdx: number; s: number; d: number } | undefined;
    for (let i = 0; i < drivableEdges.length; i++) {
      const e = drivableEdges[i]!;
      const rawPts = e.road.points;
      const lengths = cumLengths(rawPts);
      const proj = projectOntoPolyline(cp, rawPts, lengths);
      const sMin = e.sOffset + e.trimStart + 6;
      const sMax = e.sOffset + e.totalLength - e.trimEnd - 6;
      if (proj.s < sMin || proj.s > sMax) continue;
      if (proj.dist <= CROSSING_SNAP_MAX && (!best || proj.dist < best.d)) {
        best = { edgeIdx: i, roadIdx: e.roadIndex, s: round1(proj.s), d: proj.dist };
      }
    }
    if (!best) continue;
    const list = roadCrossings[best.roadIdx]!;
    if (list.some((existing) => Math.abs(existing - best.s) < CROSSING_DEDUP)) continue;
    list.push(best.s);
  }
  const roadsWithCrossings = roads.map((road, idx) => {
    const cs = roadCrossings[idx]!.sort((a, b) => a - b);
    return cs.length > 0 ? { ...road, crossings: cs } : road;
  });

  // 3) Bus stops: snap to trimmed major/minor edges outside intersections, crossings & buildings.
  const busStops: BusStop[] = [];
  const nearBuilding = (p: Vec2): boolean =>
    buildings.some((ring) => {
      if (pointInPolygon(p[0], p[1], ring as Vec2[])) return true;
      for (let i = 0; i < ring.length; i++) {
        if (
          dist(p, closestPointOnSegment(p, ring[i]!, ring[(i + 1) % ring.length]!)) <
          STOP_BUILDING_CLEAR
        ) {
          return true;
        }
      }
      return false;
    });
  const inWater = (p: Vec2): boolean =>
    water.some((ring) => pointInPolygon(p[0], p[1], ring as Vec2[]));
  const onShortcut = (p: Vec2): boolean =>
    shortcuts.some((s) => {
      for (let i = 1; i < s.path.length; i++) {
        if (dist(p, closestPointOnSegment(p, s.path[i - 1]!, s.path[i]!)) < 5) return true;
      }
      return false;
    });

  for (const raw of rawStops) {
    let best:
      | {
          roadIdx: number;
          s: number;
          side: 1 | -1;
          pos: Vec2;
          heading: number;
          d: number;
        }
      | undefined;

    for (const e of drivableEdges) {
      const rawPts = e.road.points;
      const lengths = cumLengths(rawPts);
      const proj = projectOntoPolyline(raw.pt, rawPts, lengths);
      if (proj.dist > STOP_SNAP_MAX) continue;
      const sMin = e.sOffset + e.trimStart + STOP_JUNCTION_CLEAR;
      const sMax = e.sOffset + e.totalLength - e.trimEnd - STOP_JUNCTION_CLEAR;
      if (sMax <= sMin) continue;
      const s = Math.max(sMin, Math.min(sMax, proj.s));
      if (roadCrossings[e.roadIndex]!.some((cs) => Math.abs(cs - s) < STOP_CROSSING_CLEAR))
        continue;

      const { pt, dir: tangent } = pointAt(rawPts, lengths, s);
      const cross = tangent[0] * (raw.pt[1] - pt[1]) - tangent[1] * (raw.pt[0] - pt[0]);
      const side: 1 | -1 = e.road.oneway ? onewaySide : cross >= 0 ? 1 : -1;
      const nx = -tangent[1] * side;
      const ny = tangent[0] * side;
      const stand = e.road.width / 2 + STOP_KERB_STANDOFF;
      const pos: Vec2 = [round1(pt[0] + nx * stand), round1(pt[1] + ny * stand)];
      // Face toward the road centerline.
      const heading = Math.round(Math.atan2(-ny, -nx) * 1000) / 1000;

      if (!isClear(pos, 1.4) || nearBuilding(pos) || inWater(pos) || onShortcut(pos)) continue;
      // Do not overlap any other road edge.
      const hitsOtherRoad = layout.edges.some((other) => {
        if (other.roadIndex === e.roadIndex) return false;
        for (let k = 1; k < other.centerline.length; k++) {
          if (
            dist(pos, closestPointOnSegment(pos, other.centerline[k - 1]!, other.centerline[k]!)) <
            other.road.width / 2 + 1.5
          ) {
            return true;
          }
        }
        return false;
      });
      if (hitsOtherRoad) continue;

      if (!best || proj.dist < best.d) {
        best = { roadIdx: e.roadIndex, s, side, pos, heading, d: proj.dist };
      }
    }

    if (!best) continue;
    if (busStops.some((other) => dist(other.position, best!.pos) < STOP_DEDUP_DIST)) continue;
    busStops.push({
      position: best.pos,
      heading: best.heading,
      shelter: raw.shelter,
      ...(raw.name ? { name: raw.name } : {}),
    });
  }

  return {
    busStops,
    signals: [...signalNodes.values()].map(([x, y]): Vec2 => [round1(x), round1(y)]),
    roadsWithCrossings,
  };
}
