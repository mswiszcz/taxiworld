import type { Road, RoadKind, Vec2 } from "@taxiworld/shared";
import { SpatialGrid, dedupe, distanceToSegment } from "./cityMath.ts";

export interface FilledGap {
  a: Vec2;
  b: Vec2;
  half: number;
}

export interface LaneGapStrip {
  leftRun: Vec2[];
  rightRun: Vec2[];
  kind: RoadKind;
  lift: number;
  avgGap: number;
}

const DEFAULT_RANK: Record<RoadKind, number> = {
  pedestrian: 0,
  service: 1,
  minor: 2,
  major: 3,
};

const DEFAULT_LIFT: Record<RoadKind, number> = {
  pedestrian: 0.04,
  service: 0.11,
  minor: 0.12,
  major: 0.13,
};

/**
 * Checks whether a 2D point lies inside any parallel-lane infill capsule.
 */
export function insideFilledGap(
  x: number,
  y: number,
  gaps: SpatialGrid<FilledGap>,
  pad = 0.25,
): boolean {
  for (const gap of gaps.near(x, y, Math.max(0.5, pad))) {
    if (distanceToSegment(x, y, gap.a, gap.b) <= gap.half + pad) return true;
  }
  return false;
}

/**
 * Finds narrow pavement slivers (<= 3.2 m) between parallel drivable carriageways and returns
 * both asphalt infill strips and their spatial capsules for kerb trimming and scatter exclusion.
 */
export function findLaneGapStrips(
  roads: readonly Road[],
  options: {
    drapeStep?: number;
    lifts?: Record<RoadKind, number>;
    ranks?: Record<RoadKind, number>;
    effWidth?: ReadonlyMap<Road, number>;
  } = {},
): { strips: LaneGapStrip[]; gaps: SpatialGrid<FilledGap> } {
  const drapeStep = options.drapeStep ?? 3;
  const lifts = options.lifts ?? DEFAULT_LIFT;
  const ranks = options.ranks ?? DEFAULT_RANK;
  const effWidth = options.effWidth;

  interface Seg {
    id: number;
    road: Road;
    a: Vec2;
    b: Vec2;
    half: number;
    ux: number;
    uy: number;
    len: number;
  }

  const segments: Seg[] = [];
  const segGrid = new SpatialGrid<Seg>(32);
  for (const road of roads) {
    if (road.bridge || road.kind === "pedestrian") continue;
    const line = dedupe(road.points);
    const half = (effWidth?.get(road) ?? road.width) / 2;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      const seg: Seg = {
        id: segments.length,
        road,
        a,
        b,
        half,
        ux: (b[0] - a[0]) / len,
        uy: (b[1] - a[1]) / len,
        len,
      };
      segments.push(seg);
      segGrid.insertBox(
        Math.min(a[0], b[0]) - half,
        Math.min(a[1], b[1]) - half,
        Math.max(a[0], b[0]) + half,
        Math.max(a[1], b[1]) + half,
        seg,
      );
    }
  }

  const insideOther = (
    x: number,
    y: number,
    exclude: ReadonlySet<Road>,
    margin: number,
  ): boolean => {
    for (const seg of segGrid.near(x, y, Math.max(0, margin) + 2)) {
      if (exclude.has(seg.road)) continue;
      if (distanceToSegment(x, y, seg.a, seg.b) < seg.half + margin) return true;
    }
    return false;
  };

  const gaps = new SpatialGrid<FilledGap>(32);
  const strips: LaneGapStrip[] = [];

  for (const segA of segments) {
    const midAx = (segA.a[0] + segA.b[0]) * 0.5;
    const midAy = (segA.a[1] + segA.b[1]) * 0.5;
    const searchR = segA.len * 0.5 + segA.half + 5;
    const [ax, ay] = segA.a;
    const { ux, uy } = segA;
    const nx = -uy;
    const ny = ux;
    for (const segB of segGrid.near(midAx, midAy, searchR)) {
      if (segB.id <= segA.id || segB.road === segA.road) continue;
      if (Math.abs(ux * segB.ux + uy * segB.uy) < 0.7) continue;

      const dbx0 = segB.a[0] - ax;
      const dby0 = segB.a[1] - ay;
      const dbx1 = segB.b[0] - ax;
      const dby1 = segB.b[1] - ay;
      const sa0 = dbx0 * ux + dby0 * uy;
      const da0 = dbx0 * nx + dby0 * ny;
      const sb0 = dbx1 * ux + dby1 * uy;
      const db0 = dbx1 * nx + dby1 * ny;

      const lo = Math.max(0, Math.min(sa0, sb0));
      const hi = Math.min(segA.len, Math.max(sa0, sb0));
      if (hi - lo < 2.0) continue;

      const spanS = sb0 - sa0;
      if (Math.abs(spanS) < 1e-6) continue;
      const dAt = (s: number) => da0 + ((db0 - da0) * (s - sa0)) / spanS;
      const dLo = dAt(lo);
      const dHi = dAt(hi);
      if (dLo * dHi < 0 && Math.min(Math.abs(dLo), Math.abs(dHi)) > 0.5) continue;

      const gapLo = Math.abs(dLo) - segA.half - segB.half;
      const gapHi = Math.abs(dHi) - segA.half - segB.half;
      if (
        Math.max(gapLo, gapHi) <= 0.02 ||
        Math.min(gapLo, gapHi) > 3.2 ||
        Math.max(gapLo, gapHi) > 3.8
      ) {
        continue;
      }

      const steps = Math.max(1, Math.ceil((hi - lo) / drapeStep));
      const sign = dLo >= 0 ? 1 : -1;
      const pair = new Set<Road>([segA.road, segB.road]);
      const kind = ranks[segA.road.kind] >= ranks[segB.road.kind] ? segA.road.kind : segB.road.kind;
      const lift = Math.min(lifts[segA.road.kind], lifts[segB.road.kind]) - 0.005;

      let leftRun: Vec2[] = [];
      let rightRun: Vec2[] = [];
      let midStart: Vec2 | undefined;
      let midEnd: Vec2 | undefined;
      let runGapSum = 0;
      let runGapMax = 0;

      let runStartS = 0;
      let runEndS = 0;

      const flush = (): void => {
        if (leftRun.length >= 2 && midStart && midEnd && runGapMax > 0.02) {
          if (Math.abs(runStartS) < 0.5) {
            const dx = leftRun[0]![0] - leftRun[1]![0];
            const dy = leftRun[0]![1] - leftRun[1]![1];
            const len = Math.hypot(dx, dy);
            if (len > 0.2) {
              const ext = 0.75 / len;
              leftRun.unshift([leftRun[0]![0] + dx * ext, leftRun[0]![1] + dy * ext]);
              const rx = rightRun[0]![0] - rightRun[1]![0];
              const ry = rightRun[0]![1] - rightRun[1]![1];
              const rlen = Math.hypot(rx, ry) || len;
              const rext = 0.75 / rlen;
              rightRun.unshift([rightRun[0]![0] + rx * rext, rightRun[0]![1] + ry * rext]);
            }
          }
          if (Math.abs(runEndS - segA.len) < 0.5) {
            const n = leftRun.length;
            const dx = leftRun[n - 1]![0] - leftRun[n - 2]![0];
            const dy = leftRun[n - 1]![1] - leftRun[n - 2]![1];
            const len = Math.hypot(dx, dy);
            if (len > 0.2) {
              const ext = 0.75 / len;
              leftRun.push([leftRun[n - 1]![0] + dx * ext, leftRun[n - 1]![1] + dy * ext]);
              const rx = rightRun[n - 1]![0] - rightRun[n - 2]![0];
              const ry = rightRun[n - 1]![1] - rightRun[n - 2]![1];
              const rlen = Math.hypot(rx, ry) || len;
              const rext = 0.75 / rlen;
              rightRun.push([rightRun[n - 1]![0] + rx * rext, rightRun[n - 1]![1] + ry * rext]);
            }
          }
          strips.push({
            leftRun,
            rightRun,
            kind,
            lift,
            avgGap: runGapSum / leftRun.length,
          });
          const half = Math.max(runGapMax * 0.5 + 0.35, 0.8);
          gaps.insertBox(
            Math.min(midStart[0], midEnd[0]) - half,
            Math.min(midStart[1], midEnd[1]) - half,
            Math.max(midStart[0], midEnd[0]) + half,
            Math.max(midStart[1], midEnd[1]) + half,
            { a: midStart, b: midEnd, half },
          );
        }
        leftRun = [];
        rightRun = [];
        midStart = undefined;
        midEnd = undefined;
        runGapSum = 0;
        runGapMax = 0;
        runStartS = 0;
        runEndS = 0;
      };

      for (let i = 0; i <= steps; i++) {
        const s = lo + ((hi - lo) * i) / steps;
        const absD = Math.abs(dAt(s));
        const gap = absD - segA.half - segB.half;
        if (gap < -0.5 || gap > 3.4) {
          flush();
          continue;
        }
        const offA = sign * Math.max(0, segA.half - 0.35);
        const offB = sign * Math.max(Math.abs(offA) + 0.15, absD - segB.half + 0.35);
        const ptA: Vec2 = [ax + ux * s + nx * offA, ay + uy * s + ny * offA];
        const ptB: Vec2 = [ax + ux * s + nx * offB, ay + uy * s + ny * offB];
        const mid: Vec2 = [(ptA[0] + ptB[0]) * 0.5, (ptA[1] + ptB[1]) * 0.5];
        if (insideOther(mid[0], mid[1], pair, -0.2)) {
          flush();
          continue;
        }
        if (sign > 0) {
          leftRun.push(ptB);
          rightRun.push(ptA);
        } else {
          leftRun.push(ptA);
          rightRun.push(ptB);
        }
        if (!midStart) {
          midStart = mid;
          runStartS = s;
        }
        midEnd = mid;
        runEndS = s;
        runGapSum += Math.max(0, gap);
        runGapMax = Math.max(runGapMax, gap);
      }
      flush();
    }
  }
  return { strips, gaps };
}
