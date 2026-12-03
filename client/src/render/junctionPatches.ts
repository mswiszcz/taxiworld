import type { Road, RoadKind, Vec2 } from "@taxiworld/shared";
import { dedupe, direction } from "./cityMath.ts";
import { findJunctions } from "./streetMarkings.ts";

export interface JunctionPatch {
  centre: Vec2;
  ring: Vec2[];
  outerEdges: [Vec2, Vec2][];
  kind: RoadKind;
}

const RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };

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

function armCorners(road: Road, point: Vec2): Vec2[] {
  const line = dedupe(road.points);
  const half = road.width / 2;
  return line.flatMap((vertex, i) => {
    if (vertex[0] !== point[0] || vertex[1] !== point[1]) return [];
    return [line[i - 1], line[i + 1]].flatMap((neighbour) => {
      if (!neighbour) return [];
      const [dx, dy] = direction(point, neighbour);
      return [
        [point[0] - dy * half, point[1] + dx * half],
        [point[0] + dy * half, point[1] - dx * half],
      ] as Vec2[];
    });
  });
}

interface ArmSegment {
  ux: number;
  uy: number;
  length: number;
  half: number;
}

function armSegments(roads: readonly Road[], point: Vec2): ArmSegment[] {
  const segments: ArmSegment[] = [];
  for (const road of roads) {
    const line = dedupe(road.points);
    const half = road.width / 2;
    line.forEach((vertex, i) => {
      if (vertex[0] !== point[0] || vertex[1] !== point[1]) return;
      for (const neighbour of [line[i - 1], line[i + 1]]) {
        if (!neighbour) continue;
        const length = Math.hypot(neighbour[0] - point[0], neighbour[1] - point[1]);
        if (length < 1e-6) continue;
        const [ux, uy] = direction(point, neighbour);
        segments.push({ ux, uy, length, half });
      }
    });
  }
  return segments;
}

export function junctionPatches(roads: readonly Road[]): JunctionPatch[] {
  const patches: JunctionPatch[] = [];
  for (const junction of findJunctions(roads.filter((road) => !road.bridge)).values()) {
    const arms = [...junction.roads];
    const ring = convexHull(arms.flatMap((road) => armCorners(road, junction.point)));
    if (ring.length < 3) continue;
    const segments = armSegments(arms, junction.point);
    const [jx, jy] = junction.point;
    const outerEdges: [Vec2, Vec2][] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.2) continue;
      const dx = (a[0] + b[0]) * 0.5 - jx;
      const dy = (a[1] + b[1]) * 0.5 - jy;
      const onArm = segments.some(({ ux, uy, length, half }) => {
        const along = dx * ux + dy * uy;
        const perp = Math.abs(-dx * uy + dy * ux);
        return along > 0.15 && along < length && perp <= half - 0.15;
      });
      if (!onArm) outerEdges.push([a, b]);
    }
    const kind = arms.reduce(
      (best, road) => (RANK[road.kind] > RANK[best] ? road.kind : best),
      arms[0]!.kind,
    );
    patches.push({ centre: junction.point, ring, outerEdges, kind });
  }
  return patches;
}
