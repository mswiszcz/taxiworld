import type { Road } from "@taxiworld/shared";
import { dedupe, distanceToSegment } from "./cityMath.ts";
import { meshHeight, type TerrainGrid } from "./terrainGeometry.ts";

export const ROAD_BED_CLEARANCE = 0.04;
export const ROAD_BED_REACH = 3;
const CHORD_DIRS: readonly (readonly [number, number])[] = [
  [ROAD_BED_REACH, 0],
  [0, ROAD_BED_REACH],
  [2.5, 2.5],
  [2.5, -2.5],
];

export function roadBedNodes(
  grid: TerrainGrid,
  roads: readonly Pick<Road, "points" | "width" | "bridge">[],
): Uint8Array {
  const inside = new Uint8Array(grid.cols * grid.rows);
  for (const road of roads) {
    if (road.bridge) continue;
    const half = road.width / 2;
    const line = dedupe(road.points);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const c0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - half - grid.minX) / grid.cellSize));
      const c1 = Math.min(
        grid.cols - 1,
        Math.floor((Math.max(a[0], b[0]) + half - grid.minX) / grid.cellSize),
      );
      const r0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - half - grid.minY) / grid.cellSize));
      const r1 = Math.min(
        grid.rows - 1,
        Math.floor((Math.max(a[1], b[1]) + half - grid.minY) / grid.cellSize),
      );
      for (let row = r0; row <= r1; row++) {
        const y = grid.minY + row * grid.cellSize;
        for (let col = c0; col <= c1; col++) {
          const x = grid.minX + col * grid.cellSize;
          if (distanceToSegment(x, y, a, b) <= half) inside[row * grid.cols + col] = 1;
        }
      }
    }
  }
  return inside;
}

export function sinkRoadBed(
  grid: TerrainGrid,
  heights: Float32Array,
  roads: readonly Pick<Road, "points" | "width" | "bridge">[],
): Float32Array {
  const inside = roadBedNodes(grid, roads);
  const sunk = heights.slice();
  const gridMaxX = grid.minX + (grid.cols - 1) * grid.cellSize;
  const gridMaxY = grid.minY + (grid.rows - 1) * grid.cellSize;
  inside.forEach((flag, index) => {
    if (!flag) return;
    const col = index % grid.cols;
    const x = grid.minX + col * grid.cellSize;
    const y = grid.minY + ((index - col) / grid.cols) * grid.cellSize;
    let lowestChord = heights[index]!;
    for (const [dx, dy] of CHORD_DIRS) {
      if (x - dx < grid.minX || x + dx > gridMaxX || y - dy < grid.minY || y + dy > gridMaxY) {
        continue;
      }
      const a = meshHeight(grid, heights, x - dx, y - dy);
      const b = meshHeight(grid, heights, x + dx, y + dy);
      lowestChord = Math.min(lowestChord, (a + b) * 0.5);
    }
    if (lowestChord < heights[index]! - ROAD_BED_CLEARANCE) {
      sunk[index] = lowestChord - ROAD_BED_CLEARANCE;
    }
  });
  return sunk;
}
