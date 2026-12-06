import type { Road, Vec2 } from "@taxiworld/shared";
import type { CabPose } from "./view.ts";

const LANE_SHARE = 0.25;

function along(points: readonly Vec2[], step: number): CabPose[] {
  const poses: CabPose[] = [];
  const total = points
    .slice(1)
    .reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0);
  let next = Math.min(step, total) / 2;
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    const length = Math.hypot(bx - ax, by - ay);
    if (length === 0) continue;
    for (; next <= start + length; next += step) {
      const t = (next - start) / length;
      poses.push({
        x: ax + (bx - ax) * t,
        y: ay + (by - ay) * t,
        heading: Math.atan2(by - ay, bx - ax),
      });
    }
    start += length;
  }
  return poses;
}

export function samplePoses(roads: readonly Road[], step: number): CabPose[] {
  const poses: CabPose[] = [];
  for (const road of roads) {
    if (road.kind !== "major" || road.bridge) continue;
    const directions = road.oneway ? [road.points] : [road.points, [...road.points].reverse()];
    for (const points of directions) {
      const lane = road.width * LANE_SHARE;
      for (const pose of along(points, step)) {
        poses.push({
          x: pose.x - Math.sin(pose.heading) * lane,
          y: pose.y + Math.cos(pose.heading) * lane,
          heading: pose.heading,
        });
      }
    }
  }
  return poses;
}
