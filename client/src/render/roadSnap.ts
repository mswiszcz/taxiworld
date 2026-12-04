import type { Road, Vec2 } from "@taxiworld/shared";
import { SpatialGrid, closestPointOnSegment, dedupe } from "./cityMath.ts";

const MAX_SNAP_EDGE_GAP = 3.6;

interface SnapSeg {
  roadIdx: number;
  segIdx: number;
  a: Vec2;
  b: Vec2;
  ux: number;
  uy: number;
  len: number;
  half: number;
}

/**
 * Snaps dangling `minor` and `service` road endpoints onto nearby drivable road centrelines and
 * inserts matching T-junction split vertices so ribbons, patches, and kerbs meet cleanly.
 */
export function snapRoadEndpoints(
  roads: readonly Road[],
  isBlocked: (x: number, y: number) => boolean = () => false,
): Road[] {
  const out = roads.map((road) => ({ ...road, points: dedupe(road.points) }));
  const isDrivable = (r: Road): boolean => !r.bridge && r.kind !== "pedestrian";

  const vertexCounts = new Map<string, number>();
  for (const r of out) {
    if (!isDrivable(r)) continue;
    const seen = new Set<string>();
    for (const p of r.points) {
      const key = `${p[0]},${p[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      vertexCounts.set(key, (vertexCounts.get(key) ?? 0) + 1);
    }
  }

  const segGrid = new SpatialGrid<SnapSeg>(32);
  out.forEach((road, roadIdx) => {
    if (!isDrivable(road)) return;
    const half = road.width / 2;
    const pts = road.points;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      const seg: SnapSeg = {
        roadIdx,
        segIdx: i - 1,
        a,
        b,
        ux: (b[0] - a[0]) / len,
        uy: (b[1] - a[1]) / len,
        len,
        half,
      };
      segGrid.insertBox(
        Math.min(a[0], b[0]) - half - MAX_SNAP_EDGE_GAP,
        Math.min(a[1], b[1]) - half - MAX_SNAP_EDGE_GAP,
        Math.max(a[0], b[0]) + half + MAX_SNAP_EDGE_GAP,
        Math.max(a[1], b[1]) + half + MAX_SNAP_EDGE_GAP,
        seg,
      );
    }
  });

  // Record splits against original target segment indices: key = `${targetRoadIdx}:${segIdx}`
  const splits = new Map<string, { t: number; point: Vec2 }[]>();
  const endpointEdits: { roadIdx: number; atStart: boolean; point: Vec2; replace: boolean }[] = [];

  out.forEach((road, roadIdx) => {
    if (road.bridge || (road.kind !== "minor" && road.kind !== "service")) return;
    const pts = road.points;
    if (pts.length < 2) return;

    for (const atStart of [true, false]) {
      const ep = atStart ? pts[0]! : pts.at(-1)!;
      const nb = atStart ? pts[1]! : pts.at(-2)!;
      if ((vertexCounts.get(`${ep[0]},${ep[1]}`) ?? 0) > 1) continue;

      const outDx = ep[0] - nb[0];
      const outDy = ep[1] - nb[1];
      const outLen = Math.hypot(outDx, outDy);
      if (outLen < 1e-4) continue;
      const ox = outDx / outLen;
      const oy = outDy / outLen;

      let best: { seg: SnapSeg; c: Vec2; dist: number; t: number } | undefined;
      for (const seg of segGrid.near(ep[0], ep[1], MAX_SNAP_EDGE_GAP + 8)) {
        if (seg.roadIdx === roadIdx) continue;
        const c = closestPointOnSegment(ep[0], ep[1], seg.a, seg.b);
        const dist = Math.hypot(c[0] - ep[0], c[1] - ep[1]);
        const edgeGap = dist - seg.half;
        if (dist < 0.05 || edgeGap > MAX_SNAP_EDGE_GAP) continue;

        const dirX = (c[0] - ep[0]) / dist;
        const dirY = (c[1] - ep[1]) / dist;
        const approachDot = ox * dirX + oy * dirY;
        const parallel = Math.abs(ox * seg.ux + oy * seg.uy) >= 0.85;
        const minDot = dist < 0.8 && !parallel ? 0.15 : parallel ? 0.5 : 0.35;
        if (approachDot <= minDot) continue;

        const midX = (ep[0] + c[0]) * 0.5;
        const midY = (ep[1] + c[1]) * 0.5;
        if (isBlocked(c[0], c[1]) || isBlocked(midX, midY)) continue;

        const t = ((c[0] - seg.a[0]) * seg.ux + (c[1] - seg.a[1]) * seg.uy) / seg.len;
        if (!best || edgeGap < best.dist - best.seg.half) {
          best = { seg, c, dist, t };
        }
      }

      if (!best) continue;
      let snapPt = best.c;
      const dStart = Math.hypot(snapPt[0] - best.seg.a[0], snapPt[1] - best.seg.a[1]);
      const dEnd = Math.hypot(snapPt[0] - best.seg.b[0], snapPt[1] - best.seg.b[1]);
      if (dStart < 0.4) {
        snapPt = best.seg.a;
      } else if (dEnd < 0.4) {
        snapPt = best.seg.b;
      } else {
        const key = `${best.seg.roadIdx}:${best.seg.segIdx}`;
        const list = splits.get(key) ?? [];
        list.push({ t: best.t, point: snapPt });
        splits.set(key, list);
      }
      endpointEdits.push({ roadIdx, atStart, point: snapPt, replace: best.dist < 0.8 });
    }
  });

  // Insert target T-junction split vertices in reverse segment order to preserve original indices
  for (let roadIdx = 0; roadIdx < out.length; roadIdx++) {
    const road = out[roadIdx]!;
    if (!isDrivable(road)) continue;
    const origPts = road.points;
    let changed = false;
    const nextPts: Vec2[] = [];
    for (let i = 0; i < origPts.length; i++) {
      nextPts.push(origPts[i]!);
      if (i + 1 < origPts.length) {
        const list = splits.get(`${roadIdx}:${i}`);
        if (list) {
          changed = true;
          list.sort((p, q) => p.t - q.t);
          for (const item of list) nextPts.push(item.point);
        }
      }
    }
    if (changed) road.points = dedupe(nextPts);
  }

  for (const edit of endpointEdits) {
    const road = out[edit.roadIdx]!;
    if (edit.atStart) {
      if (edit.replace) road.points[0] = edit.point;
      else road.points.unshift(edit.point);
    } else {
      if (edit.replace) road.points[road.points.length - 1] = edit.point;
      else road.points.push(edit.point);
    }
    road.points = dedupe(road.points);
  }

  return out;
}
