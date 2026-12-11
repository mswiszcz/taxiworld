import {
  MIN_ROAD_WIDTH,
  PERIMETER_INSET,
  pointInPolygon,
  segmentsCross,
  type EndCapKind,
  type Road,
  type RoadKind,
  type Vec2,
} from "@taxiworld/shared";
import {
  closestPointOnSegment,
  polylineLength,
  round1,
  roundPoints,
  signedArea,
  type Rect,
} from "./geometry.ts";
import type { Sourced } from "./props.ts";

export interface SimplifyInput {
  roads: Sourced<Road>[];
  tunnelLines: readonly Vec2[][];
  pedestrianLines: readonly Vec2[][];
  connectiveLines?: readonly Vec2[][];
  buildings: readonly Vec2[][];
  parks: readonly Vec2[][];
  plazas: readonly Vec2[][];
  water: readonly Vec2[][];
  bounds: Rect;
  protectedDeadEnds?: readonly string[];
}

const RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };
const LANE_WIDTH: Record<RoadKind, number> = {
  major: 3.5,
  minor: 3.25,
  service: 2.75,
  pedestrian: 3,
};
const MAX_DUAL_GAP = 16.0;
const MIN_DUAL_OVERLAP = 8.0;
const CLUSTER_EDGE_LEN = 16.0;
const CLUSTER_NODE_DIST = 12.0;
const MAX_CLUSTER_DIAM = 28.0;
const MAX_CLUSTER_LOOP_AREA = 350;
const PLAZA_MAX_BRIDGE = 55;
const DANGLING_SNAP_GAP = 7.0;
const MIN_STUB_LEN = 18.0;

const keyOf = (p: Vec2): string => `${p[0]},${p[1]}`;
const dist = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const samePt = (a: Vec2, b: Vec2): boolean => a[0] === b[0] && a[1] === b[1];

function canonicalWidth(
  kind: RoadKind,
  lanesForward: number,
  lanesBackward: number,
  oneway: boolean,
): number {
  const totalLanes = oneway ? Math.max(1, lanesForward) : Math.max(2, lanesForward + lanesBackward);
  const raw = round1(totalLanes * LANE_WIDTH[kind]);
  const cap = kind === "major" ? 14 : kind === "minor" ? 10 : 7;
  return Math.min(cap, Math.max(MIN_ROAD_WIDTH[kind], raw));
}

function defaultLanes(road: Road): { forward: number; backward: number } {
  if (road.oneway) {
    const f = road.lanesForward ?? Math.max(1, Math.min(2, Math.round(road.width / 3.5)));
    return { forward: f, backward: 0 };
  }
  const total = Math.max(2, Math.round(road.width / 3.5));
  const f = road.lanesForward ?? Math.max(1, Math.min(2, Math.ceil(total / 2)));
  const b = road.lanesBackward ?? Math.max(1, Math.min(2, Math.floor(total / 2)));
  return { forward: f, backward: b };
}

interface GraphEdge {
  id: number;
  osmId: number;
  kind: RoadKind;
  width: number;
  bridge: boolean;
  parapets?: false;
  oneway?: true;
  lanesForward: number;
  lanesBackward: number;
  level?: number;
  name?: string;
  endCaps?: readonly [EndCapKind, EndCapKind];
  points: Vec2[];
}

function toRoad(e: GraphEdge): Sourced<Road> {
  return {
    osmId: e.osmId,
    item: {
      kind: e.kind,
      width: e.width,
      bridge: e.bridge,
      ...(e.parapets === false ? { parapets: false as const } : {}),
      ...(e.oneway ? { oneway: true as const } : {}),
      lanesForward: e.lanesForward,
      lanesBackward: e.lanesBackward,
      ...(e.level !== undefined ? { level: e.level } : {}),
      ...(e.endCaps ? { endCaps: e.endCaps } : {}),
      ...(e.name ? { name: e.name } : {}),
      points: roundPoints(e.points),
    },
  };
}

function fromSourced(src: Sourced<Road>, id: number): GraphEdge {
  const { forward, backward } = defaultLanes(src.item);
  return {
    id,
    osmId: src.osmId,
    kind: src.item.kind,
    width: src.item.width,
    bridge: src.item.bridge,
    ...(src.item.parapets === false ? { parapets: false as const } : {}),
    ...(src.item.oneway ? { oneway: true as const } : {}),
    lanesForward: forward,
    lanesBackward: backward,
    ...(src.item.level !== undefined ? { level: src.item.level } : {}),
    ...(src.item.endCaps ? { endCaps: src.item.endCaps } : {}),
    ...(src.item.name ? { name: src.item.name } : {}),
    points: roundPoints(src.item.points),
  };
}

function splitAtCrossings(edges: GraphEdge[]): GraphEdge[] {
  const splitPts = new Map<number, { seg: number; t: number; pt: Vec2 }[]>();
  const addSplit = (idx: number, seg: number, t: number, pt: Vec2) => {
    if (t <= 0.02 || t >= 0.98) return;
    const list = splitPts.get(idx) ?? [];
    list.push({ seg, t, pt });
    splitPts.set(idx, list);
  };
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i]!;
    if (a.bridge) continue;
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j]!;
      if (b.bridge || (a.level ?? 0) !== (b.level ?? 0)) continue;
      for (let sa = 1; sa < a.points.length; sa++) {
        const p1 = a.points[sa - 1]!;
        const p2 = a.points[sa]!;
        for (let sb = 1; sb < b.points.length; sb++) {
          const p3 = b.points[sb - 1]!;
          const p4 = b.points[sb]!;
          if (!segmentsCross(p1, p2, p3, p4)) continue;
          const dx1 = p2[0] - p1[0];
          const dy1 = p2[1] - p1[1];
          const dx2 = p4[0] - p3[0];
          const dy2 = p4[1] - p3[1];
          const det = dx1 * dy2 - dy1 * dx2;
          if (Math.abs(det) < 1e-6) continue;
          const t = ((p3[0] - p1[0]) * dy2 - (p3[1] - p1[1]) * dx2) / det;
          const u = ((p3[0] - p1[0]) * dy1 - (p3[1] - p1[1]) * dx1) / det;
          if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
            const pt: Vec2 = [round1(p1[0] + t * dx1), round1(p1[1] + t * dy1)];
            addSplit(i, sa, t, pt);
            addSplit(j, sb, u, pt);
          }
        }
      }
    }
  }
  if (splitPts.size === 0) return edges;
  return edges.map((e, idx) => {
    const cuts = splitPts.get(idx);
    if (!cuts) return e;
    const bySeg = new Map<number, { t: number; pt: Vec2 }[]>();
    for (const c of cuts) {
      const list = bySeg.get(c.seg) ?? [];
      list.push({ t: c.t, pt: c.pt });
      bySeg.set(c.seg, list);
    }
    const pts: Vec2[] = [e.points[0]!];
    for (let s = 1; s < e.points.length; s++) {
      const segCuts = (bySeg.get(s) ?? []).sort((x, y) => x.t - y.t);
      for (const c of segCuts) pts.push(c.pt);
      pts.push(e.points[s]!);
    }
    return { ...e, points: roundPoints(pts) };
  });
}

function splitAtSharedNodes(edges: GraphEdge[], nextId: () => number): GraphEdge[] {
  const withCrossings = splitAtCrossings(edges);
  const uses = new Map<string, number>();
  for (const e of withCrossings) {
    for (const k of new Set(e.points.map(keyOf))) {
      uses.set(k, (uses.get(k) ?? 0) + 1);
    }
  }
  const out: GraphEdge[] = [];
  for (const e of withCrossings) {
    let start = 0;
    for (let i = 1; i < e.points.length; i++) {
      const isLast = i === e.points.length - 1;
      const shared = (uses.get(keyOf(e.points[i]!)) ?? 0) >= 2;
      if (isLast || shared) {
        const sub = roundPoints(e.points.slice(start, i + 1));
        if (sub.length >= 2 && polylineLength(sub) >= 0.2) {
          out.push({ ...e, id: nextId(), points: sub });
        }
        start = i;
      }
    }
  }
  return out;
}

function pruneTunnelRamps(
  edges: GraphEdge[],
  tunnelLines: readonly Vec2[][],
  protectedEnds: readonly Vec2[] = [],
): GraphEdge[] {
  if (tunnelLines.length === 0) return edges;
  const portals: Vec2[] = [];
  for (const line of tunnelLines) {
    if (line.length < 2) continue;
    portals.push(line[0]!, line.at(-1)!);
  }
  const isPortal = (p: Vec2): boolean => portals.some((q) => dist(p, q) <= 2.5);
  const isProtected = (p: Vec2): boolean => protectedEnds.some((q) => dist(p, q) <= 3.0);
  const cutNodes = new Set<string>();
  let current = [...edges];
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map<string, number>();
    for (const e of current) {
      deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
      deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
    }
    const next: GraphEdge[] = [];
    for (const e of current) {
      const p0 = e.points[0]!;
      const p1 = e.points.at(-1)!;
      const k0 = keyOf(p0);
      const k1 = keyOf(p1);
      const d0 = deg.get(k0) ?? 0;
      const d1 = deg.get(k1) ?? 0;
      const prot0 = isProtected(p0);
      const prot1 = isProtected(p1);
      const dropStart = d0 === 1 && !prot0 && (isPortal(p0) || cutNodes.has(k0));
      const dropEnd = d1 === 1 && !prot1 && (isPortal(p1) || cutNodes.has(k1));
      if ((dropStart || dropEnd) && (e.oneway || !e.name || polylineLength(e.points) < 120)) {
        if (!prot0) cutNodes.add(k0);
        if (!prot1) cutNodes.add(k1);
        changed = true;
      } else {
        next.push(e);
      }
    }
    current = next;
  }
  return current;
}

function sameChainProps(a: GraphEdge, b: GraphEdge, matchLanes = true): boolean {
  return (
    a.kind === b.kind &&
    a.bridge === b.bridge &&
    (a.level ?? 0) === (b.level ?? 0) &&
    Boolean(a.oneway) === Boolean(b.oneway) &&
    (!matchLanes || (a.lanesForward === b.lanesForward && a.lanesBackward === b.lanesBackward))
  );
}

function mergeDegreeTwo(
  edges: GraphEdge[],
  nextId: () => number,
  matchWidth: boolean,
  matchLanes = true,
): GraphEdge[] {
  const byNode = new Map<string, GraphEdge[]>();
  const add = (k: string, e: GraphEdge) => {
    const list = byNode.get(k) ?? [];
    list.push(e);
    byNode.set(k, list);
  };
  for (const e of edges) {
    add(keyOf(e.points[0]!), e);
    add(keyOf(e.points.at(-1)!), e);
  }
  const used = new Set<GraphEdge>();
  const out: GraphEdge[] = [];
  const partner = (e: GraphEdge, pt: Vec2, atEnd: boolean): GraphEdge | undefined => {
    const k = keyOf(pt);
    const list = byNode.get(k) ?? [];
    if (list.length !== 2) return undefined;
    const other = list.find((c) => c !== e && !used.has(c));
    if (!other || !sameChainProps(e, other, matchLanes)) return undefined;
    if (matchWidth && Math.abs(e.width - other.width) > 0.05) return undefined;
    if (e.oneway) {
      const aligned = atEnd ? samePt(other.points[0]!, pt) : samePt(other.points.at(-1)!, pt);
      if (!aligned) return undefined;
    }
    return other;
  };
  for (const e of edges) {
    if (used.has(e)) continue;
    used.add(e);
    let pts = [...e.points];
    let name = e.name;
    let width = e.width;
    let lanesForward = e.lanesForward;
    let lanesBackward = e.lanesBackward;
    for (;;) {
      const other = partner(e, pts.at(-1)!, true);
      if (!other) break;
      used.add(other);
      const forward = samePt(other.points[0]!, pts.at(-1)!);
      pts = [...pts, ...(forward ? other.points : [...other.points].reverse()).slice(1)];
      name ??= other.name;
      width = Math.max(width, other.width);
      lanesForward = Math.max(lanesForward, other.lanesForward);
      lanesBackward = Math.max(lanesBackward, other.lanesBackward);
    }
    for (;;) {
      const other = partner(e, pts[0]!, false);
      if (!other) break;
      used.add(other);
      const backward = samePt(other.points.at(-1)!, pts[0]!);
      pts = [...(backward ? other.points : [...other.points].reverse()), ...pts.slice(1)];
      name ??= other.name;
      width = Math.max(width, other.width);
      lanesForward = Math.max(lanesForward, other.lanesForward);
      lanesBackward = Math.max(lanesBackward, other.lanesBackward);
    }
    out.push({
      ...e,
      id: nextId(),
      width,
      lanesForward,
      lanesBackward,
      ...(name ? { name } : {}),
      points: roundPoints(pts),
    });
  }
  return out;
}

interface PolyIndex {
  contains: (x: number, y: number) => boolean;
}

function makePolyIndex(polys: readonly Vec2[][]): PolyIndex {
  const boxes = polys.map((ring) => {
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    return {
      ring,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  });
  return {
    contains: (x, y) =>
      boxes.some(
        (b) =>
          x >= b.minX &&
          x <= b.maxX &&
          y >= b.minY &&
          y <= b.maxY &&
          pointInPolygon(x, y, b.ring as Vec2[]),
      ),
  };
}

function samplePolylinePoints(pts: readonly Vec2[], step: number): Vec2[] {
  const out: Vec2[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = dist(a, b);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) {
      out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return out;
}

function closestOnPolyline(
  pt: Vec2,
  pts: readonly Vec2[],
): { point: Vec2; dist: number; segIdx: number; tangent: Vec2 } {
  let bestDist = Infinity;
  let bestPt: Vec2 = pts[0]!;
  let bestSeg = 1;
  let bestTan: Vec2 = [1, 0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = closestPointOnSegment(pt, a, b);
    const d = dist(pt, c);
    if (d < bestDist) {
      bestDist = d;
      bestPt = c;
      bestSeg = i;
      const len = dist(a, b) || 1;
      bestTan = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    }
  }
  return { point: bestPt, dist: bestDist, segIdx: bestSeg, tangent: bestTan };
}

function insertPointOnPolyline(pts: Vec2[], pt: Vec2): Vec2[] {
  const rounded: Vec2 = [round1(pt[0]), round1(pt[1])];
  for (const existing of pts) {
    if (dist(existing, rounded) <= 0.6) return pts;
  }
  let bestSeg = 1;
  let bestDist = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const c = closestPointOnSegment(rounded, pts[i - 1]!, pts[i]!);
    const d = dist(rounded, c);
    if (d < bestDist) {
      bestDist = d;
      bestSeg = i;
    }
  }
  const out = [...pts];
  out.splice(bestSeg, 0, rounded);
  return roundPoints(out);
}

/**
 * Collapses parallel dual-carriageway edges (e.g. Strand, Lancaster Place, Northumberland Ave,
 * Victoria Embankment, Waterloo Bridge, Belvedere Rd) separated by <= MAX_DUAL_GAP into unified
 * two-way centerlines when no buildings, parks, or water lie in between.
 */
interface DualRewire {
  oldA: Vec2[];
  oldB: Vec2[];
  fromPts: Vec2[];
  target: GraphEdge;
}

function collapseDualCarriageways(
  edges: GraphEdge[],
  blockedBetween: PolyIndex,
  nextId: () => number,
): GraphEdge[] {
  let current = mergeDegreeTwo(edges, nextId, false);
  for (let pass = 0; pass < 3; pass++) {
    const res = collapseDualPass(current, blockedBetween, nextId);
    current = res.edges;
    current = splitAtSharedNodes(current, nextId);
    current = mergeDegreeTwo(current, nextId, false);
  }
  return current;
}

function collapseDualPass(
  edges: GraphEdge[],
  blockedBetween: PolyIndex,
  nextId: () => number,
): { edges: GraphEdge[]; rewires: DualRewire[] } {
  const retired = new Set<number>();
  const replacements: GraphEdge[] = [];
  const rewires: DualRewire[] = [];

  const sorted = [...edges].sort((a, b) => polylineLength(b.points) - polylineLength(a.points));

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    if (retired.has(a.id) || a.kind === "service" || a.kind === "pedestrian") continue;
    const lenA = polylineLength(a.points);
    if (lenA < MIN_DUAL_OVERLAP) continue;
    const samplesA = samplePolylinePoints(a.points, 5);

    let bestPartner: GraphEdge | undefined;
    let bestScore = Infinity;

    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (retired.has(b.id) || b.kind === "pedestrian") continue;
      if (b.bridge !== a.bridge || (b.level ?? 0) !== (a.level ?? 0)) continue;
      if (b.kind === "service" && a.name !== b.name) continue;
      if (a.name && b.name && a.name !== b.name) continue;
      const lenB = polylineLength(b.points);
      if (lenB < 6) continue;

      // Require both endpoints (and midpoint) of b to lie perpendicularly abreast of a
      // (alongDist <= 2.5) so continuing end-to-end segments of the same street aren't retired.
      const alongDist = (pt: Vec2, hit: { point: Vec2; tangent: Vec2 }): number =>
        Math.abs((pt[0] - hit.point[0]) * hit.tangent[0] + (pt[1] - hit.point[1]) * hit.tangent[1]);
      const hitB0 = closestOnPolyline(b.points[0]!, a.points);
      const hitB1 = closestOnPolyline(b.points.at(-1)!, a.points);
      if (
        hitB0.dist > MAX_DUAL_GAP ||
        alongDist(b.points[0]!, hitB0) > 2.5 ||
        hitB1.dist > MAX_DUAL_GAP ||
        alongDist(b.points.at(-1)!, hitB1) > 2.5
      ) {
        continue;
      }
      const bMid = b.points[Math.floor(b.points.length / 2)]!;
      const hitBMid = closestOnPolyline(bMid, a.points);
      if (hitBMid.dist > MAX_DUAL_GAP || alongDist(bMid, hitBMid) > 2.5) continue;

      const bSamples = samplePolylinePoints(b.points, 5);
      let matched = 0;
      let distSum = 0;
      let blocked = false;
      for (let k = 0; k < bSamples.length; k++) {
        const p = bSamples[k]!;
        const hit = closestOnPolyline(p, a.points);
        if (hit.dist > MAX_DUAL_GAP || alongDist(p, hit) > 2.5) continue;
        const pPrev = bSamples[Math.max(0, k - 1)]!;
        const pNext = bSamples[Math.min(bSamples.length - 1, k + 1)]!;
        const bLen = dist(pPrev, pNext) || 1;
        const bx = (pNext[0] - pPrev[0]) / bLen;
        const by = (pNext[1] - pPrev[1]) / bLen;
        if (Math.abs(bx * hit.tangent[0] + by * hit.tangent[1]) < 0.86) continue;
        // Check that midpoint between carriageways is free of buildings/parks/water.
        for (const f of [0.3, 0.5, 0.7]) {
          const mx = p[0] + (hit.point[0] - p[0]) * f;
          const my = p[1] + (hit.point[1] - p[1]) * f;
          if (blockedBetween.contains(mx, my)) {
            blocked = true;
            break;
          }
        }
        if (blocked) break;
        matched++;
        distSum += hit.dist;
      }
      if (blocked) continue;
      const overlapLen = (matched / bSamples.length) * lenB;
      if (overlapLen < Math.min(MIN_DUAL_OVERLAP, lenB * 0.6)) continue;
      if (matched < bSamples.length * 0.78) continue;

      // Require same street name OR both oneway (or overlapping same-road duplicates like Belvedere Rd)
      const avgDist = distSum / matched;
      const sameName = Boolean(a.name && b.name && a.name === b.name);
      const bothOneway = Boolean(a.oneway && b.oneway);
      if (!sameName && !bothOneway && avgDist > 6) continue;

      if (avgDist < bestScore) {
        bestScore = avgDist;
        bestPartner = b;
      }
    }

    if (!bestPartner) continue;
    const b = bestPartner;
    retired.add(a.id);
    retired.add(b.id);

    // Build merged centerline along the primary (longer) edge A by shifting each vertex of A
    // halfway toward its closest point on B (when within MAX_DUAL_GAP), preserving shared endpoints.
    const mergedPts: Vec2[] = a.points.map((pt, idx) => {
      const hit = closestOnPolyline(pt, b.points);
      if (hit.dist > MAX_DUAL_GAP) return pt;
      const alongErr = Math.abs(
        (pt[0] - hit.point[0]) * hit.tangent[0] + (pt[1] - hit.point[1]) * hit.tangent[1],
      );
      if (alongErr > 3.0) return pt;
      const isEndpoint = idx === 0 || idx === a.points.length - 1;
      if (isEndpoint && dist(pt, hit.point) < 1.5) return pt;
      return [round1((pt[0] + hit.point[0]) * 0.5), round1((pt[1] + hit.point[1]) * 0.5)];
    });

    const kind: RoadKind = RANK[a.kind] >= RANK[b.kind] ? a.kind : b.kind;
    let oneway: true | undefined;
    let lanesForward: number;
    let lanesBackward: number;

    if (a.oneway && b.oneway) {
      // Determine relative direction via midpoint tangents.
      const midA = a.points[Math.floor(a.points.length / 2)]!;
      const hitB = closestOnPolyline(midA, b.points);
      const hitA = closestOnPolyline(hitB.point, a.points);
      const opposite = hitA.tangent[0] * hitB.tangent[0] + hitA.tangent[1] * hitB.tangent[1] < 0;
      if (opposite) {
        oneway = undefined;
        lanesForward = Math.min(2, a.lanesForward);
        lanesBackward = Math.min(2, b.lanesForward);
      } else {
        oneway = true;
        lanesForward = Math.min(2, Math.max(a.lanesForward, b.lanesForward));
        lanesBackward = 0;
      }
    } else if (!a.oneway && !b.oneway) {
      oneway = undefined;
      lanesForward = Math.min(2, Math.max(a.lanesForward, b.lanesForward));
      lanesBackward = Math.min(2, Math.max(a.lanesBackward, b.lanesBackward));
    } else {
      // One two-way + one one-way overlapping (e.g. Belvedere Rd): merge to two-way.
      oneway = undefined;
      lanesForward = Math.min(2, Math.max(a.lanesForward, b.lanesForward));
      lanesBackward = Math.min(2, Math.max(1, a.lanesBackward, b.lanesBackward));
    }

    const merged: GraphEdge = {
      id: nextId(),
      osmId: a.osmId,
      kind,
      width: canonicalWidth(kind, lanesForward, lanesBackward, Boolean(oneway)),
      bridge: a.bridge,
      ...(a.parapets === false ? { parapets: false as const } : {}),
      ...(oneway ? { oneway } : {}),
      lanesForward,
      lanesBackward,
      ...(a.level !== undefined ? { level: a.level } : {}),
      ...(a.name || b.name ? { name: a.name ?? b.name } : {}),
      points: roundPoints(mergedPts),
    };
    replacements.push(merged);
    rewires.push({
      oldA: a.points,
      oldB: b.points,
      fromPts: [...a.points, ...b.points],
      target: merged,
    });

    // Preserve any un-collapsed tail of B extending far past A.
    void samplesA;
  }

  if (retired.size === 0) return { edges, rewires };

  const matchesRewire = (pt: Vec2, rw: DualRewire): boolean =>
    rw.fromPts.some((fp) => dist(pt, fp) <= 2.0) ||
    closestOnPolyline(pt, rw.oldA).dist <= 1.5 ||
    closestOnPolyline(pt, rw.oldB).dist <= 1.5;

  const kept: GraphEdge[] = [];
  for (const e of edges) {
    if (retired.has(e.id)) continue;
    const pts = [...e.points];
    let dropCrossConnector = false;
    for (const rw of rewires) {
      const { target, oldA, oldB } = rw;
      const p0 = pts[0]!;
      const p1 = pts.at(-1)!;
      const startMatch = matchesRewire(p0, rw);
      const endMatch = matchesRewire(p1, rw);
      if (startMatch && endMatch && polylineLength(pts) <= 22) {
        const d0A = closestOnPolyline(p0, oldA).dist;
        const d0B = closestOnPolyline(p0, oldB).dist;
        const d1A = closestOnPolyline(p1, oldA).dist;
        const d1B = closestOnPolyline(p1, oldB).dist;
        const crosses =
          (d0A <= 1.5 && d1B <= 1.5 && d0B > 2.5 && d1A > 2.5) ||
          (d0B <= 1.5 && d1A <= 1.5 && d0A > 2.5 && d1B > 2.5);
        const len = dist(p0, p1) || 1;
        const hitMid = closestOnPolyline(
          [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5],
          target.points,
        );
        const par = Math.abs(
          ((p1[0] - p0[0]) / len) * hitMid.tangent[0] + ((p1[1] - p0[1]) / len) * hitMid.tangent[1],
        );
        if (crosses && par < 0.72 && (!e.name || !target.name || e.name === target.name)) {
          dropCrossConnector = true;
          break;
        }
      }
      if (startMatch) {
        const snap = closestOnPolyline(pts[0]!, target.points);
        if (snap.dist <= MAX_DUAL_GAP) {
          const snapped: Vec2 = [round1(snap.point[0]), round1(snap.point[1])];
          pts[0] = snapped;
          target.points = insertPointOnPolyline(target.points, snapped);
        }
      }
      if (endMatch) {
        const snap = closestOnPolyline(pts.at(-1)!, target.points);
        if (snap.dist <= MAX_DUAL_GAP) {
          const snapped: Vec2 = [round1(snap.point[0]), round1(snap.point[1])];
          pts[pts.length - 1] = snapped;
          target.points = insertPointOnPolyline(target.points, snapped);
        }
      }
    }
    if (!dropCrossConnector && polylineLength(pts) >= 0.5) {
      kept.push({ ...e, points: roundPoints(pts) });
    }
  }

  return { edges: [...kept, ...replacements], rewires };
}

/**
 * Reconnects major/minor dead-ends that terminate at pedestrianized plazas (e.g. Wellington St at
 * Strand Aldwych, Southampton St at Strand) so traffic and roads flow continuously into arterials.
 */
function reconnectPlazaBreaks(
  edges: GraphEdge[],
  pedestrianLines: readonly Vec2[][],
  plazas: readonly Vec2[][],
  blocked: PolyIndex,
  bounds: Rect,
  nextId: () => number,
  protectedNames: ReadonlySet<string> = new Set(),
): GraphEdge[] {
  const plazaIndex = makePolyIndex(plazas);
  const nearEdge = (p: Vec2): boolean =>
    p[0] <= bounds.minX + 5 ||
    p[0] >= bounds.maxX - 5 ||
    p[1] <= bounds.minY + 5 ||
    p[1] >= bounds.maxY - 5;

  const deg = new Map<string, number>();
  for (const e of edges) {
    deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
    deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
  }

  const out = [...edges];
  const splitInsertions: { edge: GraphEdge; pt: Vec2 }[] = [];

  for (const e of edges) {
    if (e.bridge || (e.kind !== "major" && e.kind !== "minor")) continue;
    if (e.name && protectedNames.has(e.name)) continue;
    for (const atStart of [true, false]) {
      const end = atStart ? e.points[0]! : e.points.at(-1)!;
      if ((deg.get(keyOf(end)) ?? 0) !== 1 || nearEdge(end)) continue;
      const nb = atStart ? e.points[1]! : e.points.at(-2)!;
      const len = dist(nb, end) || 1;
      const ux = (end[0] - nb[0]) / len;
      const uy = (end[1] - nb[1]) / len;

      // 1) Check if an OSM pedestrian way starts near `end` and connects to another drivable edge.
      let connectedPts: Vec2[] | undefined;
      let targetEdge: GraphEdge | undefined;
      let landingPt: Vec2 | undefined;

      for (const ped of pedestrianLines) {
        const hitStart = closestOnPolyline(end, ped);
        if (hitStart.dist > 4) continue;
        for (const cand of [ped[0]!, ped.at(-1)!]) {
          if (dist(cand, end) < 3) continue;
          for (const target of out) {
            if (target === e || target.bridge || target.kind === "pedestrian") continue;
            const hit = closestOnPolyline(cand, target.points);
            if (hit.dist <= 6 && dist(end, hit.point) <= PLAZA_MAX_BRIDGE) {
              const pathPts = roundPoints([end, hit.point]);
              if (
                samplePolylinePoints(pathPts, 2).every(
                  (sp, idx, arr) =>
                    idx === 0 || idx === arr.length - 1 || !blocked.contains(sp[0], sp[1]),
                )
              ) {
                connectedPts = pathPts;
                targetEdge = target;
                landingPt = [round1(hit.point[0]), round1(hit.point[1])];
                break;
              }
            }
          }
          if (connectedPts) break;
        }
        if (connectedPts) break;
      }

      // 2) Fallback: if `end` sits on/near a plaza, project forward up to 42 m to nearest major/minor edge.
      if (!connectedPts && plazaIndex.contains(end[0] + ux * 2, end[1] + uy * 2)) {
        let bestDist = 42;
        for (const target of out) {
          if (
            target === e ||
            target.bridge ||
            target.kind === "pedestrian" ||
            target.kind === "service"
          ) {
            continue;
          }
          const hit = closestOnPolyline([end[0] + ux * 20, end[1] + uy * 20], target.points);
          const d = dist(end, hit.point);
          if (d >= 4 && d <= bestDist) {
            const tx = (hit.point[0] - end[0]) / d;
            const ty = (hit.point[1] - end[1]) / d;
            if (tx * ux + ty * uy >= 0.35) {
              const pathPts = roundPoints([end, [round1(hit.point[0]), round1(hit.point[1])]]);
              if (
                samplePolylinePoints(pathPts, 2).every(
                  (sp, idx, arr) =>
                    idx === 0 || idx === arr.length - 1 || !blocked.contains(sp[0], sp[1]),
                )
              ) {
                bestDist = d;
                connectedPts = pathPts;
                targetEdge = target;
                landingPt = [round1(hit.point[0]), round1(hit.point[1])];
              }
            }
          }
        }
      }

      if (connectedPts && targetEdge && landingPt && connectedPts.length >= 2) {
        out.push({
          id: nextId(),
          osmId: e.osmId,
          kind: "minor",
          width: canonicalWidth("minor", 1, 1, false),
          bridge: false,
          lanesForward: 1,
          lanesBackward: 1,
          ...(e.name ? { name: e.name } : {}),
          points: connectedPts,
        });
        splitInsertions.push({ edge: targetEdge, pt: landingPt });
        deg.set(keyOf(end), 2);
      }
    }
  }

  for (const { edge, pt } of splitInsertions) {
    edge.points = insertPointOnPolyline(edge.points, pt);
  }
  return splitAtSharedNodes(out, nextId);
}

/**
 * Collapses tightly clustered intersection nodes (like Strand/Aldwych/Lancaster Place)
 * into single canonical nodes while preserving real city blocks and large roundabouts.
 */
function consolidateIntersections(
  edges: GraphEdge[],
  blocked: PolyIndex,
  nextId: () => number,
): GraphEdge[] {
  const nodes = new Map<string, { point: Vec2; weight: number; deg: number; level: number }>();
  const ensure = (p: Vec2, w: number, level: number) => {
    const k = keyOf(p);
    const n = nodes.get(k) ?? { point: p, weight: 0, deg: 0, level };
    n.deg++;
    n.weight = Math.max(n.weight, w);
    nodes.set(k, n);
  };
  for (const e of edges) {
    if (e.bridge) continue;
    ensure(e.points[0]!, e.width, e.level ?? 0);
    ensure(e.points.at(-1)!, e.width, e.level ?? 0);
  }

  const jKeys = [...nodes.entries()].filter(([, n]) => n.deg >= 3).map(([k]) => k);
  if (jKeys.length <= 1) return edges;

  const idxOf = new Map(jKeys.map((k, i) => [k, i]));
  const parent = jKeys.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (const e of edges) {
    if (e.bridge || e.kind === "service") continue;
    const ia = idxOf.get(keyOf(e.points[0]!));
    const ib = idxOf.get(keyOf(e.points.at(-1)!));
    if (
      ia !== undefined &&
      ib !== undefined &&
      ia !== ib &&
      polylineLength(e.points) <= CLUSTER_EDGE_LEN
    ) {
      if (nodes.get(jKeys[ia]!)!.level === nodes.get(jKeys[ib]!)!.level) unite(ia, ib);
    }
  }
  for (let i = 0; i < jKeys.length; i++) {
    const na = nodes.get(jKeys[i]!)!;
    for (let j = i + 1; j < jKeys.length; j++) {
      const nb = nodes.get(jKeys[j]!)!;
      if (na.level === nb.level && dist(na.point, nb.point) <= CLUSTER_NODE_DIST) unite(i, j);
    }
  }

  const clusters = new Map<number, string[]>();
  jKeys.forEach((k, i) => {
    const r = find(i);
    const list = clusters.get(r) ?? [];
    list.push(k);
    clusters.set(r, list);
  });

  const remap = new Map<string, { centre: Vec2; radius: number }>();
  for (const keys of clusters.values()) {
    if (keys.length < 2) continue;
    const pts = keys.map((k) => nodes.get(k)!.point);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const diam = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (diam > MAX_CLUSTER_DIAM) continue;
    let wx = 0;
    let wy = 0;
    let wSum = 0;
    for (const k of keys) {
      const n = nodes.get(k)!;
      wx += n.point[0] * n.weight;
      wy += n.point[1] * n.weight;
      wSum += n.weight;
    }
    const centre: Vec2 = [round1(wx / wSum), round1(wy / wSum)];
    if (blocked.contains(centre[0], centre[1])) continue;
    // Skip if cluster wraps a large roundabout/plaza area.
    const boxArea = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (boxArea > MAX_CLUSTER_LOOP_AREA) continue;
    for (const k of keys) remap.set(k, { centre, radius: diam * 0.5 });
  }

  if (remap.size === 0) return edges;

  const out: GraphEdge[] = [];
  const seenEdge = new Set<string>();
  for (const e of edges) {
    if (e.bridge) {
      out.push(e);
      continue;
    }
    const m0 = remap.get(keyOf(e.points[0]!));
    const m1 = remap.get(keyOf(e.points.at(-1)!));
    if (m0 && m1 && samePt(m0.centre, m1.centre)) continue;

    let pts = [...e.points];
    if (m0) {
      while (pts.length > 2 && dist(pts[1]!, m0.centre) < m0.radius * 0.65) pts.splice(1, 1);
      pts[0] = m0.centre;
    }
    if (m1) {
      while (pts.length > 2 && dist(pts.at(-2)!, m1.centre) < m1.radius * 0.65) {
        pts.splice(pts.length - 2, 1);
      }
      pts[pts.length - 1] = m1.centre;
    }
    pts = roundPoints(pts);
    if (pts.length < 2 || polylineLength(pts) < 1.0) continue;
    const fwd = `${keyOf(pts[0]!)}>${keyOf(pts.at(-1)!)}:${e.kind}`;
    const rev = `${keyOf(pts.at(-1)!)}>${keyOf(pts[0]!)}:${e.kind}`;
    if (pts.length === 2 && (seenEdge.has(fwd) || seenEdge.has(rev))) continue;
    seenEdge.add(fwd);
    out.push({ ...e, id: nextId(), points: pts });
  }
  return out;
}

function snapTightDangling(
  edges: GraphEdge[],
  maxGap = DANGLING_SNAP_GAP,
  minDot = 0.35,
): GraphEdge[] {
  const deg = new Map<string, number>();
  for (const e of edges) {
    for (const k of new Set(e.points.map(keyOf))) deg.set(k, (deg.get(k) ?? 0) + 1);
  }
  const copy = edges.map((e) => ({ ...e, points: [...e.points] }));
  for (const e of copy) {
    for (const atStart of [true, false]) {
      const idx = atStart ? 0 : e.points.length - 1;
      const end = e.points[idx]!;
      if ((deg.get(keyOf(end)) ?? 0) > 1) continue;
      const nb = atStart ? e.points[1]! : e.points.at(-2)!;
      const len = dist(nb, end) || 1;
      const ox = (end[0] - nb[0]) / len;
      const oy = (end[1] - nb[1]) / len;
      let best: { target: GraphEdge; pt: Vec2; d: number } | undefined;
      for (const other of copy) {
        if (other === e || other.bridge !== e.bridge || (other.level ?? 0) !== (e.level ?? 0)) {
          continue;
        }
        const hit = closestOnPolyline(end, other.points);
        if (hit.dist >= other.width / 2 + maxGap) continue;
        if (hit.dist > other.width / 2) {
          const tx = (hit.point[0] - end[0]) / hit.dist;
          const ty = (hit.point[1] - end[1]) / hit.dist;
          if (tx * ox + ty * oy <= minDot) continue;
        }
        if (!best || hit.dist < best.d) best = { target: other, pt: hit.point, d: hit.dist };
      }
      if (best) {
        const snapped: Vec2 = [round1(best.pt[0]), round1(best.pt[1])];
        const existing = best.target.points.find((q) => dist(q, snapped) <= 0.8);
        const targetPt: Vec2 = existing ?? snapped;
        e.points[idx] = targetPt;
        if (!existing) {
          best.target.points = insertPointOnPolyline(best.target.points, targetPt);
        }
        deg.set(keyOf(targetPt), (deg.get(keyOf(targetPt)) ?? 1) + 1);
      }
    }
  }
  return copy;
}

function snapCloseNodes(
  edges: GraphEdge[],
  maxDist = 0.6,
  protectedEnds: readonly Vec2[] = [],
  blockedBetween?: PolyIndex,
): GraphEdge[] {
  const byLevel = new Map<string, Vec2>();
  const copy = edges.map((e) => ({ ...e, points: [...e.points] }));
  const bucketKey = (p: Vec2, e: GraphEdge) => `${e.bridge ? 1 : 0}:${e.level ?? 0}:${keyOf(p)}`;
  const isProtected = (p: Vec2): boolean => protectedEnds.some((q) => dist(p, q) <= 0.5);
  const canon = new Map<string, Vec2>();
  const deg = new Map<string, number>();
  const pts: { pt: Vec2; bridge: boolean; level: number; key: string }[] = [];
  for (const e of copy) {
    for (const p of [e.points[0]!, e.points.at(-1)!]) {
      const k = bucketKey(p, e);
      deg.set(k, (deg.get(k) ?? 0) + 1);
      if (!byLevel.has(k)) {
        byLevel.set(k, p);
        pts.push({ pt: p, bridge: e.bridge, level: e.level ?? 0, key: k });
      }
    }
  }
  pts.sort((a, b) => {
    const pa = isProtected(a.pt) ? 1 : 0;
    const pb = isProtected(b.pt) ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return (deg.get(b.key) ?? 0) - (deg.get(a.key) ?? 0);
  });
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const target = canon.get(a.key) ?? a.pt;
    canon.set(a.key, target);
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j]!;
      if (a.bridge !== b.bridge || a.level !== b.level) continue;
      if (canon.has(b.key) || isProtected(b.pt)) continue;
      if (dist(target, b.pt) > maxDist) continue;
      if (blockedBetween?.contains((target[0] + b.pt[0]) * 0.5, (target[1] + b.pt[1]) * 0.5)) {
        continue;
      }
      canon.set(b.key, target);
    }
  }
  return copy.flatMap((e) => {
    const p0 = canon.get(bucketKey(e.points[0]!, e)) ?? e.points[0]!;
    const p1 = canon.get(bucketKey(e.points.at(-1)!, e)) ?? e.points.at(-1)!;
    const next = [...e.points];
    next[0] = p0;
    next[next.length - 1] = p1;
    const clean = roundPoints(next);
    return clean.length >= 2 && polylineLength(clean) >= 0.5 ? [{ ...e, points: clean }] : [];
  });
}

function polylinePointAtFraction(pts: readonly Vec2[], frac: number): Vec2 {
  if (pts.length === 0) return [0, 0];
  if (pts.length === 1 || frac <= 0) return pts[0]!;
  if (frac >= 1) return pts.at(-1)!;
  const total = polylineLength(pts);
  if (total < 1e-6) return pts[0]!;
  const target = total * frac;
  let travelled = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = dist(a, b);
    if (travelled + len >= target && len > 0) {
      const t = (target - travelled) / len;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    travelled += len;
  }
  return pts.at(-1)!;
}

function dedupeDuplicateEdges(edges: GraphEdge[], blockedBetween?: PolyIndex): GraphEdge[] {
  const byPair = new Map<string, GraphEdge[]>();
  const kept: GraphEdge[] = [];
  const sameCorridor = (a: GraphEdge, b: GraphEdge): boolean => {
    for (const frac of [0.25, 0.5, 0.75]) {
      const p = polylinePointAtFraction(a.points, frac);
      const hit = closestOnPolyline(p, b.points);
      if (hit.dist > 16.0) return false;
      if (
        hit.dist > 2.5 &&
        blockedBetween?.contains((p[0] + hit.point[0]) * 0.5, (p[1] + hit.point[1]) * 0.5)
      ) {
        return false;
      }
    }
    const mo = polylinePointAtFraction(b.points, 0.5);
    const hitO = closestOnPolyline(mo, a.points);
    if (hitO.dist > 16.0) return false;
    if (
      hitO.dist > 2.5 &&
      blockedBetween?.contains((mo[0] + hitO.point[0]) * 0.5, (mo[1] + hitO.point[1]) * 0.5)
    ) {
      return false;
    }
    return true;
  };
  for (const e of edges) {
    if (e.bridge || e.points.length < 2) {
      kept.push(e);
      continue;
    }
    const k0 = keyOf(e.points[0]!);
    const k1 = keyOf(e.points.at(-1)!);
    if (k0 === k1 && polylineLength(e.points) < 25) continue;
    const pairKey = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
    const group = byPair.get(pairKey) ?? [];
    const dup = group.find(
      (other) => (other.level ?? 0) === (e.level ?? 0) && sameCorridor(e, other),
    );
    if (dup) {
      if (e.oneway && dup.oneway) {
        const lenA = polylineLength(dup.points);
        const sameDir = dist(e.points[0]!, dup.points[0]!) < 1.0 && lenA > 0;
        if (!sameDir) {
          const basePts = dup.points.length >= e.points.length ? dup.points : e.points;
          const otherPts = basePts === dup.points ? e.points : dup.points;
          dup.points = roundPoints(
            basePts.map((v, idx) => {
              if (idx === 0 || idx === basePts.length - 1) return v;
              const hit = closestOnPolyline(v, otherPts).point;
              return [(v[0] + hit[0]) * 0.5, (v[1] + hit[1]) * 0.5] as Vec2;
            }),
          );
          delete dup.oneway;
          dup.lanesBackward = Math.max(1, dup.lanesBackward, e.lanesForward);
          dup.lanesForward = Math.max(1, dup.lanesForward);
        }
      } else {
        if (dup.oneway && !e.oneway) dup.points = [...e.points];
        delete dup.oneway;
        dup.lanesForward = Math.max(1, dup.lanesForward, e.lanesForward);
        dup.lanesBackward = Math.max(1, dup.lanesBackward, e.lanesBackward);
      }
      dup.kind = RANK[e.kind] > RANK[dup.kind] ? e.kind : dup.kind;
      dup.width = Math.max(
        dup.width,
        e.width,
        canonicalWidth(dup.kind, dup.lanesForward, dup.lanesBackward, Boolean(dup.oneway)),
      );
      if (!dup.name && e.name) dup.name = e.name;
      continue;
    }
    group.push(e);
    byPair.set(pairKey, group);
    kept.push(e);
  }
  return kept;
}

const unitVec = (a: Vec2, b: Vec2): Vec2 => {
  const len = dist(a, b) || 1;
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
};

function stripHairpins(pts: readonly Vec2[]): Vec2[] {
  let out = roundPoints([...pts]);
  let changed = true;
  while (changed && out.length >= 3) {
    changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1]!;
      const v = out[i]!;
      const b = out[i + 1]!;
      const lenIn = dist(a, v);
      const lenOut = dist(v, b);
      if (lenIn < 1e-4 || lenOut < 1e-4) {
        out.splice(i, 1);
        changed = true;
        break;
      }
      const u1 = unitVec(a, v);
      const u2 = unitVec(v, b);
      const dot = u1[0] * u2[0] + u1[1] * u2[1];
      if (dot < -0.2 || (dot < 0.2 && Math.min(lenIn, lenOut) < 10.0)) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
    if (changed) out = roundPoints(out);
  }
  return out;
}

function attachBridgeEnd(pts: readonly Vec2[], atStart: boolean, be: Vec2, bDir: Vec2): Vec2[] {
  const work = atStart ? [...pts].reverse() : [...pts];
  if (work.length === 0) return [be];
  if (dist(work.at(-1)!, be) <= 4.0) {
    work[work.length - 1] = be;
  } else {
    work.push(be);
  }
  while (work.length >= 3) {
    const prev = work[work.length - 2]!;
    const prev2 = work[work.length - 3]!;
    const dPrev = dist(prev, be);
    if (dPrev > 16.0) break;
    const along = (prev[0] - be[0]) * bDir[0] + (prev[1] - be[1]) * bDir[1];
    const u1 = unitVec(prev2, prev);
    const u2 = unitVec(prev, be);
    const dot = u1[0] * u2[0] + u1[1] * u2[1];
    if (along <= 0.5 || dot < 0.35) {
      work.splice(work.length - 2, 1);
    } else {
      break;
    }
  }
  const clean = stripHairpins(work);
  return roundPoints(atStart ? clean.reverse() : clean);
}

function chordSafe(
  a: Vec2,
  b: Vec2,
  origSub: readonly Vec2[],
  clearance: number,
  blocked: PolyIndex,
): boolean {
  const chordLen = dist(a, b);
  if (chordLen < 1e-4) return true;
  const steps = Math.max(4, Math.ceil(chordLen / 2.0));
  const ux = (b[0] - a[0]) / chordLen;
  const uy = (b[1] - a[1]) / chordLen;
  const px = -uy;
  const py = ux;
  const offsets = clearance > 0 ? [0, clearance, -clearance] : [0];
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const cx = a[0] + (b[0] - a[0]) * t;
    const cy = a[1] + (b[1] - a[1]) * t;
    let origPt: Vec2 | undefined;
    for (const off of offsets) {
      const tx = cx + px * off;
      const ty = cy + py * off;
      if (!blocked.contains(tx, ty)) continue;
      origPt ??= closestOnPolyline([cx, cy], origSub).point;
      const origHit =
        blocked.contains(origPt[0] + px * off, origPt[1] + py * off) ||
        blocked.contains(origPt[0], origPt[1]);
      if (!origHit) return false;
    }
  }
  return true;
}

function straightenPolylineSafe(
  pts: readonly Vec2[],
  tol: number,
  clearance: number,
  blocked: PolyIndex,
): Vec2[] {
  const base = stripHairpins(pts);
  if (base.length <= 2) return base;
  const dp = (lo: number, hi: number): Vec2[] => {
    if (hi - lo <= 1) return [base[lo]!, base[hi]!];
    const a = base[lo]!;
    const b = base[hi]!;
    let maxIdx = -1;
    let maxD = -1;
    for (let i = lo + 1; i < hi; i++) {
      const p = base[i]!;
      const d = dist(p, closestPointOnSegment(p, a, b));
      if (d > maxD) {
        maxD = d;
        maxIdx = i;
      }
    }
    if (maxD <= tol && chordSafe(a, b, base.slice(lo, hi + 1), clearance, blocked)) {
      return [a, b];
    }
    const left = dp(lo, maxIdx);
    const right = dp(maxIdx, hi);
    return [...left, ...right.slice(1)];
  };
  let out = dp(0, base.length - 1);
  for (let pass = 0; pass < 2; pass++) {
    const nextOut: Vec2[] = [out[0]!];
    for (let i = 1; i < out.length - 1; i++) {
      const prev = nextOut[nextOut.length - 1]!;
      const cur = out[i]!;
      const nxt = out[i + 1]!;
      const u1 = unitVec(prev, cur);
      const u2 = unitVec(cur, nxt);
      if (u1[0] * u2[0] + u1[1] * u2[1] > 0.75) {
        const cand: Vec2 = [
          0.25 * prev[0] + 0.5 * cur[0] + 0.25 * nxt[0],
          0.25 * prev[1] + 0.5 * cur[1] + 0.25 * nxt[1],
        ];
        if (
          chordSafe(prev, cand, [prev, cur], clearance, blocked) &&
          chordSafe(cand, nxt, [cur, nxt], clearance, blocked)
        ) {
          nextOut.push(cand);
          continue;
        }
      }
      nextOut.push(cur);
    }
    nextOut.push(out.at(-1)!);
    out = nextOut;
  }
  return roundPoints(out);
}

function snapSurfaceBridgeLandings(
  edges: GraphEdge[],
  bridges: readonly GraphEdge[],
  bridgeRewires: readonly DualRewire[],
  extendUnconnected = false,
): GraphEdge[] {
  const bridgeEnds: { end: Vec2; name?: string; dir: Vec2 }[] = [];
  for (const b of bridges) {
    if (b.points.length < 2) continue;
    bridgeEnds.push({
      end: b.points[0]!,
      name: b.name,
      dir: unitVec(b.points[1]!, b.points[0]!),
    });
    bridgeEnds.push({
      end: b.points.at(-1)!,
      name: b.name,
      dir: unitVec(b.points.at(-2)!, b.points.at(-1)!),
    });
  }
  const snapToNearestBridgeEnd = (pt: Vec2): { end: Vec2; dir: Vec2 } | undefined => {
    let best: { end: Vec2; dir: Vec2 } | undefined;
    let bestD = Infinity;
    for (const { end: be, dir } of bridgeEnds) {
      const d = dist(pt, be);
      if (d <= MAX_DUAL_GAP && d < bestD) {
        bestD = d;
        best = { end: be, dir };
      }
    }
    return best;
  };
  let out = edges.map((e) => {
    let pts = [...e.points];
    for (const atStart of [true, false]) {
      const p = atStart ? pts[0]! : pts.at(-1)!;
      let matched: { end: Vec2; dir: Vec2 } | undefined;
      for (const rw of bridgeRewires) {
        const oldEnds = [rw.oldA[0]!, rw.oldA.at(-1)!, rw.oldB[0]!, rw.oldB.at(-1)!];
        if (oldEnds.some((oe) => dist(p, oe) <= 2.5) && rw.target.points.length >= 2) {
          const be0 = rw.target.points[0]!;
          const be1 = rw.target.points.at(-1)!;
          matched =
            dist(p, be0) <= dist(p, be1)
              ? { end: be0, dir: unitVec(rw.target.points[1]!, be0) }
              : { end: be1, dir: unitVec(rw.target.points.at(-2)!, be1) };
          break;
        }
      }
      if (!matched) {
        const nearBe = snapToNearestBridgeEnd(p);
        if (nearBe && dist(p, nearBe.end) <= 4.0) matched = nearBe;
      }
      if (matched) {
        pts = attachBridgeEnd(pts, atStart, matched.end, matched.dir);
      }
    }
    return { ...e, points: roundPoints(pts) };
  });

  if (!extendUnconnected) return out;

  // Ensure every bridge landing connects to a nearby degree-1 or major approach surface edge.
  const deg = new Map<string, number>();
  for (const e of out) {
    deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
    deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
  }
  out = out.map((e) => ({ ...e, points: [...e.points] }));
  for (const { end: be, name: bName, dir: bDir } of bridgeEnds) {
    const alreadyConnected = out.some(
      (e) => dist(e.points[0]!, be) <= 0.25 || dist(e.points.at(-1)!, be) <= 0.25,
    );
    if (alreadyConnected) continue;
    let best: { edge: GraphEdge; atStart: boolean; d: number } | undefined;
    for (const e of out) {
      if (e.kind === "service") continue;
      for (const atStart of [true, false]) {
        const ep = atStart ? e.points[0]! : e.points.at(-1)!;
        const d = dist(ep, be);
        if (d > 35) continue;
        const epDeg = deg.get(keyOf(ep)) ?? 0;
        const nb = atStart ? e.points[1]! : e.points.at(-2)!;
        const len = dist(nb, ep) || 1;
        const dot =
          ((be[0] - ep[0]) / (d || 1)) * ((ep[0] - nb[0]) / len) +
          ((be[1] - ep[1]) / (d || 1)) * ((ep[1] - nb[1]) / len);
        const matchesName = Boolean(bName && e.name && e.name === bName);
        if (!matchesName && !(epDeg === 1 && dot > 0.35) && !(e.kind === "major" && d <= 12))
          continue;
        if (!best || d < best.d) best = { edge: e, atStart, d };
      }
    }
    if (best) {
      const { edge, atStart } = best;
      edge.points = attachBridgeEnd(edge.points, atStart, be, bDir);
    }
  }
  return out;
}

function smoothCornerChain(pts: readonly Vec2[]): Vec2[] {
  if (pts.length < 3) return [...pts];
  const out: Vec2[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const v = pts[i]!;
    const b = pts[i + 1]!;
    const lenIn = dist(a, v);
    const lenOut = dist(v, b);
    if (lenIn < 1e-4 || lenOut < 1e-4) {
      out.push(v);
      continue;
    }
    const dx1 = (v[0] - a[0]) / lenIn;
    const dy1 = (v[1] - a[1]) / lenIn;
    const dx2 = (b[0] - v[0]) / lenOut;
    const dy2 = (b[1] - v[1]) / lenOut;
    const dot = dx1 * dx2 + dy1 * dy2;
    if (dot > 0.985) {
      out.push(v);
      continue;
    }
    const cut = Math.min(2.0, lenIn * 0.35, lenOut * 0.35);
    if (cut < 0.2) {
      out.push(v);
      continue;
    }
    out.push([v[0] - dx1 * cut, v[1] - dy1 * cut]);
    out.push([v[0] + dx2 * cut, v[1] + dy2 * cut]);
  }
  out.push(pts.at(-1)!);
  return roundPoints(out);
}

function pruneShortDeadEnds(
  edges: GraphEdge[],
  bounds: Rect,
  protectedEnds: readonly Vec2[] = [],
  protectedNames: ReadonlySet<string> = new Set(),
): GraphEdge[] {
  const nearEdge = (p: Vec2): boolean =>
    p[0] <= bounds.minX + 3 ||
    p[0] >= bounds.maxX - 3 ||
    p[1] <= bounds.minY + 3 ||
    p[1] >= bounds.maxY - 3;
  const isProtected = (p: Vec2): boolean => protectedEnds.some((q) => dist(p, q) <= 3.0);
  let current = [...edges];
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map<string, number>();
    for (const e of current) {
      deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
      deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
    }
    const next: GraphEdge[] = [];
    for (const e of current) {
      if (e.bridge || (e.name !== undefined && protectedNames.has(e.name))) {
        next.push(e);
        continue;
      }
      const p0 = e.points[0]!;
      const p1 = e.points.at(-1)!;
      if (isProtected(p0) || isProtected(p1)) {
        next.push(e);
        continue;
      }
      const len = polylineLength(e.points);
      const d0 = deg.get(keyOf(p0)) ?? 0;
      const d1 = deg.get(keyOf(p1)) ?? 0;
      if (d0 === 1 && d1 === 1 && len < 40) {
        changed = true;
        continue;
      }
      if ((d0 === 1 && !nearEdge(p0)) || (d1 === 1 && !nearEdge(p1))) {
        if (
          (e.kind === "major" && len < 30) ||
          (Boolean(e.oneway) && len < 45) ||
          (!e.name && len < MIN_STUB_LEN) ||
          (e.kind === "service" && len < 12)
        ) {
          changed = true;
          continue;
        }
      }
      next.push(e);
    }
    current = next;
  }
  return current;
}

/**
 * Contracts sub-8 m edges connecting two degree>=3 junction nodes (e.g. Duncannon St 5.9 m,
 * Charing Cross 3.7 m) into a single canonical intersection vertex.
 */
function contractShortJunctionEdges(
  edges: GraphEdge[],
  blockedBetween: PolyIndex,
  protectedEnds: readonly Vec2[] = [],
  maxLen = 8.0,
): GraphEdge[] {
  const isProtected = (p: Vec2): boolean => protectedEnds.some((q) => dist(p, q) <= 1.0);
  const deg = new Map<string, number>();
  const coordPt = new Map<string, Vec2>();
  for (const e of edges) {
    if (e.bridge) continue;
    for (const p of [e.points[0]!, e.points.at(-1)!]) {
      const k = keyOf(p);
      deg.set(k, (deg.get(k) ?? 0) + 1);
      coordPt.set(k, p);
    }
  }
  const jKeys = [...deg.entries()].filter(([, d]) => d >= 3).map(([k]) => k);
  if (jKeys.length < 2) return edges;
  const idxOf = new Map(jKeys.map((k, i) => [k, i]));
  const parent = jKeys.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (const e of edges) {
    if (e.bridge || e.kind === "service") continue;
    const p0 = e.points[0]!;
    const p1 = e.points.at(-1)!;
    if (isProtected(p0) || isProtected(p1)) continue;
    const ia = idxOf.get(keyOf(p0));
    const ib = idxOf.get(keyOf(p1));
    if (ia !== undefined && ib !== undefined && ia !== ib && polylineLength(e.points) <= maxLen) {
      unite(ia, ib);
    }
  }
  const groups = new Map<number, string[]>();
  jKeys.forEach((k, i) => {
    const r = find(i);
    const list = groups.get(r) ?? [];
    list.push(k);
    groups.set(r, list);
  });
  const remap = new Map<string, Vec2>();
  for (const keys of groups.values()) {
    if (keys.length < 2) continue;
    const pts = keys.map((k) => coordPt.get(k)!);
    const diam = Math.hypot(
      Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])),
      Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])),
    );
    if (diam > 14.0) continue;
    const cx = round1(pts.reduce((s, p) => s + p[0], 0) / pts.length);
    const cy = round1(pts.reduce((s, p) => s + p[1], 0) / pts.length);
    if (blockedBetween.contains(cx, cy)) continue;
    for (const k of keys) remap.set(k, [cx, cy]);
  }
  if (remap.size === 0) return edges;
  const out: GraphEdge[] = [];
  for (const e of edges) {
    if (e.bridge) {
      out.push(e);
      continue;
    }
    const pts = [...e.points];
    const r0 = remap.get(keyOf(pts[0]!));
    const r1 = remap.get(keyOf(pts.at(-1)!));
    if (r0 && r1 && samePt(r0, r1)) continue;
    if (r0) pts[0] = r0;
    if (r1) pts[pts.length - 1] = r1;
    const clean = roundPoints(pts);
    if (clean.length >= 2 && polylineLength(clean) >= 0.5) {
      out.push({ ...e, points: clean });
    }
  }
  return out;
}

/**
 * Removes redundant short one-way slip ramps forming a tight triangle with two two-way
 * major roads (e.g. Northumberland Ave / Victoria Embankment slip at (238, 51)).
 */
function collapseSlipTriangles(edges: GraphEdge[], blockedBetween: PolyIndex): GraphEdge[] {
  const adj = new Map<string, { to: string; edge: GraphEdge; len: number }[]>();
  const ptOf = new Map<string, Vec2>();
  for (const e of edges) {
    if (e.bridge || e.kind === "pedestrian") continue;
    const len = polylineLength(e.points);
    if (len >= 48) continue;
    const k0 = keyOf(e.points[0]!);
    const k1 = keyOf(e.points.at(-1)!);
    ptOf.set(k0, e.points[0]!);
    ptOf.set(k1, e.points.at(-1)!);
    if (!adj.has(k0)) adj.set(k0, []);
    if (!adj.has(k1)) adj.set(k1, []);
    adj.get(k0)!.push({ to: k1, edge: e, len });
    adj.get(k1)!.push({ to: k0, edge: e, len });
  }
  const dropIds = new Set<number>();
  for (const [ka, listA] of adj) {
    for (const ab of listA) {
      if (dropIds.has(ab.edge.id)) continue;
      for (const bc of adj.get(ab.to) ?? []) {
        if (bc.to === ka || dropIds.has(bc.edge.id)) continue;
        const ac = (adj.get(bc.to) ?? []).find((x) => x.to === ka && !dropIds.has(x.edge.id));
        if (!ac) continue;
        const pa = ptOf.get(ka)!;
        const pb = ptOf.get(ab.to)!;
        const pc = ptOf.get(bc.to)!;
        const area =
          Math.abs((pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])) * 0.5;
        if (area >= 450) continue;
        const cx = (pa[0] + pb[0] + pc[0]) / 3;
        const cy = (pa[1] + pb[1] + pc[1]) / 3;
        if (blockedBetween.contains(cx, cy)) continue;
        const tri = [ab.edge, bc.edge, ac.edge];
        const oneways = tri.filter((e) => e.oneway);
        const twoways = tri.filter((e) => !e.oneway);
        if (oneways.length === 1 && twoways.length === 2) {
          dropIds.add(oneways[0]!.id);
        }
      }
    }
  }
  return dropIds.size === 0 ? edges : edges.filter((e) => !dropIds.has(e.id));
}

function contractSmallTriangles(
  edges: GraphEdge[],
  blockedBetween: PolyIndex,
  protectedEnds: readonly Vec2[] = [],
  maxEdgeLen = 38,
  maxArea = 340,
): GraphEdge[] {
  const isProtected = (p: Vec2): boolean => protectedEnds.some((q) => dist(p, q) <= 1.0);
  let cur = edges;
  for (let pass = 0; pass < 2; pass++) {
    const adj = new Map<string, { to: string; edge: GraphEdge }[]>();
    const ptOf = new Map<string, Vec2>();
    for (const e of cur) {
      if (e.bridge || e.kind === "pedestrian") continue;
      if (polylineLength(e.points) >= maxEdgeLen) continue;
      const k0 = keyOf(e.points[0]!);
      const k1 = keyOf(e.points.at(-1)!);
      if (k0 === k1) continue;
      ptOf.set(k0, e.points[0]!);
      ptOf.set(k1, e.points.at(-1)!);
      if (!adj.has(k0)) adj.set(k0, []);
      if (!adj.has(k1)) adj.set(k1, []);
      adj.get(k0)!.push({ to: k1, edge: e });
      adj.get(k1)!.push({ to: k0, edge: e });
    }
    const usedVerts = new Set<string>();
    const dropIds = new Set<number>();
    const remap = new Map<string, Vec2>();
    for (const [ka, listA] of adj) {
      if (usedVerts.has(ka)) continue;
      for (const ab of listA) {
        const kb = ab.to;
        if (kb <= ka || usedVerts.has(kb)) continue;
        for (const bc of adj.get(kb) ?? []) {
          const kc = bc.to;
          if (kc <= kb || kc === ka || usedVerts.has(kc)) continue;
          const ac = (adj.get(kc) ?? []).find((x) => x.to === ka);
          if (!ac) continue;
          const pa = ptOf.get(ka)!;
          const pb = ptOf.get(kb)!;
          const pc = ptOf.get(kc)!;
          if (isProtected(pa) || isProtected(pb) || isProtected(pc)) continue;
          const area =
            Math.abs((pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])) * 0.5;
          if (area >= maxArea) continue;
          const c: Vec2 = [
            round1((pa[0] + pb[0] + pc[0]) / 3),
            round1((pa[1] + pb[1] + pc[1]) / 3),
          ];
          if (blockedBetween.contains(c[0], c[1])) continue;
          usedVerts.add(ka);
          usedVerts.add(kb);
          usedVerts.add(kc);
          dropIds.add(ab.edge.id);
          dropIds.add(bc.edge.id);
          dropIds.add(ac.edge.id);
          remap.set(ka, c);
          remap.set(kb, c);
          remap.set(kc, c);
          break;
        }
        if (usedVerts.has(ka)) break;
      }
    }
    if (remap.size === 0) break;
    const next: GraphEdge[] = [];
    for (const e of cur) {
      if (dropIds.has(e.id)) continue;
      if (e.bridge) {
        next.push(e);
        continue;
      }
      const pts = [...e.points];
      const r0 = remap.get(keyOf(pts[0]!));
      const r1 = remap.get(keyOf(pts.at(-1)!));
      if (r0 && r1 && samePt(r0, r1)) continue;
      if (r0) {
        pts[0] = r0;
        while (pts.length > 2 && dist(pts[1]!, r0) < 4.0) pts.splice(1, 1);
      }
      if (r1) {
        pts[pts.length - 1] = r1;
        while (pts.length > 2 && dist(pts[pts.length - 2]!, r1) < 4.0)
          pts.splice(pts.length - 2, 1);
      }
      const clean = roundPoints(pts);
      if (clean.length >= 2 && polylineLength(clean) >= 0.5) {
        next.push({ ...e, points: clean });
      }
    }
    cur = next;
  }
  return cur;
}

/**
 * Harmonizes widths along each named street (same kind + oneway parity) so streets don't ping-pong
 * between arbitrary lane-tag widths along a corridor.
 */
function harmonizeStreetWidths(edges: GraphEdge[]): GraphEdge[] {
  const groups = new Map<string, GraphEdge[]>();
  for (const e of edges) {
    if (e.bridge || !e.name || (e.kind !== "major" && e.kind !== "minor")) continue;
    const key = `${e.name}|${e.kind}|${e.oneway ? 1 : 0}`;
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }
  const overrides = new Map<
    number,
    { width: number; lanesForward: number; lanesBackward: number }
  >();
  for (const group of groups.values()) {
    let totalLen = 0;
    let wideLen = 0;
    let sumW = 0;
    for (const e of group) {
      const len = polylineLength(e.points);
      totalLen += len;
      sumW += e.width * len;
      if (e.width >= 10.5) wideLen += len;
    }
    if (totalLen < 1e-4) continue;
    const avg = sumW / totalLen;
    const sample = group[0]!;
    let width: number;
    let lanesForward: number;
    let lanesBackward: number;
    if (sample.kind === "major") {
      if (sample.oneway) {
        if (avg >= 6.2) {
          width = 7;
          lanesForward = 2;
        } else {
          width = 6;
          lanesForward = 1;
        }
        lanesBackward = 0;
      } else if (avg >= 9.5 || wideLen / totalLen >= 0.35) {
        width = 12;
        lanesForward = 2;
        lanesBackward = 2;
      } else {
        width = 8;
        lanesForward = 1;
        lanesBackward = 1;
      }
    } else {
      if (sample.oneway) {
        width = 5;
        lanesForward = 1;
        lanesBackward = 0;
      } else if (avg >= 7.0) {
        width = 8;
        lanesForward = 1;
        lanesBackward = 1;
      } else {
        width = 6.5;
        lanesForward = 1;
        lanesBackward = 1;
      }
    }
    for (const e of group) overrides.set(e.id, { width, lanesForward, lanesBackward });
  }
  return edges.map((e) => {
    const ov = overrides.get(e.id);
    return ov ? { ...e, ...ov } : e;
  });
}

/**
 * Matches surface approach roads directly connected to a major 4-lane bridge so they don't
 * step down abruptly right at the abutment (e.g. Westminster Bridge north approach).
 */
function matchBridgeApproachWidths(edges: GraphEdge[], bridges: readonly GraphEdge[]): GraphEdge[] {
  const majorBridges = bridges.filter((b) => b.kind === "major" && !b.oneway && b.width >= 12);
  if (majorBridges.length === 0) return edges;
  return edges.map((e) => {
    if (e.kind !== "major") return e;
    for (const b of majorBridges) {
      for (const bAtStart of [true, false]) {
        const be = bAtStart ? b.points[0]! : b.points.at(-1)!;
        const bNb = bAtStart ? b.points[1]! : b.points.at(-2)!;
        const bLen = dist(bNb, be) || 1;
        const bx = (be[0] - bNb[0]) / bLen;
        const by = (be[1] - bNb[1]) / bLen;
        for (const eAtStart of [true, false]) {
          const ep = eAtStart ? e.points[0]! : e.points.at(-1)!;
          if (dist(ep, be) > 0.25) continue;
          const eNb = eAtStart ? e.points[1]! : e.points.at(-2)!;
          const eLen = dist(ep, eNb) || 1;
          const ex = (eNb[0] - ep[0]) / eLen;
          const ey = (eNb[1] - ep[1]) / eLen;
          if (Math.abs(bx * ex + by * ey) > 0.7 && e.width < b.width) {
            const lf = Math.max(e.lanesForward, b.lanesForward);
            const lb = Math.max(e.lanesBackward, b.lanesBackward);
            const next: GraphEdge = {
              ...e,
              width: b.width,
              lanesForward: lf,
              lanesBackward: lb,
            };
            delete next.oneway;
            return next;
          }
        }
      }
    }
    return e;
  });
}

const CUT_BRIDGE_OSM_MAX = 105;
const CUT_BRIDGE_GEO_MAX = 48;
const CUT_BRIDGE_SEED_DIST = 9;
const CUT_BRIDGE_CLEARANCE = 1.8;
const CUT_BRIDGE_WIDTH = 5.5;
const CUT_BRIDGE_MIN_SPAN = 6;

function segmentClearCorridor(
  a: Vec2,
  b: Vec2,
  blocked: PolyIndex,
  clearance: number,
  endPad = 1.5,
): boolean {
  const len = dist(a, b);
  if (len < 1e-4) return true;
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const px = -uy;
  const py = ux;
  const steps = Math.max(3, Math.ceil(len / 1.5));
  const offsets = clearance > 0 ? [0, clearance, -clearance] : [0];
  for (let k = 1; k < steps; k++) {
    const along = (len * k) / steps;
    if (along < endPad || along > len - endPad) continue;
    const cx = a[0] + ux * along;
    const cy = a[1] + uy * along;
    for (const off of offsets) {
      if (blocked.contains(cx + px * off, cy + py * off)) return false;
    }
  }
  return true;
}

function nearBridgeDeck(pt: Vec2, bridges: readonly GraphEdge[], pad = 6): boolean {
  for (const b of bridges) {
    if (closestOnPolyline(pt, b.points).dist <= b.width / 2 + pad) return true;
  }
  return false;
}

function segmentCrossesBridge(a: Vec2, b: Vec2, bridges: readonly GraphEdge[]): boolean {
  if (bridges.length === 0) return false;
  const len = dist(a, b);
  const steps = Math.max(2, Math.ceil(len / 4));
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const pt: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (nearBridgeDeck(pt, bridges, 4)) return true;
  }
  return false;
}

type BoundarySide = "W" | "E" | "S" | "N";

interface BoundaryTip {
  side: BoundarySide;
  edge: GraphEdge;
  atStart: boolean;
  end: Vec2;
  outDir: Vec2;
  coord: number;
}

const STITCH_EDGE_TOL = 1.5;
const STITCH_CLOSE_GAP_MIN = 8;
const STITCH_CLOSE_GAP_MAX = 36;
const STITCH_CONVERGE_GAP_MAX = 55;
const STITCH_OUTSIDE_MAX = 35;

function boundarySideOf(pt: Vec2, bounds: Rect): BoundarySide | undefined {
  const candidates: [BoundarySide, number][] = [
    ["W", Math.abs(pt[0] - bounds.minX)],
    ["E", Math.abs(pt[0] - bounds.maxX)],
    ["S", Math.abs(pt[1] - bounds.minY)],
    ["N", Math.abs(pt[1] - bounds.maxY)],
  ];
  candidates.sort((a, b) => a[1] - b[1]);
  return candidates[0]![1] <= STITCH_EDGE_TOL ? candidates[0]![0] : undefined;
}

function rayIntersectionOutsideSide(a: BoundaryTip, b: BoundaryTip, bounds: Rect): boolean {
  const det = -a.outDir[0] * b.outDir[1] + a.outDir[1] * b.outDir[0];
  if (Math.abs(det) < 1e-4) return false;
  const rx = b.end[0] - a.end[0];
  const ry = b.end[1] - a.end[1];
  const tA = (-rx * b.outDir[1] + ry * b.outDir[0]) / det;
  const tB = (a.outDir[0] * ry - a.outDir[1] * rx) / det;
  if (tA <= 0 || tB <= 0) return false;
  const ix = a.end[0] + a.outDir[0] * tA;
  const iy = a.end[1] + a.outDir[1] * tA;
  switch (a.side) {
    case "W":
      return ix < bounds.minX && bounds.minX - ix <= STITCH_OUTSIDE_MAX;
    case "E":
      return ix > bounds.maxX && ix - bounds.maxX <= STITCH_OUTSIDE_MAX;
    case "S":
      return iy < bounds.minY && bounds.minY - iy <= STITCH_OUTSIDE_MAX;
    case "N":
      return iy > bounds.maxY && iy - bounds.maxY <= STITCH_OUTSIDE_MAX;
  }
}

function trimEdgeFromTipToInset(
  edge: GraphEdge,
  atStart: boolean,
  side: BoundarySide,
  bounds: Rect,
  inset: number,
): { points: Vec2[]; join: Vec2 } | undefined {
  const pts = atStart ? [...edge.points].reverse() : [...edge.points];
  const depthIntoBounds = (p: Vec2): number => {
    switch (side) {
      case "W":
        return p[0] - bounds.minX;
      case "E":
        return bounds.maxX - p[0];
      case "S":
        return p[1] - bounds.minY;
      case "N":
        return bounds.maxY - p[1];
    }
  };
  for (let i = pts.length - 1; i >= 1; i--) {
    const outer = pts[i]!;
    const inner = pts[i - 1]!;
    const dOut = depthIntoBounds(outer);
    const dIn = depthIntoBounds(inner);
    if (dIn < inset) continue;
    const denom = dIn - dOut;
    const t = Math.abs(denom) < 1e-6 ? 1 : Math.max(0, Math.min(1, (inset - dOut) / denom));
    const join: Vec2 = [
      round1(outer[0] + (inner[0] - outer[0]) * t),
      round1(outer[1] + (inner[1] - outer[1]) * t),
    ];
    const head = pts.slice(0, i);
    if (head.length === 0 || dist(head.at(-1)!, join) > 0.2) head.push(join);
    else head[head.length - 1] = join;
    if (head.length < 2 || polylineLength(head) < 4) return undefined;
    return {
      points: roundPoints(atStart ? head.reverse() : head),
      join,
    };
  }
  return undefined;
}

function intersectSegments(a0: Vec2, a1: Vec2, b0: Vec2, b1: Vec2): Vec2 | undefined {
  const dax = a1[0] - a0[0];
  const day = a1[1] - a0[1];
  const dbx = b1[0] - b0[0];
  const dby = b1[1] - b0[1];
  const det = dax * -dby - day * -dbx;
  if (Math.abs(det) < 1e-6) return undefined;
  const rx = b0[0] - a0[0];
  const ry = b0[1] - a0[1];
  const t = (rx * -dby - ry * -dbx) / det;
  const u = (dax * ry - day * rx) / det;
  if (t < 0 || t > 1 || u < 0 || u > 1) return undefined;
  return [round1(a0[0] + dax * t), round1(a0[1] + day * t)];
}

function trimEdgeAtPoint(edge: GraphEdge, atStart: boolean, target: Vec2): Vec2[] | undefined {
  const pts = atStart ? [...edge.points].reverse() : [...edge.points];
  for (let i = pts.length - 1; i >= 1; i--) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = closestPointOnSegment(target, a, b);
    if (dist(c, target) <= 0.6) {
      const head = pts.slice(0, i);
      if (head.length === 0 || dist(head.at(-1)!, target) > 0.2) head.push(target);
      else head[head.length - 1] = target;
      if (head.length < 2 || polylineLength(head) < 4) return undefined;
      return roundPoints(atStart ? head.reverse() : head);
    }
  }
  return undefined;
}

/**
 * Pulls back and connects adjacent or converging boundary-clipped dead-end street pairs inside the
 * perimeter before building carving, turning paired dead-ends (e.g. Dover St <-> Stafford St) into
 * clean drivable corner loops instead of twin edge blockades.
 */
function stitchBoundaryPairs(
  surfaceEdges: GraphEdge[],
  bridgeEdges: readonly GraphEdge[],
  blockedWaterParks: PolyIndex,
  bounds: Rect,
  protectedNames: ReadonlySet<string>,
  nextId: () => number,
): GraphEdge[] {
  const deg = new Map<string, number>();
  for (const e of surfaceEdges) {
    deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
    deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
  }

  const bySide: Record<BoundarySide, BoundaryTip[]> = { W: [], E: [], S: [], N: [] };
  for (const e of surfaceEdges) {
    if (e.bridge || e.kind === "pedestrian" || e.points.length < 2) continue;
    if (e.name && protectedNames.has(e.name)) continue;
    for (const atStart of [true, false]) {
      const end = atStart ? e.points[0]! : e.points.at(-1)!;
      const otherEnd = atStart ? e.points.at(-1)! : e.points[0]!;
      if ((deg.get(keyOf(end)) ?? 0) !== 1 || (deg.get(keyOf(otherEnd)) ?? 0) < 2) continue;
      const side = boundarySideOf(end, bounds);
      if (!side) continue;
      const nb = atStart ? e.points[1]! : e.points.at(-2)!;
      bySide[side].push({
        side,
        edge: e,
        atStart,
        end,
        outDir: unitVec(nb, end),
        coord: side === "W" || side === "E" ? end[1] : end[0],
      });
    }
  }

  const added: GraphEdge[] = [];
  for (const side of ["W", "E", "S", "N"] as const) {
    const tips = bySide[side].sort((a, b) => a.coord - b.coord);
    const candidates: { a: BoundaryTip; b: BoundaryTip; gap: number }[] = [];
    for (let i = 0; i < tips.length - 1; i++) {
      const a = tips[i]!;
      const b = tips[i + 1]!;
      if (a.edge === b.edge) continue;
      const dot = a.outDir[0] * b.outDir[0] + a.outDir[1] * b.outDir[1];
      if (a.edge.name && a.edge.name === b.edge.name && dot > 0.7) continue;
      const gap = b.coord - a.coord;
      const closeEnough = gap >= STITCH_CLOSE_GAP_MIN && gap <= STITCH_CLOSE_GAP_MAX;
      const converges = gap <= STITCH_CONVERGE_GAP_MAX && rayIntersectionOutsideSide(a, b, bounds);
      if (closeEnough || converges) candidates.push({ a, b, gap });
    }
    candidates.sort((x, y) => x.gap - y.gap);

    const stitchedEdges = new Set<GraphEdge>();
    for (const { a, b } of candidates) {
      if (stitchedEdges.has(a.edge) || stitchedEdges.has(b.edge)) continue;
      const inset = Math.max(a.edge.width, b.edge.width) / 2 + 8.0;
      const trimA = trimEdgeFromTipToInset(a.edge, a.atStart, side, bounds, inset);
      const trimB = trimEdgeFromTipToInset(b.edge, b.atStart, side, bounds, inset);
      if (!trimA || !trimB) continue;

      const cA = side === "W" || side === "E" ? trimA.join[1] : trimA.join[0];
      const cB = side === "W" || side === "E" ? trimB.join[1] : trimB.join[0];
      if (cA > cB) {
        // Trimmed edges already cross inside the inset margin: snap them to their shared intersection.
        let hit: Vec2 | undefined;
        for (let i = 1; i < a.edge.points.length && !hit; i++) {
          for (let j = 1; j < b.edge.points.length && !hit; j++) {
            hit = intersectSegments(
              a.edge.points[i - 1]!,
              a.edge.points[i]!,
              b.edge.points[j - 1]!,
              b.edge.points[j]!,
            );
          }
        }
        if (hit) {
          const ptsA = trimEdgeAtPoint(a.edge, a.atStart, hit);
          const ptsB = trimEdgeAtPoint(b.edge, b.atStart, hit);
          if (ptsA && ptsB) {
            a.edge.points = ptsA;
            b.edge.points = ptsB;
            stitchedEdges.add(a.edge);
            stitchedEdges.add(b.edge);
            continue;
          }
        }
      }

      const span = dist(trimA.join, trimB.join);
      if (span < 5 || span > 75) continue;
      if (!segmentClearCorridor(trimA.join, trimB.join, blockedWaterParks, 2.5, 1.5)) continue;
      if (segmentCrossesBridge(trimA.join, trimB.join, bridgeEdges)) continue;

      const mid: Vec2 = [
        (trimA.join[0] + trimB.join[0]) * 0.5,
        (trimA.join[1] + trimB.join[1]) * 0.5,
      ];
      let touchesOther = false;
      for (const other of [...surfaceEdges, ...added]) {
        if (other === a.edge || other === b.edge) continue;
        if (closestOnPolyline(mid, other.points).dist < 5) {
          touchesOther = true;
          break;
        }
        for (let k = 1; k < other.points.length; k++) {
          if (segmentsCross(trimA.join, trimB.join, other.points[k - 1]!, other.points[k]!)) {
            touchesOther = true;
            break;
          }
        }
        if (touchesOther) break;
      }
      if (touchesOther) continue;

      a.edge.points = trimA.points;
      b.edge.points = trimB.points;
      added.push({
        id: nextId(),
        osmId: a.edge.osmId,
        kind: "minor",
        width: Math.max(5, Math.min(a.edge.width, b.edge.width, 8)),
        bridge: false,
        lanesForward: 1,
        lanesBackward: 1,
        points: roundPoints([trimA.join, trimB.join]),
      });
      stitchedEdges.add(a.edge);
      stitchedEdges.add(b.edge);
    }
  }

  return [...surfaceEdges, ...added];
}

/**
 * Nudges non-exit road vertices strictly inside `innerRect` (with carriageway + sidewalk
 * clearance) before building footprints are carved, so curved loop/interior streets never graze
 * into the perimeter strip and get sliced across by the yellow outer wall.
 */
function pullGrazingRoadsInsidePerimeter(
  surfaceEdges: GraphEdge[],
  pedRoads: Sourced<Road>[],
  bridgeEdges: readonly GraphEdge[],
  waterIndex: PolyIndex,
  bounds: Rect,
): void {
  const deg = new Map<string, number>();
  for (const e of surfaceEdges) {
    if (e.points.length < 2) continue;
    deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
    deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
  }

  const exitTipKeys = new Set<string>();
  for (const e of surfaceEdges) {
    if (e.points.length < 2) continue;
    for (const end of [e.points[0]!, e.points.at(-1)!]) {
      const k = keyOf(end);
      if ((deg.get(k) ?? 0) === 1 && boundarySideOf(end, bounds) !== undefined) {
        exitTipKeys.add(k);
      }
    }
  }
  const bridgeEndKeys = new Set<string>();
  for (const b of bridgeEdges) {
    if (b.points.length < 2) continue;
    bridgeEndKeys.add(keyOf(b.points[0]!));
    bridgeEndKeys.add(keyOf(b.points.at(-1)!));
  }

  const origCoords = new Map<string, Vec2>();
  const maxMargin = new Map<string, number>();
  const incidents = new Map<
    string,
    { edge: GraphEdge; pointIdx: number; neighborIndices: number[] }[]
  >();

  for (const e of surfaceEdges) {
    if (e.bridge) continue;
    const margin = PERIMETER_INSET + e.width / 2 + 2.5;
    for (let i = 0; i < e.points.length; i++) {
      const p = e.points[i]!;
      const k = keyOf(p);
      if (exitTipKeys.has(k) || bridgeEndKeys.has(k)) continue;
      if (!origCoords.has(k)) origCoords.set(k, [p[0], p[1]]);
      maxMargin.set(k, Math.max(maxMargin.get(k) ?? 0, margin));
      const neighborIndices: number[] = [];
      if (i > 0) neighborIndices.push(i - 1);
      if (i + 1 < e.points.length) neighborIndices.push(i + 1);
      const list = incidents.get(k);
      if (list) list.push({ edge: e, pointIdx: i, neighborIndices });
      else incidents.set(k, [{ edge: e, pointIdx: i, neighborIndices }]);
    }
  }

  const moved = new Map<string, Vec2>();
  for (const [k, [x, y]] of origCoords) {
    const m = maxMargin.get(k)!;
    const nx = round1(Math.max(bounds.minX + m, Math.min(bounds.maxX - m, x)));
    const ny = round1(Math.max(bounds.minY + m, Math.min(bounds.maxY - m, y)));
    if (nx === x && ny === y) continue;
    const nextPt: Vec2 = [nx, ny];
    if (waterIndex.contains(nx, ny)) continue;

    const refs = incidents.get(k) ?? [];
    let valid = true;
    for (const ref of refs) {
      for (const nIdx of ref.neighborIndices) {
        const otherPt = ref.edge.points[nIdx]!;
        if (dist(otherPt, nextPt) < 2.0) {
          valid = false;
          break;
        }
        if (!segmentClearCorridor(otherPt, nextPt, waterIndex, 1.0, 0.5)) {
          valid = false;
          break;
        }
        for (const otherEdge of surfaceEdges) {
          for (let j = 1; j < otherEdge.points.length; j++) {
            const sa = otherEdge.points[j - 1]!;
            const sb = otherEdge.points[j]!;
            if (otherEdge === ref.edge && (j === ref.pointIdx || j - 1 === ref.pointIdx)) continue;
            if (samePt(sa, otherPt) || samePt(sb, otherPt)) continue;
            if (
              samePt(sa, ref.edge.points[ref.pointIdx]!) ||
              samePt(sb, ref.edge.points[ref.pointIdx]!)
            ) {
              continue;
            }
            if (segmentsCross(otherPt, nextPt, sa, sb)) {
              valid = false;
              break;
            }
          }
          if (!valid) break;
        }
        if (!valid) break;
      }
      if (!valid) break;
    }
    if (!valid) continue;

    moved.set(k, nextPt);
    for (const ref of refs) {
      ref.edge.points[ref.pointIdx] = nextPt;
    }
  }

  if (moved.size === 0) return;
  for (const e of surfaceEdges) {
    e.points = roundPoints(e.points);
  }
  for (const ped of pedRoads) {
    if (ped.item.bridge) continue;
    let changed = false;
    const nextPts = ped.item.points.map((p) => {
      const replacement = moved.get(keyOf(p));
      if (!replacement) return p;
      changed = true;
      return replacement;
    });
    if (changed) ped.item.points = roundPoints(nextPts);
  }
}

interface DeadEndTip {
  edge: GraphEdge;
  atStart: boolean;
  end: Vec2;
  outDir: Vec2;
}

/**
 * Arcade-first reconnection pass: bridges interior dead-end tips through filtered OSM connective
 * ways (pedestrian chains, steps, footways, private/covered gaps, driveways) or clear short
 * geometric corridors as bollard-guarded `pedestrian` cut-throughs so players can blast through
 * while traffic stays on regular streets.
 */
function bridgeDeadEndCuts(
  surfaceEdges: GraphEdge[],
  bridgeEdges: readonly GraphEdge[],
  existingPeds: readonly Sourced<Road>[],
  connectiveLines: readonly Vec2[][],
  blocked: PolyIndex,
  bounds: Rect,
  protectedNames: ReadonlySet<string>,
): { surfaceEdges: GraphEdge[]; cuts: Sourced<Road>[] } {
  const nearEdge = (p: Vec2): boolean =>
    p[0] <= bounds.minX + 15 ||
    p[0] >= bounds.maxX - 15 ||
    p[1] <= bounds.minY + 15 ||
    p[1] >= bounds.maxY - 15;
  const bridgeEnds = bridgeEdges.flatMap((b) => [b.points[0]!, b.points.at(-1)!]);
  const nearBridgeEnd = (p: Vec2): boolean => bridgeEnds.some((be) => dist(p, be) <= 5);

  const deg = new Map<string, number>();
  for (const e of surfaceEdges) {
    deg.set(keyOf(e.points[0]!), (deg.get(keyOf(e.points[0]!)) ?? 0) + 1);
    deg.set(keyOf(e.points.at(-1)!), (deg.get(keyOf(e.points.at(-1)!)) ?? 0) + 1);
  }

  // Collect all interior degree-1 tips on drivable surface edges.
  const tips: DeadEndTip[] = [];
  for (const e of surfaceEdges) {
    if (e.bridge || e.points.length < 2) continue;
    if (e.name && protectedNames.has(e.name)) continue;
    for (const atStart of [true, false]) {
      const end = atStart ? e.points[0]! : e.points.at(-1)!;
      const otherEnd = atStart ? e.points.at(-1)! : e.points[0]!;
      if (
        (deg.get(keyOf(end)) ?? 0) !== 1 ||
        (deg.get(keyOf(otherEnd)) ?? 0) < 2 ||
        nearEdge(end) ||
        nearBridgeEnd(end)
      ) {
        continue;
      }
      const nb = atStart ? e.points[1]! : e.points.at(-2)!;
      tips.push({ edge: e, atStart, end, outDir: unitVec(nb, end) });
    }
  }
  if (tips.length === 0) return { surfaceEdges, cuts: [] };

  // Check if an existing pedestrian road network already links a tip to another surface edge.
  const alreadyLinkedViaPed = (tip: DeadEndTip): boolean => {
    const startPeds = existingPeds.filter(
      (p) => !p.item.bridge && closestOnPolyline(tip.end, p.item.points).dist <= 2.5,
    );
    if (startPeds.length === 0) return false;
    const seen = new Set<Sourced<Road>>(startPeds);
    const queue = [...startPeds];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const ep of [cur.item.points[0]!, cur.item.points.at(-1)!]) {
        if (dist(ep, tip.end) >= CUT_BRIDGE_MIN_SPAN) {
          for (const target of surfaceEdges) {
            if (target === tip.edge || target.bridge) continue;
            if (closestOnPolyline(ep, target.points).dist <= 2.5) return true;
          }
        }
        for (const next of existingPeds) {
          if (seen.has(next) || next.item.bridge) continue;
          if (closestOnPolyline(ep, next.item.points).dist <= 2.0) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
    }
    return false;
  };

  // Build connective graph from all filtered OSM ways + pedestrian lines.
  const connNodes: Vec2[] = [];
  const connBuckets = new Map<string, number[]>();
  const CELL = 4;
  const connNodeOf = (pt: Vec2): number => {
    const cx = Math.floor(pt[0] / CELL);
    const cy = Math.floor(pt[1] / CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const id of connBuckets.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (dist(connNodes[id]!, pt) <= 1.5) return id;
        }
      }
    }
    const id = connNodes.length;
    const rounded: Vec2 = [round1(pt[0]), round1(pt[1])];
    connNodes.push(rounded);
    const bk = `${cx},${cy}`;
    const list = connBuckets.get(bk);
    if (list) list.push(id);
    else connBuckets.set(bk, [id]);
    return id;
  };
  // Pre-index surface edge bounding boxes for sidewalk filtering and landing queries.
  const surfBoxes = surfaceEdges.map((edge) => {
    const xs = edge.points.map((p) => p[0]);
    const ys = edge.points.map((p) => p[1]);
    return {
      edge,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  });
  const isSidewalkOfSurface = (a: Vec2, b: Vec2): boolean => {
    const mid: Vec2 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
    const pad = 12;
    for (const box of surfBoxes) {
      if (box.edge.bridge) continue;
      if (
        mid[0] + pad < box.minX ||
        mid[0] - pad > box.maxX ||
        mid[1] + pad < box.minY ||
        mid[1] - pad > box.maxY
      ) {
        continue;
      }
      const limit = box.edge.width / 2 + 5.0;
      const ha = closestOnPolyline(a, box.edge.points);
      const hm = closestOnPolyline(mid, box.edge.points);
      const hb = closestOnPolyline(b, box.edge.points);
      if (ha.dist <= limit && hm.dist <= limit && hb.dist <= limit) return true;
    }
    return false;
  };
  const connAdj: { to: number; cost: number }[][] = [];
  const ensureAdj = (id: number) => {
    while (connAdj.length <= id) connAdj.push([]);
  };
  for (const line of connectiveLines) {
    if (line.length < 2) continue;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const segLen = dist(a, b);
      if (segLen < 0.3 || segLen > 120) continue;
      if (isSidewalkOfSurface(a, b)) continue;
      if (!segmentClearCorridor(a, b, blocked, 1.5, 0.8)) continue;
      if (segmentCrossesBridge(a, b, bridgeEdges)) continue;
      const u = connNodeOf(a);
      const v = connNodeOf(b);
      if (u === v) continue;
      ensureAdj(Math.max(u, v));
      connAdj[u]!.push({ to: v, cost: segLen });
      connAdj[v]!.push({ to: u, cost: segLen });
    }
  }
  const connNodeSearch = (pt: Vec2, radius: number): number[] => {
    const span = Math.ceil(radius / CELL);
    const cx = Math.floor(pt[0] / CELL);
    const cy = Math.floor(pt[1] / CELL);
    const out: number[] = [];
    for (let dx = -span; dx <= span; dx++) {
      for (let dy = -span; dy <= span; dy++) {
        for (const id of connBuckets.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (dist(connNodes[id]!, pt) <= radius) out.push(id);
        }
      }
    }
    return out;
  };
  const findSurfaceLanding = (
    pt: Vec2,
    excludeEdge: GraphEdge,
    tipEnd: Vec2,
    tipOtherEnd: Vec2,
    maxDist: number,
  ): { edge: GraphEdge; point: Vec2; dist: number } | undefined => {
    let best: { edge: GraphEdge; point: Vec2; dist: number } | undefined;
    for (const box of surfBoxes) {
      if (box.edge === excludeEdge || box.edge.bridge) continue;
      if (
        pt[0] + maxDist < box.minX ||
        pt[0] - maxDist > box.maxX ||
        pt[1] + maxDist < box.minY ||
        pt[1] - maxDist > box.maxY
      ) {
        continue;
      }
      const hit = closestOnPolyline(pt, box.edge.points);
      if (hit.dist > maxDist) continue;
      if (dist(tipEnd, hit.point) < CUT_BRIDGE_MIN_SPAN) continue;
      // Never loop back to the junction where this dead-end already attaches.
      if (dist(tipOtherEnd, hit.point) <= 12) continue;
      if (!best || hit.dist < best.dist) {
        best = {
          edge: box.edge,
          point: [round1(hit.point[0]), round1(hit.point[1])],
          dist: hit.dist,
        };
      }
    }
    return best;
  };

  const cuts: Sourced<Road>[] = [];
  const bridgedTips = new Set<DeadEndTip>();
  const splitInsertions: { edge: GraphEdge; pt: Vec2 }[] = [];
  let synthOsm = 910_000;

  const overlapsExistingPed = (pts: readonly Vec2[]): boolean => {
    const samples = samplePolylinePoints(pts, 4);
    const allPeds = [...existingPeds, ...cuts];
    for (const ped of allPeds) {
      if (ped.item.bridge) continue;
      let close = 0;
      for (const sp of samples) {
        if (closestOnPolyline(sp, ped.item.points).dist <= 5.0) close++;
      }
      if (close >= samples.length * 0.65) return true;
    }
    return false;
  };

  const markNearTipsBridged = (pt: Vec2) => {
    for (const other of tips) {
      if (dist(other.end, pt) <= 6.0) bridgedTips.add(other);
    }
  };

  const overlapsSurfaceRoad = (pts: readonly Vec2[]): boolean => {
    const samples = samplePolylinePoints(pts, 4);
    const interior = samples.slice(1, -1);
    if (interior.length === 0) return false;
    let onSurf = 0;
    for (const sp of interior) {
      const hit = surfBoxes.some(
        (box) =>
          !box.edge.bridge &&
          sp[0] + 12 >= box.minX &&
          sp[0] - 12 <= box.maxX &&
          sp[1] + 12 >= box.minY &&
          sp[1] - 12 <= box.maxY &&
          closestOnPolyline(sp, box.edge.points).dist <= box.edge.width / 2 + 2.5,
      );
      if (hit) onSurf++;
    }
    return onSurf >= Math.max(2, interior.length * 0.45);
  };

  const emitCut = (
    tip: DeadEndTip,
    rawPoints: Vec2[],
    targetEdge?: GraphEdge,
    landingPt?: Vec2,
  ): boolean => {
    const simplified = straightenPolylineSafe(rawPoints, 1.5, 1.5, blocked);
    if (simplified.length < 2 || polylineLength(simplified) < CUT_BRIDGE_MIN_SPAN) return false;
    if (overlapsSurfaceRoad(simplified)) return false;
    // If an existing pedestrian street already covers most of this path (e.g. Adelaide St /
    // Southampton St missing only a 5-10 m link at the far end), trim down to just the missing tail
    // or snap the existing pedestrian road instead of drawing a parallel duplicate.
    if (overlapsExistingPed(simplified)) {
      const existing = existingPeds.find(
        (p) => !p.item.bridge && closestOnPolyline(tip.end, p.item.points).dist <= 6.0,
      );
      if (existing && landingPt) {
        const farEnd =
          dist(existing.item.points[0]!, landingPt) <= dist(existing.item.points.at(-1)!, landingPt)
            ? existing.item.points[0]!
            : existing.item.points.at(-1)!;
        const tailLen = dist(farEnd, landingPt);
        if (
          tailLen >= 1.5 &&
          tailLen <= 25 &&
          segmentClearCorridor(farEnd, landingPt, blocked, 1.5, 0.5) &&
          !overlapsExistingPed([farEnd, landingPt])
        ) {
          cuts.push({
            osmId: tip.edge.osmId || synthOsm++,
            item: {
              kind: "pedestrian",
              width: CUT_BRIDGE_WIDTH,
              bridge: false,
              ...(tip.edge.name ? { name: tip.edge.name } : {}),
              points: roundPoints([farEnd, landingPt]),
            },
          });
          if (targetEdge) splitInsertions.push({ edge: targetEdge, pt: landingPt });
          markNearTipsBridged(landingPt);
          return true;
        }
      }
      return false;
    }
    cuts.push({
      osmId: tip.edge.osmId || synthOsm++,
      item: {
        kind: "pedestrian",
        width: CUT_BRIDGE_WIDTH,
        bridge: false,
        ...(tip.edge.name ? { name: tip.edge.name } : {}),
        points: roundPoints(simplified),
      },
    });
    if (targetEdge && landingPt) splitInsertions.push({ edge: targetEdge, pt: landingPt });
    if (landingPt) markNearTipsBridged(landingPt);
    return true;
  };

  // Pass 1: Multi-hop Dijkstra over OSM connective tissue.
  for (const tip of tips) {
    if (bridgedTips.has(tip)) continue;
    if (alreadyLinkedViaPed(tip)) {
      bridgedTips.add(tip);
      continue;
    }
    const seeds = connNodeSearch(tip.end, CUT_BRIDGE_SEED_DIST);
    if (seeds.length === 0) continue;

    const bestCost = new Map<number, number>();
    const prevNode = new Map<number, number>();
    const open: number[] = [];
    for (const seed of seeds) {
      const sp = connNodes[seed]!;
      const d = dist(tip.end, sp);
      if (
        !segmentClearCorridor(tip.end, sp, blocked, 1.5, 0.8) ||
        segmentCrossesBridge(tip.end, sp, bridgeEdges)
      ) {
        continue;
      }
      bestCost.set(seed, d);
      open.push(seed);
    }

    let bestGoal: { node: number; totalCost: number; edge: GraphEdge; point: Vec2 } | undefined;

    while (open.length > 0) {
      let minIdx = 0;
      let minCost = bestCost.get(open[0]!)!;
      for (let i = 1; i < open.length; i++) {
        const c = bestCost.get(open[i]!)!;
        if (c < minCost) {
          minCost = c;
          minIdx = i;
        }
      }
      const cur = open.splice(minIdx, 1)[0]!;
      if (minCost > CUT_BRIDGE_OSM_MAX) break;
      if (bestGoal && minCost >= bestGoal.totalCost) break;

      const curPt = connNodes[cur]!;
      const tipOtherEnd = tip.atStart ? tip.edge.points.at(-1)! : tip.edge.points[0]!;
      if (dist(tip.end, curPt) >= CUT_BRIDGE_MIN_SPAN) {
        const landing = findSurfaceLanding(
          curPt,
          tip.edge,
          tip.end,
          tipOtherEnd,
          CUT_BRIDGE_SEED_DIST,
        );
        if (
          landing &&
          minCost + landing.dist <= CUT_BRIDGE_OSM_MAX &&
          segmentClearCorridor(curPt, landing.point, blocked, 1.5, 0.8) &&
          !segmentCrossesBridge(curPt, landing.point, bridgeEdges)
        ) {
          const total = minCost + landing.dist;
          if (!bestGoal || total < bestGoal.totalCost) {
            bestGoal = { node: cur, totalCost: total, edge: landing.edge, point: landing.point };
          }
        }
      }

      for (const { to, cost } of connAdj[cur] ?? []) {
        const nextCost = minCost + cost;
        if (nextCost > CUT_BRIDGE_OSM_MAX) continue;
        if (nextCost < (bestCost.get(to) ?? Infinity)) {
          bestCost.set(to, nextCost);
          prevNode.set(to, cur);
          open.push(to);
        }
      }
    }

    if (bestGoal) {
      const chain: Vec2[] = [];
      let cur: number | undefined = bestGoal.node;
      while (cur !== undefined) {
        chain.push(connNodes[cur]!);
        cur = prevNode.get(cur);
      }
      chain.reverse();
      const raw = roundPoints([tip.end, ...chain, bestGoal.point]);
      emitCut(tip, raw, bestGoal.edge, bestGoal.point);
      bridgedTips.add(tip);
    }
  }

  // Pass 2a: Pair remaining nearby facing interior dead-ends (e.g. St. James's Place <-> Park Place).
  const remaining = tips.filter((t) => !bridgedTips.has(t));
  const pairs: { a: DeadEndTip; b: DeadEndTip; d: number }[] = [];
  for (let i = 0; i < remaining.length; i++) {
    const a = remaining[i]!;
    for (let j = i + 1; j < remaining.length; j++) {
      const b = remaining[j]!;
      if (a.edge === b.edge) continue;
      const d = dist(a.end, b.end);
      if (d < CUT_BRIDGE_MIN_SPAN || d > CUT_BRIDGE_GEO_MAX) continue;
      const ab = unitVec(a.end, b.end);
      const dotA = ab[0] * a.outDir[0] + ab[1] * a.outDir[1];
      const dotB = -ab[0] * b.outDir[0] - ab[1] * b.outDir[1];
      if (dotA < -0.25 || dotB < -0.25) continue;
      if (
        !segmentClearCorridor(a.end, b.end, blocked, CUT_BRIDGE_CLEARANCE) ||
        segmentCrossesBridge(a.end, b.end, bridgeEdges)
      ) {
        continue;
      }
      pairs.push({ a, b, d });
    }
  }
  pairs.sort((x, y) => x.d - y.d);
  for (const { a, b } of pairs) {
    if (bridgedTips.has(a) || bridgedTips.has(b)) continue;
    emitCut(a, [a.end, b.end]);
    bridgedTips.add(a);
    bridgedTips.add(b);
  }

  // Pass 2b: Forward geometric projection to another unobstructed surface road.
  for (const tip of tips) {
    if (bridgedTips.has(tip)) continue;
    let best: { edge: GraphEdge; point: Vec2; d: number } | undefined;
    for (const box of surfBoxes) {
      if (box.edge === tip.edge || box.edge.bridge) continue;
      if (
        tip.end[0] + CUT_BRIDGE_GEO_MAX < box.minX ||
        tip.end[0] - CUT_BRIDGE_GEO_MAX > box.maxX ||
        tip.end[1] + CUT_BRIDGE_GEO_MAX < box.minY ||
        tip.end[1] - CUT_BRIDGE_GEO_MAX > box.maxY
      ) {
        continue;
      }
      const probe: Vec2 = [tip.end[0] + tip.outDir[0] * 18, tip.end[1] + tip.outDir[1] * 18];
      for (const candidatePt of [
        closestOnPolyline(tip.end, box.edge.points).point,
        closestOnPolyline(probe, box.edge.points).point,
      ]) {
        const pt: Vec2 = [round1(candidatePt[0]), round1(candidatePt[1])];
        const d = dist(tip.end, pt);
        if (d < CUT_BRIDGE_MIN_SPAN || d > CUT_BRIDGE_GEO_MAX) continue;
        const dir = unitVec(tip.end, pt);
        if (dir[0] * tip.outDir[0] + dir[1] * tip.outDir[1] < 0.35) continue;
        if (
          !segmentClearCorridor(tip.end, pt, blocked, CUT_BRIDGE_CLEARANCE) ||
          segmentCrossesBridge(tip.end, pt, bridgeEdges)
        ) {
          continue;
        }
        if (!best || d < best.d) best = { edge: box.edge, point: pt, d };
      }
    }
    if (best) {
      emitCut(tip, [tip.end, best.point], best.edge, best.point);
      bridgedTips.add(tip);
    }
  }

  for (const { edge, pt } of splitInsertions) {
    edge.points = insertPointOnPolyline(edge.points, pt);
  }
  return { surfaceEdges, cuts };
}

export function simplifyRoadNetwork({
  roads,
  tunnelLines,
  pedestrianLines,
  connectiveLines = [],
  buildings,
  parks,
  plazas,
  water,
  bounds,
  protectedDeadEnds,
}: SimplifyInput): Sourced<Road>[] {
  let seq = 1;
  const nextId = () => seq++;
  const protectedNames = new Set(protectedDeadEnds ?? []);

  const surfaceInput = roads.filter((r) => r.item.kind !== "pedestrian" && !r.item.bridge);
  const bridgeInput = roads.filter((r) => r.item.kind !== "pedestrian" && Boolean(r.item.bridge));
  const pedRoads = roads.filter((r) => r.item.kind === "pedestrian");

  const largeParks = parks.filter((ring) => Math.abs(signedArea(ring as Vec2[])) > 150);
  const blockedBetween = makePolyIndex([...buildings, ...largeParks, ...water]);
  const blockedBuildingWater = makePolyIndex([...buildings, ...water]);

  // Preserve bridge spans intact (never split mid-span where surface roads pass underneath),
  // but collapse parallel twin bridge carriageways (e.g. Waterloo Bridge) over water.
  const emptyBlock = makePolyIndex([]);
  const bridgeRewires: DualRewire[] = [];
  let bridgeGraph = mergeDegreeTwo(
    bridgeInput.map((r) => fromSourced(r, nextId())),
    nextId,
    false,
    false,
  );
  for (let pass = 0; pass < 2; pass++) {
    const res = collapseDualPass(bridgeGraph, emptyBlock, nextId);
    bridgeGraph = mergeDegreeTwo(res.edges, nextId, false, false);
    bridgeRewires.push(...res.rewires);
  }
  bridgeGraph = snapCloseNodes(bridgeGraph, 1.0);
  bridgeGraph = mergeDegreeTwo(bridgeGraph, nextId, false, false);
  bridgeGraph = bridgeGraph.map((e) => {
    const pts = straightenPolylineSafe(e.points, 1.5, 0, emptyBlock);
    if (e.kind === "major" && !e.oneway) {
      return {
        ...e,
        lanesForward: 2,
        lanesBackward: 2,
        width: 12,
        points: pts,
      };
    }
    return { ...e, points: pts };
  });
  const protectedBridgeEnds = bridgeGraph.flatMap((b) => [b.points[0]!, b.points.at(-1)!]);

  let graph = splitAtSharedNodes(
    surfaceInput.map((r) => fromSourced(r, nextId())),
    nextId,
  );
  graph = snapSurfaceBridgeLandings(graph, bridgeGraph, bridgeRewires);
  graph = pruneTunnelRamps(graph, tunnelLines, protectedBridgeEnds);
  graph = collapseDualCarriageways(graph, blockedBetween, nextId);
  graph = reconnectPlazaBreaks(
    graph,
    pedestrianLines,
    plazas,
    blockedBuildingWater,
    bounds,
    nextId,
    protectedNames,
  );
  graph = consolidateIntersections(graph, blockedBetween, nextId);
  graph = splitAtSharedNodes(graph, nextId);
  graph = snapTightDangling(graph, DANGLING_SNAP_GAP, 0.35);
  graph = snapTightDangling(graph, 10.0, 0.45);
  graph = snapSurfaceBridgeLandings(graph, bridgeGraph, bridgeRewires, true);
  graph = snapCloseNodes(graph, 0.6);
  graph = splitAtSharedNodes(graph, nextId);
  graph = mergeDegreeTwo(graph, nextId, true);
  graph = collapseDualCarriageways(graph, blockedBetween, nextId);
  graph = dedupeDuplicateEdges(graph, blockedBetween);
  graph = pruneShortDeadEnds(graph, bounds, protectedBridgeEnds, protectedNames);
  graph = contractShortJunctionEdges(graph, blockedBetween, protectedBridgeEnds, 8.0);
  graph = dedupeDuplicateEdges(graph, blockedBetween);
  graph = snapTightDangling(graph, 11.0, 0.4);
  graph = splitAtSharedNodes(graph, nextId);
  graph = snapCloseNodes(graph, 3.0, protectedBridgeEnds, blockedBetween);
  graph = contractShortJunctionEdges(graph, blockedBetween, protectedBridgeEnds, 10.5);
  graph = mergeDegreeTwo(graph, nextId, true);
  graph = dedupeDuplicateEdges(graph, blockedBetween);
  graph = splitAtSharedNodes(graph, nextId);
  graph = collapseSlipTriangles(graph, blockedBetween);
  graph = pruneShortDeadEnds(graph, bounds, protectedBridgeEnds, protectedNames);
  graph = mergeDegreeTwo(graph, nextId, true);

  graph = graph.map((e) => {
    const tol = e.kind === "major" ? 3.5 : e.kind === "minor" ? 2.0 : 1.0;
    const clearance = Math.min(4.0, e.width * 0.4);
    const straightened = straightenPolylineSafe(e.points, tol, clearance, blockedBuildingWater);
    return {
      ...e,
      points: smoothCornerChain(straightened),
    };
  });

  // Ensure exact canonical graph split after smoothing so every shared endpoint matches 1:1.
  graph = snapSurfaceBridgeLandings(graph, bridgeGraph, bridgeRewires, true);
  graph = graph.map((e) => ({ ...e, points: stripHairpins(e.points) }));
  graph = harmonizeStreetWidths(graph);
  graph = matchBridgeApproachWidths(graph, bridgeGraph);
  graph = snapCloseNodes(graph, 1.0, protectedBridgeEnds, blockedBetween);
  graph = splitAtSharedNodes(graph, nextId);
  graph = mergeDegreeTwo(graph, nextId, true);
  graph = contractSmallTriangles(graph, blockedBetween, protectedBridgeEnds);
  graph = dedupeDuplicateEdges(graph, blockedBetween);
  graph = mergeDegreeTwo(graph, nextId, true);
  graph = splitAtSharedNodes(graph, nextId);
  graph = mergeDegreeTwo(graph, nextId, true);

  const blockedWaterParks = makePolyIndex([...water, ...largeParks]);
  graph = stitchBoundaryPairs(
    graph,
    bridgeGraph,
    blockedWaterParks,
    bounds,
    protectedNames,
    nextId,
  );
  graph = splitAtSharedNodes(graph, nextId);
  pullGrazingRoadsInsidePerimeter(graph, pedRoads, bridgeGraph, makePolyIndex(water), bounds);

  const bridged = bridgeDeadEndCuts(
    graph,
    bridgeGraph,
    pedRoads,
    [...pedestrianLines, ...connectiveLines],
    blockedBuildingWater,
    bounds,
    protectedNames,
  );
  graph = splitAtSharedNodes(bridged.surfaceEdges, nextId);

  return [...graph.map(toRoad), ...bridgeGraph.map(toRoad), ...pedRoads, ...bridged.cuts];
}
