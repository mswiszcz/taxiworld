import { mulberry32 } from "@taxiworld/shared";
import { Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  DEBRIS_SHAPES,
  DebrisPool,
  barGeometry,
  clumpGeometry,
  leafClusterGeometry,
  shardGeometry,
  splinterGeometry,
} from "./debrisPool.ts";
import type { Chunk, DebrisShape } from "./shatter.ts";

const STEP = 1 / 60;

const chunk = (overrides: Partial<Chunk> = {}): Chunk => ({
  x: 0,
  y: 0,
  z: 1,
  vx: 0,
  vy: 0,
  vz: 0,
  color: "#ffffff",
  size: 1,
  life: 5,
  ...overrides,
});

function readSlotTransform(pool: DebrisPool, slot = 0) {
  const m = new Matrix4();
  pool.mesh.getMatrixAt(slot, m);
  const pos = new Vector3();
  const quat = new Quaternion();
  const scale = new Vector3();
  m.decompose(pos, quat, scale);
  const up = new Vector3(0, 1, 0).applyQuaternion(quat);
  return { pos, up, scale };
}

describe("DebrisPool geometries", () => {
  it("builds 5 distinct non-indexed geometries with position and normal only", () => {
    const builders = [
      clumpGeometry,
      splinterGeometry,
      shardGeometry,
      barGeometry,
      leafClusterGeometry,
    ];
    const counts: number[] = [];
    for (const build of builders) {
      const geo = build();
      expect(geo.getIndex()).toBeNull();
      expect(Object.keys(geo.attributes).sort()).toEqual(["normal", "position"]);
      counts.push(geo.getAttribute("position").count);
      geo.dispose();
    }
    expect(new Set(counts).size).toBeGreaterThanOrEqual(3);
  });
});

describe("DebrisPool ground contact and settling", () => {
  it("samples groundAt dynamically so chunks flying off a raised kerb onto a sunken road hit the lower ground", () => {
    // Pavement x < 2 at height 2.0; sunken road x >= 2 at height 0.0
    const groundAt = (x: number) => (x < 2 ? 2.0 : 0.0);
    const pool = new DebrisPool(1, mulberry32(1), 8, groundAt);

    pool.emit(
      [
        chunk({
          x: 0,
          y: 0,
          z: 2.3,
          vx: 8,
          vz: 2,
          shape: "splinter",
          size: 0.4,
          life: 10,
        }),
      ],
      2.0,
    );

    for (let i = 0; i < 180; i++) pool.update(STEP);

    const { pos } = readSlotTransform(pool, 0);
    // Must have landed on the road (x > 2, y_three ~= 0), NOT floating at 2.0!
    expect(pos.x).toBeGreaterThan(2);
    expect(pos.y).toBeLessThan(0.15);
    expect(pos.y).toBeGreaterThanOrEqual(0);
    pool.dispose();
  });

  it("settles flat/elongated shapes flush on the ground rather than standing on edge", () => {
    const pool = new DebrisPool(1, mulberry32(2), 16, () => 0);
    const shapes: DebrisShape[] = ["splinter", "shard", "bar", "leaf"];
    for (const shape of shapes) {
      pool.emit([chunk({ x: 0, z: 1.5, vx: 2, vz: 3, shape, life: 10 })], 0);
    }

    for (let i = 0; i < 240; i++) pool.update(STEP);

    for (let slot = 0; slot < shapes.length; slot++) {
      const { pos, up } = readSlotTransform(pool, slot);
      expect(pos.y).toBeLessThan(0.25);
      expect(up.y).toBeGreaterThan(0.98);
    }
    pool.dispose();
  });

  it("sleeps once settled on the ground, then wakes to shrink and disappear", () => {
    const pool = new DebrisPool(1, mulberry32(3), 4, () => 0);
    pool.emit([chunk({ z: 0.1, shape: "shard", life: 3 })], 0);

    for (let i = 0; i < 60; i++) pool.update(STEP);
    const rested = readSlotTransform(pool, 0);

    // Next second while sleeping: matrix stays frozen (zero wasted updates)
    for (let i = 0; i < 60; i++) pool.update(STEP);
    const stillResting = readSlotTransform(pool, 0);
    expect(stillResting.pos.y).toBe(rested.pos.y);
    expect(stillResting.scale.x).toBe(rested.scale.x);
    expect(pool.count).toBe(1);

    // Advance into final SHRINK_SECONDS (0.5 s) -> shrinks and expires
    for (let i = 0; i < 100; i++) pool.update(STEP);
    expect(pool.count).toBe(0);
    expect(pool.mesh.getVisibleAt(0)).toBe(false);
    pool.dispose();
  });

  it("recycles the shortest-lived chunk first when full", () => {
    const pool = new DebrisPool(1, mulberry32(4), 2, () => 0);
    pool.emit(
      [
        chunk({ x: 1, z: 0.2, shape: DEBRIS_SHAPES[0], life: 1 }),
        chunk({ x: 2, z: 0.2, shape: DEBRIS_SHAPES[1], life: 12 }),
      ],
      0,
    );
    pool.update(STEP);
    pool.emit([chunk({ x: 3, z: 0.2, shape: DEBRIS_SHAPES[2], life: 8 })], 0);
    pool.update(STEP);

    expect(pool.count).toBe(2);
    const xs = [0, 1].map((slot) => Math.round(readSlotTransform(pool, slot).pos.x));
    expect(xs.sort()).toEqual([2, 3]);
    pool.dispose();
  });
});
