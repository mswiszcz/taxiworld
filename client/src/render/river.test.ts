import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { riverPath, waterExits } from "./river.ts";

const bounds = { minX: 0, minY: 0, maxX: 400, maxY: 300 };
const bend: Vec2[] = [
  [-10, 100],
  [250, 100],
  [250, -10],
  [330, -10],
  [330, 180],
  [-10, 180],
];

describe("waterExits", () => {
  it("finds where water leaves the map", () => {
    const exits = waterExits(bend, bounds);
    expect(exits.map((exit) => exit.edge).sort()).toEqual(["south", "west"]);
    const west = exits.find((exit) => exit.edge === "west")!;
    expect(west.from).toBeGreaterThanOrEqual(96);
    expect(west.to).toBeLessThanOrEqual(184);
  });

  describe("with a lake", () => {
    it("reports no exits", () => {
      const lake: Vec2[] = [
        [100, 100],
        [200, 100],
        [200, 200],
        [100, 200],
      ];
      expect(waterExits(lake, bounds)).toEqual([]);
    });
  });
});

describe("riverPath", () => {
  const path = riverPath(bend, bounds);

  it("runs from one exit to the other", () => {
    const [start, end] = [path.points[0]!, path.points.at(-1)!];
    const touches = (p: Vec2) => (p[0] < 16 ? "west" : p[1] < 16 ? "south" : "none");
    expect([touches(start), touches(end)].sort()).toEqual(["south", "west"]);
  });

  it("stays on the water", () => {
    for (const [x, y] of path.points) expect(pointInPolygon(x, y, bend)).toBe(true);
  });

  it("keeps to the middle of the channel", () => {
    const straight = path.points.filter(([x]) => x > 40 && x < 200);
    for (const [, y] of straight) expect(Math.abs(y - 140)).toBeLessThan(12);
  });

  it("reports the channel half width", () => {
    expect(Math.max(...path.halfWidths)).toBeGreaterThanOrEqual(32);
  });

  describe("with a lake", () => {
    it("has no path", () => {
      const lake: Vec2[] = [
        [100, 100],
        [200, 100],
        [200, 200],
        [100, 200],
      ];
      expect(riverPath(lake, bounds).points).toEqual([]);
    });
  });
});
