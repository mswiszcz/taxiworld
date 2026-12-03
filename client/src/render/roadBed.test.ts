import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import type { Road } from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { sinkRoadBed } from "./roadBed.ts";
import { meshHeight } from "./terrainGeometry.ts";

const grid = { cellSize: 8, cols: 9, rows: 9, minX: 0, minY: 0 };
const RIDGE = 4;
const ridge = Float32Array.from({ length: 81 }, (_, i) => (i % 9 === RIDGE ? 2 : 0));

function road(bridge = false): Road {
  return {
    kind: "major",
    width: 10,
    bridge,
    points: [
      [1, 32],
      [63, 32],
    ],
  };
}

function roadHeightAt(geometry: BufferGeometry, x: number, y: number): number {
  const position = geometry.getAttribute("position");
  const index = geometry.index!;
  let best = -Infinity;
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const ax = position.getX(a);
    const ay = -position.getZ(a);
    const [bx, by] = [position.getX(b) - ax, -position.getZ(b) - ay];
    const [cx, cy] = [position.getX(c) - ax, -position.getZ(c) - ay];
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-9) continue;
    const u = ((x - ax) * cy - (y - ay) * cx) / det;
    const v = (bx * (y - ay) - by * (x - ax)) / det;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    const ha = position.getY(a);
    best = Math.max(best, ha + u * (position.getY(b) - ha) + v * (position.getY(c) - ha));
  }
  return best;
}

describe("sinkRoadBed", () => {
  const surface: CitySurface = {
    surfaceHeight: (x, y) => meshHeight(grid, ridge, x, y),
    terrainHeight: (x, y) => meshHeight(grid, ridge, x, y),
    deckHeight: (x, y) => meshHeight(grid, ridge, x, y),
    waterLevel: () => 0,
  };

  describe("with a ridge across a road", () => {
    const { roads } = buildCityGeometry({ buildings: [], roads: [road()], areas: [] }, surface);
    const sunk = sinkRoadBed(grid, ridge, [road()]);

    it("keeps terrain under the asphalt", () => {
      for (let x = 2; x < 62; x += 0.5) {
        for (let dy = -4.5; dy <= 4.5; dy += 1.5) {
          expect(meshHeight(grid, sunk, x, 32 + dy)).toBeLessThan(roadHeightAt(roads!, x, 32 + dy));
        }
      }
    });

    it("leaves ground off the road alone", () => {
      expect(sunk[RIDGE]).toBe(2);
      expect(sunk[8 * 9 + RIDGE]).toBe(2);
    });
  });

  describe("with a bridge", () => {
    it("leaves the ground below alone", () => {
      expect(sinkRoadBed(grid, ridge, [road(true)])).toEqual(ridge);
    });
  });

  describe("on a linear slope", () => {
    const slope = Float32Array.from({ length: 81 }, (_, i) => (i % 9) * 0.8);

    it("leaves constant-grade terrain unsunk", () => {
      expect(sinkRoadBed(grid, slope, [road()])).toEqual(slope);
    });
  });
});
