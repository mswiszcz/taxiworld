import { type Road, type RoadKind, type Vec2 } from "@taxiworld/shared";
import { dedupe, ringCentroid, signedArea } from "./cityMath.ts";
import { findJunctions, isContinuation, outgoingArms, type OutgoingArm } from "./streetMarkings.ts";

export interface JunctionPatch {
  centre: Vec2;
  ring: Vec2[];
  outerEdges: [Vec2, Vec2][];
  kind: RoadKind;
}

const RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };
const CLUSTER_DIST = 14;
const CLUSTER_LINK_LEN = 18;
const MAX_CLUSTER_DIAG = 36;
const MAX_CLUSTER_AREA = 900;

function cross(o: Vec2, a: Vec2, b: Vec2): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

export function convexHull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (input: Vec2[]): Vec2[] => {
    const chain: Vec2[] = [];
    for (const point of input) {
      while (chain.length >= 2 && cross(chain.at(-2)!, chain.at(-1)!, point) <= 0) chain.pop();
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

function cornerArc(jx: number, jy: number, curr: OutgoingArm, next: OutgoingArm): Vec2[] {
  const leftCurr: Vec2 = [jx - curr.uy * curr.half, jy + curr.ux * curr.half];
  const rightNext: Vec2 = [jx + next.uy * next.half, jy - next.ux * next.half];
  const sweep = (((next.angle - curr.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (sweep < 1e-4) return [leftCurr, rightNext];

  if (sweep < Math.PI - 0.15) {
    const det = curr.uy * next.ux - curr.ux * next.uy;
    if (Math.abs(det) <= 0.12) return [leftCurr, rightNext];
    const dx = rightNext[0] - leftCurr[0];
    const dy = rightNext[1] - leftCurr[1];
    const t1 = (dy * next.ux - dx * next.uy) / det;
    const t2 = (curr.ux * dy - curr.uy * dx) / det;
    if (!Number.isFinite(t1) || !Number.isFinite(t2) || t1 < -curr.half || t2 < -next.half) {
      return [leftCurr, rightNext];
    }
    const maxT1 = Math.min(curr.length * 0.45, Math.max(curr.half, next.half) * 2.2);
    const maxT2 = Math.min(next.length * 0.45, Math.max(curr.half, next.half) * 2.2);
    const c1 = Math.max(0, Math.min(t1, maxT1));
    const c2 = Math.max(0, Math.min(t2, maxT2));
    const p1: Vec2 = [leftCurr[0] + curr.ux * c1, leftCurr[1] + curr.uy * c1];
    const p2: Vec2 = [rightNext[0] + next.ux * c2, rightNext[1] + next.uy * c2];
    const ctrl: Vec2 = [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
    const fillet = Math.min(
      2.5,
      Math.max(0, curr.length * 0.45 - c1),
      Math.max(0, next.length * 0.45 - c2),
    );
    if (fillet < 0.35) {
      return t1 === c1 && t2 === c2 ? [ctrl] : [p1, ctrl, p2];
    }
    const f0: Vec2 = [leftCurr[0] + curr.ux * (c1 + fillet), leftCurr[1] + curr.uy * (c1 + fillet)];
    const f1: Vec2 = [
      rightNext[0] + next.ux * (c2 + fillet),
      rightNext[1] + next.uy * (c2 + fillet),
    ];
    return quadBezier(f0, ctrl, f1, 4);
  }

  if (sweep > Math.PI + 0.15) {
    const midAngle = curr.angle + sweep * 0.5;
    const radius = (curr.half + next.half) * 0.5;
    const midPt: Vec2 = [jx + Math.cos(midAngle) * radius, jy + Math.sin(midAngle) * radius];
    return [leftCurr, midPt, rightNext];
  }

  return [leftCurr, rightNext];
}

interface PositionedArm extends OutgoingArm {
  origin: Vec2;
}

interface SinglePatch extends JunctionPatch {
  arms: PositionedArm[];
}

export function junctionPatches(
  roads: readonly Road[],
  avoid: (x: number, y: number) => boolean = () => false,
): JunctionPatch[] {
  const nonBridge = roads.filter((road) => !road.bridge);
  const singles: SinglePatch[] = [];

  for (const junction of findJunctions(nonBridge).values()) {
    if (isContinuation(junction)) continue;
    const arms = outgoingArms(junction);
    if (arms.length < 2) continue;
    const [jx, jy] = junction.point;
    const ring: Vec2[] = [];
    const outerEdges: [Vec2, Vec2][] = [];
    const pushPoint = (p: Vec2): Vec2 => {
      const prev = ring.at(-1);
      if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) <= 0.15) return prev;
      ring.push(p);
      return p;
    };

    for (let i = 0; i < arms.length; i++) {
      const curr = arms[i]!;
      const next = arms[(i + 1) % arms.length]!;
      const arc = cornerArc(jx, jy, curr, next);
      let prevPt = pushPoint(arc[0]!);
      for (let k = 1; k < arc.length; k++) {
        const curPt = pushPoint(arc[k]!);
        if (curPt !== prevPt) outerEdges.push([prevPt, curPt]);
        prevPt = curPt;
      }
    }
    if (
      ring.length >= 2 &&
      Math.hypot(ring[0]![0] - ring.at(-1)![0], ring[0]![1] - ring.at(-1)![1]) <= 0.15
    ) {
      ring.pop();
    }
    if (ring.length < 3) continue;

    const kind = [...junction.roads].reduce(
      (best, road) => (RANK[road.kind] > RANK[best] ? road.kind : best),
      arms[0]!.road.kind,
    );
    singles.push({
      centre: junction.point,
      ring,
      outerEdges: outerEdges.filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.2),
      kind,
      arms: arms.map((arm) => ({ ...arm, origin: junction.point })),
    });
  }

  if (singles.length <= 1) {
    return singles.map(({ centre, ring, outerEdges, kind }) => ({
      centre,
      ring,
      outerEdges,
      kind,
    }));
  }

  // Union-find to cluster closely spaced junction nodes (dual carriageways, staggered crossroads)
  const parent = singles.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < singles.length; i++) {
    const a = singles[i]!.centre;
    for (let j = i + 1; j < singles.length; j++) {
      const b = singles[j]!.centre;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= CLUSTER_DIST) unite(i, j);
    }
  }
  const indexByKey = new Map<string, number>(
    singles.map((s, i) => [`${s.centre[0]},${s.centre[1]}`, i]),
  );
  for (const road of nonBridge) {
    if (road.kind === "pedestrian") continue;
    const line = dedupe(road.points);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > CLUSTER_LINK_LEN) continue;
      const ia = indexByKey.get(`${a[0]},${a[1]}`);
      const ib = indexByKey.get(`${b[0]},${b[1]}`);
      if (ia !== undefined && ib !== undefined) unite(ia, ib);
    }
  }

  const groups = new Map<number, SinglePatch[]>();
  singles.forEach((s, i) => {
    const r = find(i);
    const list = groups.get(r);
    if (list) list.push(s);
    else groups.set(r, [s]);
  });

  const patches: JunctionPatch[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      const { centre, ring, outerEdges, kind } = group[0]!;
      patches.push({ centre, ring, outerEdges, kind });
      continue;
    }
    const hull = convexHull(group.flatMap((s) => s.ring));
    const xs = hull.map((p) => p[0]);
    const ys = hull.map((p) => p[1]);
    const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const area = Math.abs(signedArea(hull));
    const centre = ringCentroid(hull);
    const hitsAvoid =
      avoid(centre[0], centre[1]) ||
      hull.some((p) => avoid(p[0], p[1])) ||
      hull.some((p, i) => {
        const q = hull[(i + 1) % hull.length]!;
        return avoid((p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5);
      });
    if (hull.length < 3 || diag > MAX_CLUSTER_DIAG || area > MAX_CLUSTER_AREA || hitsAvoid) {
      for (const { centre: c, ring, outerEdges, kind } of group) {
        patches.push({ centre: c, ring, outerEdges, kind });
      }
      continue;
    }
    const allArms = group.flatMap((s) => s.arms);
    const outerEdges: [Vec2, Vec2][] = [];
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i]!;
      const b = hull[(i + 1) % hull.length]!;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.2) continue;
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      const onArm = allArms.some(({ origin, ux, uy, length, half }) => {
        const dx = mx - origin[0];
        const dy = my - origin[1];
        const along = dx * ux + dy * uy;
        const perp = Math.abs(-dx * uy + dy * ux);
        return along > 0.15 && along < length && perp <= half - 0.15;
      });
      if (!onArm) outerEdges.push([a, b]);
    }
    const kind = group.reduce(
      (best, s) => (RANK[s.kind] > RANK[best] ? s.kind : best),
      group[0]!.kind,
    );
    patches.push({ centre, ring: hull, outerEdges, kind });
  }
  return patches;
}
