import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ChunkPool } from "./chunks.ts";
import type { Chunk } from "./shatter.ts";

const STEP = 1 / 60;

const chunk = (overrides: Partial<Chunk> = {}): Chunk => ({
  x: 0,
  y: 0,
  z: 1,
  vx: 0,
  vy: 0,
  vz: 0,
  color: "#ffffff",
  size: 0.3,
  life: 1,
  ...overrides,
});

const uploads = (pool: ChunkPool): number[] => [
  pool.mesh.instanceMatrix.version,
  pool.mesh.instanceColor!.version,
];

describe("ChunkPool", () => {
  describe("when freshly built", () => {
    it("draws one invisible primer instance", () => {
      const pool = new ChunkPool(1, false);
      const scale = new Vector3().setFromMatrixScale(pool.mesh.getMatrixAt(0, new Matrix4()));
      expect(pool.mesh.count).toBe(1);
      expect(scale.length()).toBe(0);
    });

    it("drops the primer on the first update", () => {
      const pool = new ChunkPool(1, false);
      pool.update(STEP);
      expect(pool.mesh.count).toBe(0);
      expect(pool.mesh.visible).toBe(true);
    });
  });

  describe("with a slab chunk", () => {
    it("draws it at its own proportions", () => {
      const pool = new ChunkPool(1, false, "slab", 8);
      pool.emit([chunk({ size: 2, dims: [1, 0.5, 0.05] })], 0);
      pool.update(STEP);
      const scale = new Vector3().setFromMatrixScale(pool.mesh.getMatrixAt(0, new Matrix4()));
      expect(scale.x).toBeCloseTo(2);
      expect(scale.y).toBeCloseTo(1);
      expect(scale.z).toBeCloseTo(0.1);
    });
  });

  describe("without live chunks", () => {
    it("uploads nothing", () => {
      const pool = new ChunkPool(1, false);
      const before = uploads(pool);
      pool.update(STEP);
      pool.update(STEP);
      expect(uploads(pool)).toEqual(before);
    });
  });

  describe("with live chunks", () => {
    it("uploads only the live range", () => {
      const pool = new ChunkPool(1, false);
      pool.emit([chunk(), chunk({ x: 2 })], 0);
      pool.update(STEP);
      expect(pool.mesh.count).toBe(2);
      expect(pool.mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }]);
      expect(pool.mesh.instanceColor!.updateRanges).toEqual([{ start: 0, count: 6 }]);
    });
  });

  describe("when the last chunk dies", () => {
    it("stays renderable with zero count", () => {
      const pool = new ChunkPool(1, false);
      pool.emit([chunk({ life: STEP / 2 })], 0);
      pool.update(STEP);
      expect(pool.mesh.count).toBe(0);
      expect(pool.mesh.visible).toBe(true);
    });
  });
});

describe("ChunkPool.expire", () => {
  it("drops every live chunk next update", () => {
    const pool = new ChunkPool(1, false);
    pool.emit([chunk(), chunk({ x: 2 })], 0);
    pool.update(STEP);
    pool.expire();
    pool.update(STEP);
    expect(pool.mesh.count).toBe(0);
  });
});
