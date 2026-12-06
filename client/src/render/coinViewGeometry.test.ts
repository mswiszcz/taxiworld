import { Box3, SphereGeometry, Vector3, type BufferAttribute, type BufferGeometry } from "three";
import { COINS } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { coinGeometry, hoopBulbOffsets, hoopGeometry } from "./coinViewGeometry.ts";

function triangleAreas(geometry: BufferGeometry): number[] {
  const position = geometry.getAttribute("position");
  const index = geometry.index!;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  return Array.from({ length: index.count / 3 }, (_, triangle) => {
    a.fromBufferAttribute(position, index.getX(triangle * 3));
    b.fromBufferAttribute(position, index.getX(triangle * 3 + 1));
    c.fromBufferAttribute(position, index.getX(triangle * 3 + 2));
    return b.sub(a).cross(c.sub(a)).length() / 2;
  });
}

describe("coinGeometry", () => {
  it("is 0.22 m thick", () => {
    const { rim, faces } = coinGeometry();
    const box = new Box3().setFromBufferAttribute(rim.getAttribute("position") as BufferAttribute);
    expect(box.max.z - box.min.z).toBeCloseTo(0.22, 5);
    const faceBox = new Box3().setFromBufferAttribute(
      faces.getAttribute("position") as BufferAttribute,
    );
    expect(faceBox.max.z).toBeLessThanOrEqual(box.max.z);
    expect(faceBox.min.z).toBeGreaterThanOrEqual(box.min.z);
  });

  it("has no zero-area triangles", () => {
    const { rim, faces } = coinGeometry();
    for (const area of [...triangleAreas(rim), ...triangleAreas(faces)]) {
      expect(area).toBeGreaterThan(1e-6);
    }
  });

  it("maps both faces to the same upright picture", () => {
    const { faces } = coinGeometry();
    const position = faces.getAttribute("position");
    const uv = faces.getAttribute("uv");
    const sides = new Set<number>();
    for (let vertex = 0; vertex < position.count; vertex++) {
      const facing = Math.sign(position.getZ(vertex));
      sides.add(facing);
      expect(uv.getY(vertex)).toBeCloseTo(0.5 + position.getY(vertex) / 1.24, 5);
      expect(uv.getX(vertex)).toBeCloseTo(0.5 + (facing * position.getX(vertex)) / 1.24, 5);
    }
    expect([...sides].sort()).toEqual([-1, 1]);
  });
});

describe("hoopGeometry", () => {
  it("has bulbs on a tube around the coins", () => {
    const geometry = hoopGeometry();
    const position = geometry.getAttribute("position");
    const offsets = hoopBulbOffsets();
    const perBulb = new SphereGeometry(0.32, 4, 2).getAttribute("position").count;
    const first = position.count - offsets.length * perBulb;
    offsets.forEach(({ right, up }, bulb) => {
      const box = new Box3();
      for (let i = 0; i < perBulb; i++) {
        box.expandByPoint(new Vector3().fromBufferAttribute(position, first + bulb * perBulb + i));
      }
      const centre = box.getCenter(new Vector3());
      expect(centre.x).toBeCloseTo(right, 5);
      expect(centre.y).toBeCloseTo(up, 5);
      expect(Math.hypot(right, up)).toBeGreaterThanOrEqual(COINS.ringRadius + 0.62 + 0.16);
    });
  });
});
