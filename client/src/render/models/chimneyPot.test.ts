import { Box3, Vector3, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { chimneyPot, chimneyPotPair } from "./chimneyPot.ts";

function triangles(geometry: BufferGeometry): Vector3[][] {
  const position = geometry.getAttribute("position");
  const corner = (i: number) => new Vector3().fromBufferAttribute(position, i);
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const at = (k: number) => (index ? index.getX(k) : k);
  return Array.from({ length: count / 3 }, (_, t) => [0, 1, 2].map((k) => corner(at(t * 3 + k))));
}

function bounds(geometry: BufferGeometry): Box3 {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

describe("chimneyPot", () => {
  const pot = chimneyPot();

  it("stays within 24 triangles", () => {
    expect(triangles(pot).length).toBeLessThanOrEqual(24);
  });

  it("stands 0.5 m tall from its base", () => {
    expect(bounds(pot).min.y).toBeCloseTo(0);
    expect(bounds(pot).max.y).toBeCloseTo(0.5);
  });

  it("fits within a 0.2 m radius", () => {
    const position = pot.getAttribute("position");
    for (let i = 0; i < position.count; i++)
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeLessThanOrEqual(0.2 + 1e-6);
  });

  it("faces every triangle outward", () => {
    for (const [a, b, c] of triangles(pot)) {
      const normal = new Vector3().subVectors(b!, a!).cross(new Vector3().subVectors(c!, a!));
      const centre = new Vector3().add(a!).add(b!).add(c!).setY(0);
      if (normal.lengthSq() > 1e-12) expect(normal.dot(centre)).toBeGreaterThan(0);
    }
  });

  it("leaves the base open", () => {
    const flat = triangles(pot).filter((corners) => corners.every((corner) => corner.y < 1e-6));
    expect(flat).toEqual([]);
  });
});

describe("chimneyPotPair", () => {
  const pair = chimneyPotPair();

  it("doubles the single pot", () => {
    expect(triangles(pair).length).toBe(triangles(chimneyPot()).length * 2);
  });

  it("keeps the two pots apart", () => {
    const xs = Array.from(pair.getAttribute("position").array).filter((_, i) => i % 3 === 0);
    expect(xs.filter((x) => x < 0).length).toBe(xs.length / 2);
    expect(xs.filter((x) => x > 0).length).toBe(xs.length / 2);
    expect(bounds(pair).getCenter(new Vector3()).x).toBeCloseTo(0);
  });
});
