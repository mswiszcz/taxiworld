import { Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { GROUND_LAYERS } from "../groundOcclusion.ts";
import { RING_SECONDS, ShockRings, ringRadius } from "./shockRings.ts";

const STEP = 1 / 60;

function radiusOf(rings: ShockRings, index = 0): number {
  const matrix = new Matrix4();
  rings.mesh.getMatrixAt(index, matrix);
  const scale = new Vector3();
  matrix.decompose(new Vector3(), new Quaternion(), scale);
  return scale.x;
}

function run(rings: ShockRings, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += STEP) rings.update(STEP);
}

describe("ringRadius", () => {
  it("grows while the ring lives", () => {
    expect(ringRadius(0.5, 4, false)).toBeGreaterThan(ringRadius(0.2, 4, false));
  });

  it("peaks before it vanishes", () => {
    expect(ringRadius(0.7, 4, false)).toBeCloseTo(4, 1);
    expect(ringRadius(1, 4, false)).toBe(0);
  });

  describe("with reduced motion", () => {
    it("holds one size for the whole life", () => {
      expect(ringRadius(0.1, 4, true)).toBe(ringRadius(0.6, 4, true));
      expect(ringRadius(1, 4, true)).toBe(0);
    });
  });
});

describe("ShockRings", () => {
  describe("without rings", () => {
    it("draws nothing", () => {
      expect(new ShockRings(false).mesh.visible).toBe(false);
    });
  });

  describe("when emitted on a slope", () => {
    it("lies along the ground, not through it", () => {
      const rings = new ShockRings(false);
      const slope = 0.25;
      rings.emit(0, 0, 10, 4, "#ffffff", slope, 0);
      const matrix = new Matrix4();
      rings.mesh.getMatrixAt(0, matrix);
      const uphill = new Vector3(1, 0, 0).applyMatrix4(matrix);
      const downhill = new Vector3(-1, 0, 0).applyMatrix4(matrix);
      expect(uphill.y - (10 + slope * uphill.x)).toBeGreaterThan(0);
      expect(uphill.y - (10 + slope * uphill.x)).toBeLessThan(0.5);
      expect(downhill.y - (10 + slope * downhill.x)).toBeGreaterThan(0);
      expect(downhill.y - (10 + slope * downhill.x)).toBeLessThan(0.5);
    });
  });

  describe("when the ground gradient is a step", () => {
    it("tips no steeper than the steepest ramp", () => {
      const rings = new ShockRings(false);
      rings.emit(0, 0, 0, 4, "#ffffff", 50, 0);
      const matrix = new Matrix4();
      rings.mesh.getMatrixAt(0, matrix);
      const across = new Vector3(1, 0, 0)
        .applyMatrix4(matrix)
        .sub(new Vector3(-1, 0, 0).applyMatrix4(matrix));
      expect(across.y / across.x).toBeLessThanOrEqual(0.3 + 1e-6);
      expect(across.y).toBeGreaterThan(0);
    });
  });

  describe("when the ground rises to the north", () => {
    it("tilts the north edge up", () => {
      const rings = new ShockRings(false);
      rings.emit(0, 0, 0, 4, "#ffffff", 0, 0.25);
      const matrix = new Matrix4();
      rings.mesh.getMatrixAt(0, matrix);
      const north = new Vector3(0, 0, -1).applyMatrix4(matrix);
      const south = new Vector3(0, 0, 1).applyMatrix4(matrix);
      expect(north.y).toBeGreaterThan(south.y);
    });
  });

  describe("when drawn over the ground", () => {
    it("comes after every ground layer", () => {
      expect(new ShockRings(false).mesh.renderOrder).toBeGreaterThan(
        Math.max(...Object.values(GROUND_LAYERS)),
      );
    });
  });

  describe("when a ring is emitted", () => {
    it("is drawn at once and expands", () => {
      const rings = new ShockRings(false);
      rings.emit(0, 0, 0, 4, "#ffffff");
      expect(rings.mesh.visible).toBe(true);
      rings.update(STEP);
      const early = radiusOf(rings);
      run(rings, 0.1);
      expect(radiusOf(rings)).toBeGreaterThan(early);
    });

    it("is gone after its life", () => {
      const rings = new ShockRings(false);
      rings.emit(0, 0, 0, 4, "#ffffff");
      run(rings, RING_SECONDS + 0.05);
      expect(rings.count).toBe(0);
      expect(rings.mesh.visible).toBe(false);
    });
  });

  describe("with reduced motion", () => {
    it("shows a static mark for the same time", () => {
      const rings = new ShockRings(true);
      rings.emit(0, 0, 0, 4, "#ffffff");
      rings.update(STEP);
      const first = radiusOf(rings);
      run(rings, 0.15);
      expect(radiusOf(rings)).toBe(first);
      run(rings, RING_SECONDS);
      expect(rings.count).toBe(0);
    });
  });

  describe("when more rings arrive than slots", () => {
    it("replaces the oldest one", () => {
      const rings = new ShockRings(false, 2);
      rings.emit(0, 0, 0, 3, "#ffffff");
      run(rings, 0.1);
      rings.emit(1, 0, 0, 3, "#ffffff");
      rings.emit(2, 0, 0, 3, "#ffffff");
      expect(rings.count).toBe(2);
      const xs = [0, 1].map((slot) => {
        const matrix = new Matrix4();
        rings.mesh.getMatrixAt(slot, matrix);
        return new Vector3().setFromMatrixPosition(matrix).x;
      });
      expect(xs.sort()).toEqual([1, 2]);
    });
  });
});
