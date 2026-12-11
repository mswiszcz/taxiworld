import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { KAIJU_VISUAL_SCALE, RC_VISUAL_SCALE } from "@taxiworld/shared";
import {
  IMMUNE_SHIELD_COUNT,
  IMMUNE_SHIELD_RADIUS,
  immuneOrbitRingGeometry,
  immuneShieldGeometry,
  immuneShieldMaterials,
  immuneShieldOrbit,
  writeImmuneShieldMatrix,
} from "./immuneShield.ts";

describe("immuneShieldGeometry", () => {
  const geometry = immuneShieldGeometry();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const position = geometry.getAttribute("position");

  it("stays chunky, watertight-wound, and within low-poly budget", () => {
    const triangles = position.count / 3;
    expect(triangles).toBeGreaterThanOrEqual(100);
    expect(triangles).toBeLessThanOrEqual(240);

    // Positive signed volume proves triangles are consistently wound outward.
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const cross = new Vector3();
    let volume6 = 0;
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i);
      b.fromBufferAttribute(position, i + 1);
      c.fromBufferAttribute(position, i + 2);
      volume6 += a.dot(cross.crossVectors(b, c));
    }
    expect(volume6).toBeGreaterThan(0.05);
  });

  it("matches the two material groups with heater-shield proportions and front/back symmetry", () => {
    expect(geometry.groups.length).toBe(immuneShieldMaterials().length);
    expect(box.max.x).toBeCloseTo(-box.min.x, 5);
    expect(box.max.z).toBeCloseTo(-box.min.z, 5);
    const width = box.max.x - box.min.x;
    const height = box.max.y - box.min.y;
    const depth = box.max.z - box.min.z;
    expect(height).toBeGreaterThan(width);
    expect(depth).toBeGreaterThan(0.2);
  });

  it("sizes the connecting orbit ring to the shield radius", () => {
    const ring = immuneOrbitRingGeometry();
    ring.computeBoundingBox();
    const outer = ring.boundingBox!.max.x;
    expect(outer).toBeGreaterThan(IMMUNE_SHIELD_RADIUS);
    expect(outer - IMMUNE_SHIELD_RADIUS).toBeLessThan(0.15);
    ring.dispose();
  });
});

describe("immuneShieldOrbit and writeImmuneShieldMatrix", () => {
  const cabFootprint = { length: 4.4, width: 2.1 };
  const busFootprint = { length: 9.3, width: 2.4 };

  it("clears the vehicle footprint for normal cabs, Juggernaut bus, Micro Cab, and Kaiju", () => {
    const normal = immuneShieldOrbit(cabFootprint, { busVisible: false, scaleXZ: 1, scaleY: 1 });
    const bus = immuneShieldOrbit(busFootprint, { busVisible: true, scaleXZ: 1, scaleY: 1 });
    const rc = immuneShieldOrbit(cabFootprint, {
      busVisible: false,
      scaleXZ: RC_VISUAL_SCALE,
      scaleY: RC_VISUAL_SCALE,
    });
    const kaiju = immuneShieldOrbit(cabFootprint, {
      busVisible: false,
      scaleXZ: KAIJU_VISUAL_SCALE,
      scaleY: KAIJU_VISUAL_SCALE,
    });

    expect(normal.radius).toBeGreaterThan(Math.hypot(cabFootprint.length, cabFootprint.width) / 2);
    expect(bus.radius).toBeGreaterThan(Math.hypot(busFootprint.length, busFootprint.width) / 2);
    expect(bus.height).toBeGreaterThan(normal.height);
    expect(rc.radius).toBeLessThan(normal.radius);
    expect(rc.height).toBeGreaterThan(rc.shieldScale * 0.55);
    expect(kaiju.radius).toBeGreaterThan(normal.radius * 1.5);
  });

  it("orbits shields evenly around the cab facing radially outward and freezes under reduced motion", () => {
    const orbit = immuneShieldOrbit(cabFootprint, { busVisible: false, scaleXZ: 1, scaleY: 1 });
    const matrix = new Matrix4();
    const pos = new Vector3();
    const front = new Vector3();
    const radial = new Vector3();
    const angles: number[] = [];

    for (let i = 0; i < IMMUNE_SHIELD_COUNT; i++) {
      writeImmuneShieldMatrix(matrix, 10, -20, 2, 1, i, orbit, 1.5, false);
      pos.setFromMatrixPosition(matrix);
      const dx = pos.x - 10;
      const dz = pos.z - 20;
      expect(Math.hypot(dx, dz)).toBeCloseTo(orbit.radius, 5);
      angles.push(Math.atan2(dz, dx));

      // Local +Z front axis should point radially outward with a slight upward tilt.
      front.set(0, 0, 1).transformDirection(matrix);
      radial.set(dx, 0, dz).normalize();
      expect(front.dot(radial)).toBeGreaterThan(0.95);
      expect(front.y).toBeGreaterThan(0.1);
    }

    // Shields are spaced 90 degrees apart.
    for (let i = 1; i < angles.length; i++) {
      const step = Math.atan2(
        Math.sin(angles[i]! - angles[i - 1]!),
        Math.cos(angles[i]! - angles[i - 1]!),
      );
      expect(step).toBeCloseTo((Math.PI * 2) / IMMUNE_SHIELD_COUNT, 5);
    }

    const movingA = writeImmuneShieldMatrix(
      new Matrix4(),
      0,
      0,
      0,
      1,
      0,
      orbit,
      0,
      false,
    ).elements.slice();
    const movingB = writeImmuneShieldMatrix(
      new Matrix4(),
      0,
      0,
      0,
      1,
      0,
      orbit,
      1,
      false,
    ).elements.slice();
    expect(movingA).not.toEqual(movingB);

    const stillA = writeImmuneShieldMatrix(
      new Matrix4(),
      0,
      0,
      0,
      1,
      0,
      orbit,
      0,
      true,
    ).elements.slice();
    const stillB = writeImmuneShieldMatrix(
      new Matrix4(),
      0,
      0,
      0,
      1,
      0,
      orbit,
      5,
      true,
    ).elements.slice();
    expect(stillA).toEqual(stillB);
  });
});
