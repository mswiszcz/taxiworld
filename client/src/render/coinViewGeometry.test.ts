import { describe, expect, it } from "vitest";
import {
  COIN_RADIUS,
  HOOP_BULBS,
  coinGeometry,
  hoopBulbOffsets,
  hoopGeometry,
} from "./coinViewGeometry.ts";

const triangles = (geometry: { index: { count: number } | null }) =>
  (geometry.index?.count ?? 0) / 3;

describe("coinGeometry", () => {
  it("is 0.22 m thick and as wide as the coin", () => {
    const { rim, faces } = coinGeometry();
    rim.computeBoundingBox();
    faces.computeBoundingBox();
    expect(rim.boundingBox!.max.z - rim.boundingBox!.min.z).toBeCloseTo(0.22, 5);
    expect(rim.boundingBox!.max.x).toBeCloseTo(COIN_RADIUS, 5);
    expect(faces.boundingBox!.max.z).toBeCloseTo(0.11, 5);
    expect(faces.boundingBox!.min.z).toBeCloseTo(-0.11, 5);
  });

  it("keeps the triangle count of a small prop", () => {
    const { rim, faces } = coinGeometry();
    expect(triangles(rim) + triangles(faces)).toBeLessThan(260);
  });

  it("maps both faces to the same upright picture", () => {
    const { faces } = coinGeometry();
    const position = faces.getAttribute("position");
    const uv = faces.getAttribute("uv");
    const seen = { front: false, back: false };
    for (let vertex = 0; vertex < position.count; vertex++) {
      const side = position.getZ(vertex) > 0 ? "front" : "back";
      const facing = side === "front" ? 1 : -1;
      expect(uv.getX(vertex)).toBeCloseTo(
        0.5 + (facing * position.getX(vertex)) / (2 * COIN_RADIUS),
        5,
      );
      seen[side] = true;
    }
    expect(seen).toEqual({ front: true, back: true });
  });
});

describe("hoopGeometry", () => {
  it("carries a bulb for every offset", () => {
    expect(hoopBulbOffsets()).toHaveLength(HOOP_BULBS);
    const bare = hoopGeometry();
    expect(triangles(bare)).toBeGreaterThan(HOOP_BULBS * 6);
  });

  it("places bulbs on the ring", () => {
    for (const { right, up } of hoopBulbOffsets()) {
      expect(Math.hypot(right, up)).toBeCloseTo(1.6, 5);
    }
  });
});
