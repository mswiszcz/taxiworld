import { describe, expect, it } from "vitest";
import { SpatialGrid } from "./spatialGrid.ts";

describe("SpatialGrid", () => {
  it("finds every point within cellSize across negative and boundary coordinates", () => {
    const cellSize = 32;
    const grid = new SpatialGrid<{ id: number; x: number; y: number }>(cellSize);
    const items = [
      { id: 0, x: -32, y: -32 },
      { id: 1, x: -31.9, y: 0 },
      { id: 2, x: 0, y: 0 },
      { id: 3, x: 31.9, y: 31.9 },
      { id: 4, x: -32.1, y: 0 },
      { id: 5, x: 64.5, y: 0 },
      { id: 6, x: -1200, y: 950 },
    ];
    for (const item of items) grid.insert(item.x, item.y, item);

    const hit: number[] = [];
    grid.query3x3(0, 0, (item) => hit.push(item.id));
    expect(new Set(hit)).toEqual(new Set([0, 1, 2, 3]));
    expect(hit).toHaveLength(4);
  });

  it("clears cleanly and reuses buckets without leaking prior frame items", () => {
    const grid = new SpatialGrid<string>(50);
    grid.insert(10, 10, "frame1");
    grid.clear();
    grid.insert(500, -300, "frame2");

    const nearOrigin: string[] = [];
    grid.query3x3(10, 10, (v) => nearOrigin.push(v));
    expect(nearOrigin).toEqual([]);

    const nearSecond: string[] = [];
    grid.query3x3(490, -290, (v) => nearSecond.push(v));
    expect(nearSecond).toEqual(["frame2"]);
  });

  it("matches brute-force radius search over 500 random points", () => {
    const radius = 250;
    const grid = new SpatialGrid<{ id: number; x: number; y: number }>(radius);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const points = Array.from({ length: 500 }, (_, id) => ({
      id,
      x: (rand() - 0.5) * 3000,
      y: (rand() - 0.5) * 3000,
    }));
    for (const point of points) grid.insert(point.x, point.y, point);

    for (let q = 0; q < 20; q++) {
      const qx = (rand() - 0.5) * 3000;
      const qy = (rand() - 0.5) * 3000;
      const expected = points
        .filter((p) => (p.x - qx) ** 2 + (p.y - qy) ** 2 <= radius ** 2)
        .map((p) => p.id)
        .sort((a, b) => a - b);

      const actual: number[] = [];
      grid.query3x3(qx, qy, (p) => {
        if ((p.x - qx) ** 2 + (p.y - qy) ** 2 <= radius ** 2) actual.push(p.id);
      });
      actual.sort((a, b) => a - b);
      expect(actual).toEqual(expected);
    }
  });
});
