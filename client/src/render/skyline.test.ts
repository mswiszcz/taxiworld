import { describe, expect, it } from "vitest";
import {
  EDGE_MARGIN,
  exitRects,
  horizonSilhouettes,
  outskirtBlocks,
  type Rect,
} from "./skyline.ts";

const bounds = { minX: -500, minY: -400, maxX: 500, maxY: 400 };

const overlaps = (a: Rect, b: Rect) =>
  a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

describe("outskirtBlocks", () => {
  const blocks = outskirtBlocks(bounds, 300, []);

  it("fills a ring around the map", () => {
    expect(blocks.length).toBeGreaterThan(200);
  });

  it("keeps out of the playable map", () => {
    const inner = {
      minX: bounds.minX - EDGE_MARGIN,
      minY: bounds.minY - EDGE_MARGIN,
      maxX: bounds.maxX + EDGE_MARGIN,
      maxY: bounds.maxY + EDGE_MARGIN,
    };
    expect(blocks.some((block) => overlaps(block.rect, inner))).toBe(false);
  });

  it("stays within the band", () => {
    for (const { rect } of blocks) {
      expect(rect.minX).toBeGreaterThan(bounds.minX - 300 - 40);
      expect(rect.maxY).toBeLessThan(bounds.maxY + 300 + 40);
    }
  });

  it("mixes parks among buildings", () => {
    expect(blocks.some((block) => block.park)).toBe(true);
    expect(blocks.some((block) => !block.park && block.height > 10)).toBe(true);
  });

  describe("with a river leaving the map", () => {
    it("leaves the river channel open", () => {
      const water = exitRects([{ edge: "east", from: 300, to: 500 }], bounds, 300);
      const blocks = outskirtBlocks(bounds, 300, water);
      expect(blocks.some((block) => overlaps(block.rect, water[0]!))).toBe(false);
    });
  });
});

describe("exitRects", () => {
  it("extends the exit outward", () => {
    const [rect] = exitRects([{ edge: "south", from: 100, to: 300 }], bounds, 250);
    expect(rect).toEqual({ minX: -400, maxX: -200, minY: -650, maxY: -399 });
  });
});

describe("horizonSilhouettes", () => {
  it("spreads around the full circle", () => {
    const ring = horizonSilhouettes(40);
    expect(ring).toHaveLength(40);
    expect(Math.max(...ring.map((s) => s.angle))).toBeGreaterThan(Math.PI * 1.9);
  });
});
