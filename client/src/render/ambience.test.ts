import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cloudPlacement, cloudTint } from "./ambience.ts";

const REACH = 850;
const INDICES = Array.from({ length: 40 }, (_, i) => i);

function place(index: number, time: number): { offset: Vector3; size: number } {
  const offset = new Vector3();
  const size = cloudPlacement(index, time, REACH, offset);
  return { offset, size };
}

describe("cloudPlacement", () => {
  it("keeps clouds inside the fog reach", () => {
    for (const i of INDICES) {
      const { offset } = place(i, 0);
      const ground = Math.hypot(offset.x, offset.z);
      expect(ground).toBeGreaterThan(REACH * 0.25);
      expect(ground).toBeLessThan(REACH * 0.6);
    }
  });

  it("lifts clouds just above the skyline", () => {
    for (const i of INDICES) {
      const { offset } = place(i, 0);
      const elevation = Math.atan2(offset.y, Math.hypot(offset.x, offset.z));
      expect(elevation).toBeGreaterThan(0.08);
      expect(elevation).toBeLessThan(0.4);
    }
  });

  it("surrounds the camera on all sides", () => {
    const quadrants = new Set(
      INDICES.map((i) => {
        const { offset } = place(i, 0);
        return `${Math.sign(offset.x)}${Math.sign(offset.z)}`;
      }),
    );
    expect(quadrants.size).toBe(4);
  });

  it("grows with distance", () => {
    for (const i of INDICES) {
      const near = new Vector3();
      const far = new Vector3();
      const sizeNear = cloudPlacement(i, 0, REACH / 2, near);
      const sizeFar = cloudPlacement(i, 0, REACH, far);
      expect(sizeFar).toBeCloseTo(sizeNear * 2);
    }
  });

  it("stays a small patch of sky", () => {
    for (const i of INDICES) {
      const { offset, size } = place(i, 0);
      const width = (size * 7.5) / Math.hypot(offset.x, offset.z);
      expect(width).toBeGreaterThan(0.03);
      expect(width).toBeLessThan(0.12);
    }
  });

  it("is deterministic per cloud", () => {
    expect(place(7, 12)).toEqual(place(7, 12));
  });

  describe("when time passes", () => {
    it("drifts around the camera", () => {
      const before = place(3, 0).offset;
      const after = place(3, 60).offset;
      expect(after.distanceTo(before)).toBeGreaterThan(1);
      expect(Math.hypot(after.x, after.z)).toBeCloseTo(Math.hypot(before.x, before.z));
    });
  });
});

describe("cloudTint", () => {
  const beige = new BufferGeometry();
  beige.setAttribute("color", new BufferAttribute(new Float32Array([0.58, 0.55, 0.36]), 3));

  it("turns any model colour white", () => {
    const tint = cloudTint(beige);
    const lit = [tint.x * 0.58, tint.y * 0.55, tint.z * 0.36];
    for (const channel of lit) expect(channel).toBeGreaterThan(1);
    expect(lit[2]).toBeGreaterThanOrEqual(lit[0]!);
  });

  it("opts clouds out of fog", () => {
    expect(cloudTint(beige).w).toBe(0);
  });

  describe("without vertex colours", () => {
    it("still opts out of fog", () => {
      expect(cloudTint(undefined).w).toBe(0);
    });
  });
});
