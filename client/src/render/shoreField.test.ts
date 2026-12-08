import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import {
  SHORE_CELL,
  SHORE_REACH,
  setShoreUvs,
  shoreField,
  squaredDistanceToLand,
  type ShoreField,
} from "./shoreField.ts";

function bruteForce(water: Uint8Array, cols: number): number[] {
  const land: Vec2[] = [];
  for (let i = 0; i < water.length; i++) if (!water[i]) land.push([i % cols, Math.floor(i / cols)]);
  return Array.from(water, (_, i) => {
    const x = i % cols;
    const y = Math.floor(i / cols);
    return land.reduce((best, [lx, ly]) => Math.min(best, (lx - x) ** 2 + (ly - y) ** 2), 1e20);
  });
}

function mask(cols: number, rows: number, wet: (x: number, y: number) => boolean): Uint8Array {
  return Uint8Array.from({ length: cols * rows }, (_, i) =>
    wet(i % cols, Math.floor(i / cols)) ? 1 : 0,
  );
}

describe("squaredDistanceToLand", () => {
  const cases: [string, number, number, (x: number, y: number) => boolean][] = [
    ["a square pond", 12, 10, (x, y) => x > 2 && x < 9 && y > 1 && y < 8],
    ["a diagonal strip", 15, 11, (x, y) => Math.abs(x - y - 2) <= 2],
    ["a single water pixel", 7, 7, (x, y) => x === 3 && y === 3],
    ["all land", 6, 5, () => false],
    ["an irregular lake", 17, 13, (x, y) => (x - 8) ** 2 / 40 + (y - 6) ** 2 / 20 < 1 || x === 2],
  ];
  for (const [name, cols, rows, wet] of cases) {
    it(`with ${name} matches brute force`, () => {
      const water = mask(cols, rows, wet);
      expect(Array.from(squaredDistanceToLand(water, cols, rows))).toEqual(bruteForce(water, cols));
    });
  }

  it("with all water leaves every texel far", () => {
    const distances = squaredDistanceToLand(
      mask(5, 4, () => true),
      5,
      4,
    );
    expect(Math.min(...distances)).toBeGreaterThan(1e19);
  });
});

function sample(field: ShoreField, x: number, y: number): number {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([x, 0, -y]), 3));
  setShoreUvs(geometry, field);
  const shore = geometry.getAttribute("shore");
  const col = Math.floor(shore.getX(0) * field.cols);
  const row = Math.floor(shore.getY(0) * field.rows);
  return field.data[row * field.cols + col]! / 255;
}

const square = (minX: number, minY: number, maxX: number, maxY: number): Vec2[] => [
  [minX, minY],
  [maxX, minY],
  [maxX, maxY],
  [minX, maxY],
];

describe("shoreField", () => {
  it("without water gives one far texel", () => {
    const field = shoreField([]);
    expect([field.cols, field.rows, field.data[0]]).toEqual([1, 1, 255]);
  });

  it("puts foam at the bank and none mid-pond", () => {
    const field = shoreField([square(0, 0, 60, 40)]);
    expect(sample(field, 1, 20)).toBeLessThan(0.2);
    expect(sample(field, 30, 20)).toBe(1);
  });

  it("measures the distance to the bank in metres", () => {
    const field = shoreField([square(0, 0, 60, 40)]);
    expect(sample(field, 5, 20) * SHORE_REACH).toBeCloseTo(5, 0);
  });

  it("packs every body into its own rect", () => {
    const field = shoreField([square(0, 0, 40, 40), square(200, 0, 230, 20)]);
    expect(sample(field, 20, 20)).toBe(1);
    expect(sample(field, 201, 10)).toBeLessThan(0.15);
    expect(field.cols * field.rows).toBeLessThan(((70 * 70 + 60 * 50) / SHORE_CELL ** 2) * 1.6);
  });

  describe("with a river crossing the map bounds", () => {
    const bounds = { minX: -100, minY: -100, maxX: 100, maxY: 100 };
    const field = shoreField([square(-100, -20, 100, 20)], bounds);

    it("keeps the river mouth free of foam", () => {
      expect(sample(field, 99, 0)).toBe(1);
      expect(sample(field, -99, 0)).toBe(1);
    });

    it("keeps foam along both banks at the edge", () => {
      expect(sample(field, 99, 19)).toBeLessThan(0.2);
      expect(sample(field, -99, -19)).toBeLessThan(0.2);
    });

    it("samples outside strips as the mouth", () => {
      expect(sample(field, 400, 0)).toBe(1);
      expect(sample(field, 400, 19)).toBeLessThan(0.2);
    });
  });
});
