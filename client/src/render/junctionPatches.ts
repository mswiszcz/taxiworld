import { pointInPolygon, type Road, type RoadKind, type Vec2 } from "@taxiworld/shared";
import {
  dedupe,
  distanceToSegment,
  lerp,
  ringCentroid,
  signedArea,
  SpatialGrid,
} from "./cityMath.ts";
import { CROWD_DEFAULTS, SIDEWALK_KINDS } from "./crowd.ts";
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
const POCKET_MAX_AREA = 400;
const POCKET_REACH = 2.5;
const POCKET_MAX_STEPS = 64;
const POCKET_PROBE = 0.5;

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
  const centre: Vec2 = [jx, jy];
  const leftCurr: Vec2 = [jx - curr.uy * curr.half, jy + curr.ux * curr.half];
  const rightNext: Vec2 = [jx + next.uy * next.half, jy - next.ux * next.half];
  const sweep = (((next.angle - curr.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (sweep < 1e-4) return [];

  if (sweep < Math.PI - 0.05) {
    const midAngle = curr.angle + sweep * 0.5;
    const maxT1 = Math.min(curr.length * 0.45, Math.max(curr.half, next.half) * 2.2);
    const maxT2 = Math.min(next.length * 0.45, Math.max(curr.half, next.half) * 2.2);
    const bisector = (radius: number): Vec2 => [
      jx + Math.cos(midAngle) * radius,
      jy + Math.sin(midAngle) * radius,
    ];
    const det = curr.uy * next.ux - curr.ux * next.uy;
    if (Math.abs(det) <= 0.12) {
      return [bisector((curr.half + next.half) * 0.5)];
    }

    const dx = rightNext[0] - leftCurr[0];
    const dy = rightNext[1] - leftCurr[1];
    const t1 = (dy * next.ux - dx * next.uy) / det;
    const t2 = (curr.ux * dy - curr.uy * dx) / det;
    if (!Number.isFinite(t1) || !Number.isFinite(t2)) {
      return [bisector((curr.half + next.half) * 0.5)];
    }

    const ix: Vec2 = [leftCurr[0] + curr.ux * t1, leftCurr[1] + curr.uy * t1];
    if (t1 >= 0 && t2 >= 0) {
      if (t1 <= maxT1 && t2 <= maxT2) {
        const fillet = Math.min(2.5, maxT1 - t1, maxT2 - t2);
        if (fillet >= 0.35) {
          const f0: Vec2 = [
            leftCurr[0] + curr.ux * (t1 + fillet),
            leftCurr[1] + curr.uy * (t1 + fillet),
          ];
          const f1: Vec2 = [
            rightNext[0] + next.ux * (t2 + fillet),
            rightNext[1] + next.uy * (t2 + fillet),
          ];
          if (cross(centre, f0, f1) > 0) return quadBezier(f0, ix, f1, 4);
        }
        return [ix];
      }
      const maxR = Math.min(maxT1, maxT2) + (curr.half + next.half) * 0.5;
      const distI = Math.hypot(ix[0] - jx, ix[1] - jy);
      return [bisector(Math.min(distI, maxR))];
    }

    // Asymmetric width step or obtuse interior bend where raw rays cross behind an edge:
    // advance along the two road edges only if that order stays strictly CCW around the node.
    const s1 =
      t1 >= 0 && t2 < 0
        ? Math.min(curr.length * 0.9, t1 + 5.5)
        : t2 >= 0 && t1 < 0
          ? 0
          : Math.max(0, Math.min(curr.length * 0.45, Math.max(0, t1) + 2.0));
    const s2 =
      t2 >= 0 && t1 < 0
        ? Math.min(next.length * 0.9, t2 + 5.5)
        : t1 >= 0 && t2 < 0
          ? 0
          : Math.max(0, Math.min(next.length * 0.45, Math.max(0, t2) + 2.0));
    const p0: Vec2 = [leftCurr[0] + curr.ux * s1, leftCurr[1] + curr.uy * s1];
    const p1: Vec2 = [rightNext[0] + next.ux * s2, rightNext[1] + next.uy * s2];
    const inSector = (p: Vec2): boolean =>
      cross(centre, [jx + curr.ux, jy + curr.uy], p) >= -1e-4 &&
      cross(centre, p, [jx + next.ux, jy + next.uy]) >= -1e-4;
    if (inSector(p0) && inSector(p1) && cross(centre, p0, p1) > 0.05) {
      return [p0, p1];
    }
    if (inSector(ix)) return [ix];
    return [bisector((curr.half + next.half) * 0.5)];
  }

  if (sweep > Math.PI + 0.05) {
    const a0 = Math.atan2(leftCurr[1] - jy, leftCurr[0] - jx);
    const a1 = Math.atan2(rightNext[1] - jy, rightNext[0] - jx);
    const da = (((a1 - a0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    if (da > 0.05 && da <= Math.PI + 0.25) {
      const steps = 4;
      const pts: Vec2[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = a0 + da * t;
        const r = lerp(curr.half, next.half, t);
        pts.push([jx + Math.cos(angle) * r, jy + Math.sin(angle) * r]);
      }
      return pts;
    }
    const midAngle = curr.angle + sweep * 0.5;
    const radius = (curr.half + next.half) * 0.5;
    const midPt: Vec2 = [jx + Math.cos(midAngle) * radius, jy + Math.sin(midAngle) * radius];
    if (cross(centre, leftCurr, rightNext) > 0.05) return [leftCurr, midPt, rightNext];
    return [midPt];
  }

  // Straight ~180° opposite side between two collinear arms: keep radial width step if CCW/collinear
  if (cross(centre, leftCurr, rightNext) >= -0.05) return [leftCurr, rightNext];
  return [[(leftCurr[0] + rightNext[0]) * 0.5, (leftCurr[1] + rightNext[1]) * 0.5]];
}

function segsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const c1 = cross(a, b, c);
  const c2 = cross(a, b, d);
  const c3 = cross(c, d, a);
  const c4 = cross(c, d, b);
  return (
    ((c1 > 1e-6 && c2 < -1e-6) || (c1 < -1e-6 && c2 > 1e-6)) &&
    ((c3 > 1e-6 && c4 < -1e-6) || (c3 < -1e-6 && c4 > 1e-6))
  );
}

function hasSelfIntersection(ring: readonly Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segsIntersect(a, b, ring[j]!, ring[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

function cleanPolygonRing(raw: readonly Vec2[]): Vec2[] {
  const ring: Vec2[] = [];
  for (const p of raw) {
    const prev = ring.at(-1);
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.15) ring.push(p);
  }
  if (
    ring.length >= 2 &&
    Math.hypot(ring[0]![0] - ring.at(-1)![0], ring[0]![1] - ring.at(-1)![1]) <= 0.15
  ) {
    ring.pop();
  }
  if (ring.length < 3) return [];
  if (signedArea(ring) <= 0.05 || hasSelfIntersection(ring)) {
    const hull = convexHull(ring);
    if (hull.length < 3 || signedArea(hull) <= 0.05) return [];
    return hull;
  }
  return ring;
}

function buildOuterEdges(ring: readonly Vec2[], arms: readonly PositionedArm[]): [Vec2, Vec2][] {
  const outerEdges: [Vec2, Vec2][] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= 0.2) continue;
    const mx = (a[0] + b[0]) * 0.5;
    const my = (a[1] + b[1]) * 0.5;
    const onArm = arms.some(({ origin, ux, uy, length, half }) => {
      const dx = mx - origin[0];
      const dy = my - origin[1];
      const along = dx * ux + dy * uy;
      const perp = Math.abs(-dx * uy + dy * ux);
      return along > 0.15 && along < length && perp <= half - 0.15;
    });
    if (!onArm) outerEdges.push([a, b]);
  }
  return outerEdges;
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
    const rawArms = outgoingArms(junction);
    if (rawArms.length < 2) continue;
    const [jx, jy] = junction.point;
    const rawRing: Vec2[] = [];
    for (let i = 0; i < rawArms.length; i++) {
      rawRing.push(...cornerArc(jx, jy, rawArms[i]!, rawArms[(i + 1) % rawArms.length]!));
    }
    const ring = cleanPolygonRing(rawRing);
    if (ring.length < 3) continue;

    const positionedArms: PositionedArm[] = rawArms.map((arm) => ({
      ...arm,
      origin: junction.point,
    }));
    const kind = [...junction.roads].reduce(
      (best, road) => (RANK[road.kind] > RANK[best] ? road.kind : best),
      rawArms[0]!.road.kind,
    );
    singles.push({
      centre: ringCentroid(ring),
      ring,
      outerEdges: buildOuterEdges(ring, positionedArms),
      kind,
      arms: positionedArms,
    });
  }

  const footway = footwayAt(nonBridge);
  const pockets = roadPockets(nonBridge, (x, y) => avoid(x, y) || footway(x, y));
  if (singles.length <= 1) {
    return [
      ...singles.map(({ centre, ring, outerEdges, kind }) => ({ centre, ring, outerEdges, kind })),
      ...pockets,
    ];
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
  const indexByKey = new Map<string, number>();
  singles.forEach((s, i) => {
    const origin = s.arms[0]?.origin ?? s.centre;
    indexByKey.set(`${origin[0]},${origin[1]}`, i);
  });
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
    const outerEdges = buildOuterEdges(
      hull,
      group.flatMap((s) => s.arms),
    );
    const kind = group.reduce(
      (best, s) => (RANK[s.kind] > RANK[best] ? s.kind : best),
      group[0]!.kind,
    );
    patches.push({ centre, ring: hull, outerEdges, kind });
  }
  return [...patches, ...pockets];
}

interface Spoke {
  to: string;
  road: Road;
  angle: number;
}

function roadPockets(
  roads: readonly Road[],
  avoid: (x: number, y: number) => boolean,
): JunctionPatch[] {
  const nodes = new Map<string, { point: Vec2; spokes: Spoke[] }>();
  const nodeOf = (point: Vec2) => {
    const key = `${point[0]},${point[1]}`;
    let node = nodes.get(key);
    if (!node) nodes.set(key, (node = { point, spokes: [] }));
    return { key, node };
  };
  for (const road of roads) {
    if (road.kind === "pedestrian") continue;
    const line = dedupe(road.points);
    for (let i = 1; i < line.length; i++) {
      const a = nodeOf(line[i - 1]!);
      const b = nodeOf(line[i]!);
      const angle = Math.atan2(line[i]![1] - line[i - 1]![1], line[i]![0] - line[i - 1]![0]);
      a.node.spokes.push({ to: b.key, road, angle });
      b.node.spokes.push({ to: a.key, road, angle: angle + Math.PI });
    }
  }
  for (const { spokes } of nodes.values()) {
    for (const spoke of spokes)
      spoke.angle = Math.atan2(Math.sin(spoke.angle), Math.cos(spoke.angle));
    spokes.sort((a, b) => a.angle - b.angle);
  }

  const walked = new Set<string>();
  const pockets: JunctionPatch[] = [];
  for (const [start, { spokes }] of nodes) {
    for (const first of spokes) {
      if (walked.has(`${start}>${first.to}`)) continue;
      const keys = [start];
      const sides: Road[] = [];
      let from = start;
      let spoke = first;
      for (let step = 0; step < POCKET_MAX_STEPS; step++) {
        walked.add(`${from}>${spoke.to}`);
        sides.push(spoke.road);
        if (spoke.to === start) break;
        keys.push(spoke.to);
        const around = nodes.get(spoke.to)!.spokes;
        const back = around.findIndex((s) => s.to === from && s.road === spoke.road);
        from = spoke.to;
        spoke = around[(back - 1 + around.length) % around.length]!;
      }
      if (spoke.to !== start || new Set(keys).size !== keys.length) continue;
      const ring = keys.map((key) => nodes.get(key)!.point);
      const area = signedArea(ring);
      if (area <= 1e-3 || area > POCKET_MAX_AREA) continue;
      if (!isSliver(ring, sides, avoid)) continue;
      pockets.push({
        centre: ringCentroid(ring),
        ring,
        outerEdges: [],
        kind: sides.reduce(
          (best, road) => (RANK[road.kind] > RANK[best] ? road.kind : best),
          sides[0]!.kind,
        ),
      });
    }
  }
  return pockets;
}

function isSliver(
  ring: readonly Vec2[],
  sides: readonly Road[],
  avoid: (x: number, y: number) => boolean,
): boolean {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += POCKET_PROBE) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += POCKET_PROBE) {
      if (!pointInPolygon(x, y, ring as Vec2[])) continue;
      if (avoid(x, y)) return false;
      const reach = Math.min(
        ...ring.map(
          (a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!) - sides[i]!.width / 2,
        ),
      );
      if (reach > POCKET_REACH) return false;
    }
  }
  return true;
}

export function footwayAt(roads: readonly Road[]): (x: number, y: number) => boolean {
  const { kerb, depth } = CROWD_DEFAULTS;
  const grid = new SpatialGrid<[Vec2, Vec2, Road]>(16);
  for (const road of roads) {
    if (road.bridge) continue;
    const reach = road.width / 2 + kerb + depth;
    const line = dedupe(road.points);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      grid.insertBox(
        Math.min(a[0], b[0]) - reach,
        Math.min(a[1], b[1]) - reach,
        Math.max(a[0], b[0]) + reach,
        Math.max(a[1], b[1]) + reach,
        [a, b, road],
      );
    }
  }
  return (x, y) => {
    for (const [a, b, road] of grid.near(x, y, 0)) {
      const clearance = distanceToSegment(x, y, a, b) - road.width / 2;
      if (road.kind === "pedestrian" && clearance < 0) return true;
      if (SIDEWALK_KINDS.has(road.kind) && clearance >= kerb && clearance <= kerb + depth) {
        return true;
      }
    }
    return false;
  };
}
