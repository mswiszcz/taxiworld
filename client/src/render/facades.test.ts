import { describe, expect, it } from "vitest";
import type { Building, Vec2 } from "@taxiworld/shared";
import { ATLAS_ROWS, TALL_GLASS_HEIGHT, facadeStyle } from "./facades.ts";

function block(x: number, y: number, size: number, height: number): Building {
  const footprint: Vec2[] = [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
  return { height, base: 0, footprint };
}

const sample = (size: number, height: number) =>
  Array.from({ length: 60 }, (_, i) => facadeStyle(block(i * 37, i * 11, size, height)));

describe("facadeStyle", () => {
  it("is stable for the same footprint", () => {
    expect(facadeStyle(block(5, 5, 10, 12))).toEqual(facadeStyle(block(5, 5, 10, 12)));
  });

  describe("with tall buildings", () => {
    it("uses glass or office kinds", () => {
      const kinds = new Set(sample(30, TALL_GLASS_HEIGHT + 5).map((style) => style.kind));
      expect([...kinds].sort()).toEqual(["glass", "office"]);
    });

    it("never gets shops on glass", () => {
      const glass = sample(30, 60).filter((style) => style.kind === "glass");
      expect(glass.every((style) => !style.shops)).toBe(true);
    });
  });

  describe("with small low footprints", () => {
    it("mixes townhouse, brick and stucco", () => {
      const kinds = new Set(sample(12, 12).map((style) => style.kind));
      expect([...kinds].sort()).toEqual(["brick", "stucco", "townhouse"]);
    });

    it("puts chimneys on townhouses", () => {
      const houses = sample(12, 12).filter((style) => style.kind === "townhouse");
      expect(houses.every((style) => style.roofDetail === "chimneys")).toBe(true);
    });
  });

  describe("with large mid-rise footprints", () => {
    it("prefers civic stone", () => {
      const civic = sample(50, 20).filter((style) => style.kind === "civic");
      expect(civic.length).toBeGreaterThan(20);
    });
  });

  describe("with an override", () => {
    it("uses gothic windows without shops", () => {
      const style = facadeStyle(block(0, 0, 40, 25), "gothic");
      expect(style.windows).toBe(ATLAS_ROWS.gothic);
      expect(style.shops).toBe(false);
    });
  });
});
