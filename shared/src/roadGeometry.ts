import type { CityData, EndCapKind, Road, RoadKind, Vec2 } from "./city.ts";
import { distanceToSegment, segmentsCross } from "./perimeter.ts";

export interface RoadNodeArm {
  edgeIndex: number;
  atStart: boolean;
  road: Road;
  roadIndex: number;
  ux: number;
  uy: number;
  angle: number;
  half: number;
  length: number;
  trim: number;
  inbound: boolean;
}

export interface RoadNodeLayout {
  id: number;
  point: Vec2;
  degree: number;
  kind: RoadKind;
  arms: RoadNodeArm[];
  polygon?: Vec2[];
  kerbArcs: Vec2[][];
}

export interface TrimmedEdgeLayout {
  edgeIndex: number;
  road: Road;
  roadIndex: number;
  sOffset: number;
  originalLength: number;
  totalLength: number;
  u: number;
  v: number;
  trimStart: number;
  trimEnd: number;
  centerline: Vec2[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  startCap?: { kind: EndCapKind; polygon?: Vec2[]; kerbArc?: Vec2[] };
  endCap?: { kind: EndCapKind; polygon?: Vec2[]; kerbArc?: Vec2[] };
}

export interface RoadLayout {
  nodes: RoadNodeLayout[];
  edges: TrimmedEdgeLayout[];
  nodeByKey: Map<string, number>;
}

const RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };
const MITER_LIMIT = 1.8;
const CAP_STEPS = 8;
const FILLET_STEPS = 5;
const OUTER_ARC_STEPS = 5;

const keyOf = (p: Vec2): string => `${p[0]},${p[1]}`;
const round2 = (v: number): number => Math.round(v * 100) / 100 || 0;

function dedupePts(pts: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pts) {
    const prev = out.at(-1);
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4) out.push(p);
  }
  return out;
}

function dir(a: Vec2, b: Vec2): Vec2 {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
}

function cumLengths(pts: readonly Vec2[]): number[] {
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) {
    lengths.push(
      lengths[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]),
    );
  }
  return lengths;
}

function ptAlong(pts: readonly Vec2[], lengths: readonly number[], s: number): Vec2 {
  const total = lengths.at(-1) ?? 0;
  const clamped = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < pts.length - 1 && lengths[i]! < clamped) i++;
  const a = pts[i - 1]!;
  const b = pts[i] ?? a;
  const span = lengths[i]! - lengths[i - 1]! || 1;
  const f = (clamped - lengths[i - 1]!) / span;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

function slicePts(
  pts: readonly Vec2[],
  lengths: readonly number[],
  from: number,
  to: number,
): Vec2[] {
  if (to <= from + 1e-4) {
    const mid = ptAlong(pts, lengths, (from + to) * 0.5);
    return [mid];
  }
  const out: Vec2[] = [ptAlong(pts, lengths, from)];
  for (let i = 1; i < pts.length - 1; i++) {
    if (lengths[i]! > from + 1e-4 && lengths[i]! < to - 1e-4) out.push(pts[i]!);
  }
  out.push(ptAlong(pts, lengths, to));
  return dedupePts(out);
}

function cross2(o: Vec2, a: Vec2, b: Vec2): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function signedArea(ring: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

function hasSelfIntersection(ring: readonly Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(a, b, ring[j]!, ring[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

function convexHull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (input: Vec2[]): Vec2[] => {
    const chain: Vec2[] = [];
    for (const point of input) {
      while (chain.length >= 2 && cross2(chain.at(-2)!, chain.at(-1)!, point) <= 0) chain.pop();
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

function quadBezier(p0: Vec2, c: Vec2, p1: Vec2, steps: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0],
      u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1],
    ]);
  }
  return pts;
}

function offsetSides(line: readonly Vec2[], half: number): { left: Vec2[]; right: Vec2[] } {
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  for (let i = 0; i < line.length; i++) {
    const prev = line[i - 1];
    const curr = line[i]!;
    const next = line[i + 1];
    const dIn = prev ? dir(prev, curr) : undefined;
    const dOut = next ? dir(curr, next) : undefined;
    const a = dIn ?? dOut!;
    const b = dOut ?? dIn!;
    let tx = a[0] + b[0];
    let ty = a[1] + b[1];
    const len = Math.hypot(tx, ty);
    if (len < 1e-6) {
      tx = a[0];
      ty = a[1];
    } else {
      tx /= len;
      ty /= len;
    }
    const nx = -ty;
    const ny = tx;
    const cos = nx * -a[1] + ny * a[0];
    const scale = Math.min(MITER_LIMIT, 1 / Math.max(cos, 1e-4));
    left.push([curr[0] + nx * half * scale, curr[1] + ny * half * scale]);
    right.push([curr[0] - nx * half * scale, curr[1] - ny * half * scale]);
  }
  return { left, right };
}

function desiredFillet(a: RoadKind, b: RoadKind): number {
  if (a === "major" && b === "major") return 4.0;
  if ((a === "major" || b === "major") && (a === "minor" || b === "minor")) return 2.5;
  if (a === "minor" && b === "minor") return 2.0;
  return 1.5;
}

interface CornerTrim {
  t1: number;
  t2: number;
}

function solveCornerTrim(
  curr: RoadNodeArm,
  next: RoadNodeArm,
  maxT1Cap = curr.length * 0.45,
  maxT2Cap = next.length * 0.45,
): CornerTrim {
  const sweep = (((next.angle - curr.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (sweep < 1e-4) return { t1: 0, t2: 0 };

  const diffFromStraight = Math.abs(sweep - Math.PI);
  if (diffFromStraight <= 0.35 && Math.abs(curr.half - next.half) > 0.05) {
    const taper = Math.abs(curr.half - next.half) * 2.5;
    return {
      t1: Math.min(curr.length * 0.35, taper),
      t2: Math.min(next.length * 0.35, taper),
    };
  }
  if (diffFromStraight <= 0.12) return { t1: 0, t2: 0 };

  if (sweep < Math.PI - 0.12) {
    const leftCurr: Vec2 = [-curr.uy * curr.half, curr.ux * curr.half];
    const rightNext: Vec2 = [next.uy * next.half, -next.ux * next.half];
    const maxT1 = Math.min(maxT1Cap, Math.min(22, Math.max(curr.half, next.half) * 5.5));
    const maxT2 = Math.min(maxT2Cap, Math.min(22, Math.max(curr.half, next.half) * 5.5));
    const det = curr.uy * next.ux - curr.ux * next.uy;
    if (Math.abs(det) > 0.12) {
      const dx = rightNext[0] - leftCurr[0];
      const dy = rightNext[1] - leftCurr[1];
      const t1 = (dy * next.ux - dx * next.uy) / det;
      const t2 = (curr.ux * dy - curr.uy * dx) / det;
      if (Number.isFinite(t1) && Number.isFinite(t2)) {
        if (t1 >= 0 && t2 >= 0) {
          if (t1 <= maxT1 && t2 <= maxT2) {
            const fillet = Math.min(
              desiredFillet(curr.road.kind, next.road.kind),
              maxT1 - t1,
              maxT2 - t2,
            );
            return fillet >= 0.3 ? { t1: t1 + fillet, t2: t2 + fillet } : { t1, t2 };
          }
          return { t1: Math.min(t1, maxT1), t2: Math.min(t2, maxT2) };
        }
        return {
          t1: Math.max(0, Math.min(maxT1, t1 + 1.5)),
          t2: Math.max(0, Math.min(maxT2, t2 + 1.5)),
        };
      }
    }
    return { t1: 0, t2: 0 };
  }

  return { t1: 0, t2: 0 };
}

function buildCornerArc(
  jx: number,
  jy: number,
  curr: RoadNodeArm,
  next: RoadNodeArm,
  p0: Vec2,
  p1: Vec2,
): Vec2[] {
  if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 0.05) return [p0];
  const sweep = (((next.angle - curr.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  if (sweep < Math.PI - 0.08) {
    const det = curr.uy * next.ux - curr.ux * next.uy;
    if (Math.abs(det) > 0.12 && cross2([jx, jy], p0, p1) > 0.01) {
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const s0 = (dx * next.uy - dy * next.ux) / det;
      const s1 = (curr.uy * dx - curr.ux * dy) / det;
      if (
        Number.isFinite(s0) &&
        Number.isFinite(s1) &&
        s0 > 0.05 &&
        s1 > 0.05 &&
        s0 <= 14 &&
        s1 <= 14
      ) {
        const ix: Vec2 = [p0[0] - curr.ux * s0, p0[1] - curr.uy * s0];
        if (Math.hypot(ix[0] - jx, ix[1] - jy) <= Math.max(curr.half, next.half) * 4.5) {
          return quadBezier(p0, ix, p1, FILLET_STEPS);
        }
      }
    }
    return [p0, p1];
  }

  if (sweep > Math.PI + 0.08) {
    const det = curr.uy * next.ux - curr.ux * next.uy;
    if (Math.abs(det) > 0.12) {
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const s0 = (dx * next.uy - dy * next.ux) / det;
      const s1 = (curr.uy * dx - curr.ux * dy) / det;
      if (Number.isFinite(s0) && Number.isFinite(s1) && s0 > 0.05 && s1 > 0.05) {
        let ixX = p0[0] - curr.ux * s0;
        let ixY = p0[1] - curr.uy * s0;
        const maxR = Math.max(curr.half, next.half) * 1.45;
        const r = Math.hypot(ixX - jx, ixY - jy);
        if (r > maxR && r > 1e-4) {
          ixX = jx + ((ixX - jx) * maxR) / r;
          ixY = jy + ((ixY - jy) * maxR) / r;
        }
        const ix: Vec2 = [ixX, ixY];
        if (cross2([jx, jy], p0, ix) >= 0 && cross2([jx, jy], ix, p1) >= 0) {
          return quadBezier(p0, ix, p1, OUTER_ARC_STEPS);
        }
      }
    }
    return [p0, p1];
  }

  return [p0, p1];
}

function nearBounds(p: Vec2, bounds: CityData["bounds"] | undefined): boolean {
  if (!bounds) return false;
  return (
    p[0] <= bounds.minX + 2 ||
    p[0] >= bounds.maxX - 2 ||
    p[1] <= bounds.minY + 2 ||
    p[1] >= bounds.maxY - 2
  );
}

function buildEndCap(
  endPoint: Vec2,
  inwardNeighbor: Vec2,
  half: number,
  capKind: EndCapKind,
): { kind: EndCapKind; polygon?: Vec2[]; kerbArc?: Vec2[] } {
  if (capKind !== "culdesac") return { kind: capKind };
  const [dx, dy] = dir(inwardNeighbor, endPoint);
  const outAngle = Math.atan2(dy, dx);
  const arc: Vec2[] = [];
  for (let k = 0; k <= CAP_STEPS; k++) {
    const a = outAngle - Math.PI / 2 + (Math.PI * k) / CAP_STEPS;
    arc.push([endPoint[0] + Math.cos(a) * half, endPoint[1] + Math.sin(a) * half]);
  }
  return { kind: "culdesac", polygon: arc, kerbArc: arc };
}

interface RawSplitPiece {
  road: Road;
  roadIndex: number;
  sOffset: number;
  originalLength: number;
  points: Vec2[];
  isStartOfRoad: boolean;
  isEndOfRoad: boolean;
}

function splitAtSharedVertices(roads: readonly Road[]): RawSplitPiece[] {
  const coordRoads = new Map<string, Set<number>>();
  roads.forEach((road, roadIndex) => {
    if (road.bridge || road.kind === "pedestrian") return;
    const pts = dedupePts(road.points);
    for (const p of pts) {
      const k = keyOf(p);
      let set = coordRoads.get(k);
      if (!set) coordRoads.set(k, (set = new Set()));
      set.add(roadIndex);
    }
  });

  const pieces: RawSplitPiece[] = [];
  roads.forEach((road, roadIndex) => {
    if (road.bridge || road.kind === "pedestrian") return;
    const pts = dedupePts(road.points);
    if (pts.length < 2) return;
    const lengths = cumLengths(pts);
    const total = lengths.at(-1)!;
    if (total < 1e-4) return;
    let startIdx = 0;
    for (let i = 1; i < pts.length; i++) {
      const isLast = i === pts.length - 1;
      const shared = (coordRoads.get(keyOf(pts[i]!))?.size ?? 0) >= 2;
      if (isLast || shared) {
        const sub = pts.slice(startIdx, i + 1);
        if (sub.length >= 2) {
          pieces.push({
            road,
            roadIndex,
            sOffset: lengths[startIdx]!,
            originalLength: total,
            points: sub,
            isStartOfRoad: startIdx === 0,
            isEndOfRoad: isLast,
          });
        }
        startIdx = i;
      }
    }
  });
  return pieces;
}

function pieceLen(pts: readonly Vec2[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  return len;
}

/**
 * Absorb short degree-2 junction throat stubs (e.g. a 3–5 m width-change segment between a
 * multi-way intersection and a continuing street) into their longer collinear continuation so
 * intersection corner fillets don't pinch into a bowtie.
 */
function dissolveShortJunctionStubs(
  input: readonly RawSplitPiece[],
  nearBridgeEnd: (p: Vec2) => boolean,
): RawSplitPiece[] {
  const pieces = input.map((p) => ({ ...p, points: [...p.points] }));
  for (;;) {
    interface EndRef {
      idx: number;
      atStart: boolean;
      otherKey: string;
      outDir: Vec2;
      len: number;
      half: number;
    }
    const atVertex = new Map<string, EndRef[]>();
    pieces.forEach((p, idx) => {
      if (p.points.length < 2) return;
      const ks = keyOf(p.points[0]!);
      const ke = keyOf(p.points.at(-1)!);
      if (ks === ke) return;
      const len = pieceLen(p.points);
      const half = p.road.width / 2;
      const pushRef = (k: string, ref: EndRef): void => {
        let list = atVertex.get(k);
        if (!list) atVertex.set(k, (list = []));
        list.push(ref);
      };
      pushRef(ks, {
        idx,
        atStart: true,
        otherKey: ke,
        outDir: dir(p.points[0]!, p.points[1]!),
        len,
        half,
      });
      pushRef(ke, {
        idx,
        atStart: false,
        otherKey: ks,
        outDir: dir(p.points.at(-1)!, p.points.at(-2)!),
        len,
        half,
      });
    });

    let merged = false;
    for (const refs of atVertex.values()) {
      if (refs.length !== 2) continue;
      const [a, b] = refs as [EndRef, EndRef];
      const mPt = a.atStart ? pieces[a.idx]!.points[0]! : pieces[a.idx]!.points.at(-1)!;
      if (nearBridgeEnd(mPt)) continue;
      if (a.outDir[0] * b.outDir[0] + a.outDir[1] * b.outDir[1] > -0.7) continue;

      const short = a.len <= b.len ? a : b;
      const cont = a.len <= b.len ? b : a;
      if (cont.len <= short.len) continue;
      if (short.otherKey === cont.otherKey) continue;

      const jRefs = atVertex.get(short.otherKey);
      if (!jRefs || jRefs.length < 3) continue;
      const jPt = short.atStart ? pieces[short.idx]!.points.at(-1)! : pieces[short.idx]!.points[0]!;
      if (nearBridgeEnd(jPt)) continue;

      const maxHalf = Math.max(...jRefs.map((r) => r.half));
      if (short.len >= maxHalf + 3.5) continue;

      const pShort = pieces[short.idx]!;
      const pCont = pieces[cont.idx]!;
      // Orient short piece away from shared vertex M toward junction J.
      const shortFromM = short.atStart ? pShort.points : [...pShort.points].reverse();
      const jEndFlag = short.atStart ? pShort.isEndOfRoad : pShort.isStartOfRoad;
      if (cont.atStart) {
        pCont.points = dedupePts([...[...shortFromM].reverse(), ...pCont.points.slice(1)]);
        pCont.isStartOfRoad = jEndFlag;
      } else {
        pCont.points = dedupePts([...pCont.points, ...shortFromM.slice(1)]);
        pCont.isEndOfRoad = jEndFlag;
      }
      pieces.splice(short.idx, 1);
      merged = true;
      break;
    }
    if (!merged) break;
  }
  return pieces;
}

function armDepartureDir(
  points: readonly Vec2[],
  lengths: readonly number[],
  totalLength: number,
  atStart: boolean,
  half: number,
): Vec2 {
  const p0 = atStart ? points[0]! : points.at(-1)!;
  const p1 = atStart ? points[1]! : points.at(-2)!;
  const u1 = dir(p0, p1);
  const d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  if (points.length >= 3 && d1 < Math.max(5.0, half * 1.5)) {
    const p2 = atStart ? points[2]! : points.at(-3)!;
    const u2 = dir(p1, p2);
    if (u1[0] * u2[0] + u1[1] * u2[1] < 0.92) {
      const look = Math.min(totalLength, Math.max(8.0, half * 2.0));
      const pLook = ptAlong(points, lengths, atStart ? look : totalLength - look);
      return dir(p0, pLook);
    }
  }
  return u1;
}

export function buildRoadLayout(roads: readonly Road[], bounds?: CityData["bounds"]): RoadLayout {
  const bridgeEnds: Vec2[] = roads.flatMap((r) =>
    r.bridge && r.points.length >= 2 ? [r.points[0]!, r.points.at(-1)!] : [],
  );
  const nearBridgeEnd = (p: Vec2): boolean =>
    bridgeEnds.some((b) => Math.hypot(p[0] - b[0], p[1] - b[1]) <= 2.5);

  const pieces = dissolveShortJunctionStubs(splitAtSharedVertices(roads), nearBridgeEnd);
  const nodes: RoadNodeLayout[] = [];
  const nodeByKey = new Map<string, number>();

  const nodeFor = (p: Vec2): number => {
    const k = keyOf(p);
    let id = nodeByKey.get(k);
    if (id === undefined) {
      id = nodes.length;
      nodeByKey.set(k, id);
      nodes.push({
        id,
        point: p,
        degree: 0,
        kind: "service",
        arms: [],
        kerbArcs: [],
      });
    }
    return id;
  };

  interface WorkingEdge {
    piece: RawSplitPiece;
    lengths: number[];
    totalLength: number;
    u: number;
    v: number;
    trimStart: number;
    trimEnd: number;
  }

  const working: WorkingEdge[] = pieces.map((piece) => {
    const lengths = cumLengths(piece.points);
    const totalLength = lengths.at(-1)!;
    const u = nodeFor(piece.points[0]!);
    const v = nodeFor(piece.points.at(-1)!);
    return { piece, lengths, totalLength, u, v, trimStart: 0, trimEnd: 0 };
  });

  working.forEach((edge, edgeIndex) => {
    const { piece, lengths, totalLength, u, v } = edge;
    const half = piece.road.width / 2;
    const [ux0, uy0] = armDepartureDir(piece.points, lengths, totalLength, true, half);
    nodes[u]!.arms.push({
      edgeIndex,
      atStart: true,
      road: piece.road,
      roadIndex: piece.roadIndex,
      ux: ux0,
      uy: uy0,
      angle: Math.atan2(uy0, ux0),
      half,
      length: totalLength,
      trim: 0,
      inbound: !piece.road.oneway,
    });
    const [ux1, uy1] = armDepartureDir(piece.points, lengths, totalLength, false, half);
    nodes[v]!.arms.push({
      edgeIndex,
      atStart: false,
      road: piece.road,
      roadIndex: piece.roadIndex,
      ux: ux1,
      uy: uy1,
      angle: Math.atan2(uy1, ux1),
      half,
      length: totalLength,
      trim: 0,
      inbound: true,
    });
  });

  const cornerTrims = new Map<number, CornerTrim[]>();

  for (const node of nodes) {
    node.degree = node.arms.length;
    if (node.arms.length === 0) continue;
    node.kind = node.arms.reduce<RoadKind>(
      (best, arm) => (RANK[arm.road.kind] > RANK[best] ? arm.road.kind : best),
      node.arms[0]!.road.kind,
    );
    node.arms.sort((a, b) => a.angle - b.angle);

    if (node.arms.length === 1) continue;

    if (node.arms.length === 2) {
      const [a, b] = node.arms as [RoadNodeArm, RoadNodeArm];
      const dot = a.ux * b.ux + a.uy * b.uy;
      if (dot <= -0.82 && Math.abs(a.half - b.half) < 0.05) continue;
    }

    const capOf = (arm: RoadNodeArm): number => {
      const e = working[arm.edgeIndex]!;
      const farId = arm.atStart ? e.v : e.u;
      return nodes[farId]!.arms.length === 1 ? Math.max(0, arm.length - 0.5) : arm.length * 0.45;
    };
    const trims = node.arms.map((arm, i) => {
      const nextArm = node.arms[(i + 1) % node.arms.length]!;
      return solveCornerTrim(arm, nextArm, capOf(arm), capOf(nextArm));
    });
    cornerTrims.set(node.id, trims);

    for (let i = 0; i < node.arms.length; i++) {
      const arm = node.arms[i]!;
      const prevTrim = trims[(i - 1 + node.arms.length) % node.arms.length]!;
      const currTrim = trims[i]!;
      let trim = Math.min(capOf(arm), Math.max(prevTrim.t2, currTrim.t1));
      if (trim < 0.05) trim = 0;
      arm.trim = trim;
      const e = working[arm.edgeIndex]!;
      if (arm.atStart) e.trimStart = trim;
      else e.trimEnd = trim;
    }
  }

  const edges: TrimmedEdgeLayout[] = working.map((w, edgeIndex) => {
    const { piece, lengths, totalLength, u, v } = w;
    let trimStart = w.trimStart;
    let trimEnd = w.trimEnd;
    if (trimStart + trimEnd >= totalLength - 0.2) {
      const scale = (totalLength - 0.2) / Math.max(trimStart + trimEnd, 1e-4);
      trimStart *= Math.max(0, scale);
      trimEnd *= Math.max(0, scale);
    }
    const centerline = slicePts(piece.points, lengths, trimStart, totalLength - trimEnd);
    const { left: leftEdge, right: rightEdge } = offsetSides(centerline, piece.road.width / 2);

    const nodeU = nodes[u]!;
    const nodeV = nodes[v]!;
    let startCap: TrimmedEdgeLayout["startCap"];
    if (nodeU.degree === 1 && piece.isStartOfRoad && centerline.length >= 2) {
      const capKind: EndCapKind = nearBridgeEnd(nodeU.point)
        ? "open"
        : (piece.road.endCaps?.[0] ?? (nearBounds(nodeU.point, bounds) ? "open" : "culdesac"));
      startCap = buildEndCap(centerline[0]!, centerline[1]!, piece.road.width / 2, capKind);
    }
    let endCap: TrimmedEdgeLayout["endCap"];
    if (nodeV.degree === 1 && piece.isEndOfRoad && centerline.length >= 2) {
      const capKind: EndCapKind = nearBridgeEnd(nodeV.point)
        ? "open"
        : (piece.road.endCaps?.[1] ?? (nearBounds(nodeV.point, bounds) ? "open" : "culdesac"));
      endCap = buildEndCap(centerline.at(-1)!, centerline.at(-2)!, piece.road.width / 2, capKind);
    }

    return {
      edgeIndex,
      road: piece.road,
      roadIndex: piece.roadIndex,
      sOffset: piece.sOffset,
      originalLength: piece.originalLength,
      totalLength,
      u,
      v,
      trimStart,
      trimEnd,
      centerline,
      leftEdge,
      rightEdge,
      ...(startCap ? { startCap } : {}),
      ...(endCap ? { endCap } : {}),
    };
  });

  for (const node of nodes) {
    if (!cornerTrims.has(node.id)) continue;

    const [jx, jy] = node.point;
    const mouthFor = (arm: RoadNodeArm): { right: Vec2; left: Vec2 } => {
      const edge = edges[arm.edgeIndex]!;
      if (arm.atStart) {
        return { right: edge.rightEdge[0]!, left: edge.leftEdge[0]! };
      }
      return { right: edge.leftEdge.at(-1)!, left: edge.rightEdge.at(-1)! };
    };

    const rawRing: Vec2[] = [];
    let kerbArcs: Vec2[][] = [];
    const mouths = node.arms.map((arm) => mouthFor(arm));
    const n = node.arms.length;
    const skipLeft = new Array<boolean>(n).fill(false);
    const skipRight = new Array<boolean>(n).fill(false);
    const skipCornerKerb = new Array<boolean>(n).fill(false);
    if (n >= 3) {
      for (let i = 0; i < n; i++) {
        const curr = node.arms[i]!;
        const nextIdx = (i + 1) % n;
        const next = node.arms[nextIdx]!;
        const currMouth = mouths[i]!;
        const nextMouth = mouths[nextIdx]!;
        const sweep = (((next.angle - curr.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        if (sweep < Math.PI - 0.08 && cross2([jx, jy], currMouth.left, nextMouth.right) < -0.5) {
          if (cross2(currMouth.right, currMouth.left, nextMouth.right) < 0) {
            skipLeft[i] = true;
            skipCornerKerb[i] = true;
          } else if (cross2(currMouth.left, nextMouth.right, nextMouth.left) < 0) {
            skipRight[nextIdx] = true;
            skipCornerKerb[i] = true;
          }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const curr = node.arms[i]!;
      const next = node.arms[(i + 1) % n]!;
      const currMouth = mouths[i]!;
      const nextMouth = mouths[(i + 1) % n]!;
      if (!skipRight[i]) rawRing.push(currMouth.right);
      if (!skipLeft[i]) rawRing.push(currMouth.left);
      if (!skipCornerKerb[i]) {
        const arc = dedupePts(buildCornerArc(jx, jy, curr, next, currMouth.left, nextMouth.right));
        if (arc.length > 2) rawRing.push(...arc.slice(1, -1));
        if (arc.length >= 2) kerbArcs.push(arc);
      }
    }

    let ring = dedupePts(rawRing);
    if (
      ring.length >= 2 &&
      Math.hypot(ring[0]![0] - ring.at(-1)![0], ring[0]![1] - ring.at(-1)![1]) < 1e-4
    ) {
      ring.pop();
    }
    if (ring.length >= 3) {
      if (signedArea(ring) < 0) ring.reverse();
      if (hasSelfIntersection(ring)) {
        const hull = convexHull(ring);
        if (hull.length >= 3 && Math.abs(signedArea(hull)) > 0.05) {
          ring = hull;
          kerbArcs = [];
          for (let i = 0; i < hull.length; i++) {
            const a = hull[i]!;
            const b = hull[(i + 1) % hull.length]!;
            const isMouth = mouths.some(
              (m) =>
                (Math.hypot(m.right[0] - a[0], m.right[1] - a[1]) < 0.05 &&
                  Math.hypot(m.left[0] - b[0], m.left[1] - b[1]) < 0.05) ||
                (Math.hypot(m.left[0] - a[0], m.left[1] - a[1]) < 0.05 &&
                  Math.hypot(m.right[0] - b[0], m.right[1] - b[1]) < 0.05),
            );
            if (!isMouth) kerbArcs.push([a, b]);
          }
        }
      }
      if (Math.abs(signedArea(ring)) > 0.05) {
        node.polygon = ring;
        node.kerbArcs = kerbArcs;
      }
    }
  }

  return { nodes, edges, nodeByKey };
}

export function roadLayoutPolygons(layout: RoadLayout, margin = 0): Vec2[][] {
  const polys: Vec2[][] = [];
  for (const edge of layout.edges) {
    const line = edge.centerline;
    if (line.length < 2) continue;
    const half = edge.road.width / 2 + margin;
    const { left, right } =
      margin === 0 ? { left: edge.leftEdge, right: edge.rightEdge } : offsetSides(line, half);
    for (let i = 1; i < line.length; i++) {
      const ring = [right[i - 1]!, right[i]!, left[i]!, left[i - 1]!].map(([x, y]): Vec2 => [
        round2(x),
        round2(y),
      ]);
      if (Math.abs(signedArea(ring)) > 0.01) polys.push(ring);
    }
    if (edge.startCap?.polygon && edge.startCap.polygon.length >= 3) {
      polys.push(edge.startCap.polygon);
    }
    if (edge.endCap?.polygon && edge.endCap.polygon.length >= 3) {
      polys.push(edge.endCap.polygon);
    }
  }
  for (const node of layout.nodes) {
    if (node.polygon && node.polygon.length >= 3) {
      polys.push(node.polygon.map(([x, y]): Vec2 => [round2(x), round2(y)]));
    }
  }
  return polys;
}

export function pointNearRoadLayout(x: number, y: number, layout: RoadLayout, margin = 0): boolean {
  for (const edge of layout.edges) {
    const half = edge.road.width / 2 + margin;
    const line = edge.centerline;
    for (let i = 1; i < line.length; i++) {
      if (distanceToSegment(x, y, line[i - 1]!, line[i]!) <= half) return true;
    }
  }
  return false;
}
