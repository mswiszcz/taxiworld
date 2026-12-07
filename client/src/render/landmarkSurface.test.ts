import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { NO_ATLAS, WALL_SURFACE } from "./facades.ts";
import { dressLandmark, landmarkSurface } from "./landmarkSurface.ts";

function triangle(...corners: [number, number, number][]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flat()), 3));
  return geometry;
}

function uvs(geometry: BufferGeometry): number[][] {
  const uv = geometry.getAttribute("uv");
  return [0, 1, 2].map((i) => [uv.getX(i), uv.getY(i)]);
}

describe("landmarkSurface", () => {
  it("gives stone materials the ashlar surface", () => {
    expect(landmarkSurface("portland")).toBe(WALL_SURFACE.stone);
  });

  it("gives slate roofs the slate surface", () => {
    expect(landmarkSurface("slate")).toBe(WALL_SURFACE.slate);
  });

  it("leaves metal and glass plain", () => {
    expect([landmarkSurface("gold"), landmarkSurface("glass")]).toEqual([
      WALL_SURFACE.plain,
      WALL_SURFACE.plain,
    ]);
  });

  it("leaves an unknown material plain", () => {
    expect(landmarkSurface("marzipan")).toBe(WALL_SURFACE.plain);
  });
});

describe("dressLandmark", () => {
  describe("with a wall facing south", () => {
    const wall = () => dressLandmark(triangle([2, 1, 5], [6, 1, 5], [6, 4, 5]));

    it("runs u along the wall in metres", () => {
      const [a, b] = uvs(wall());
      expect(b![0]! - a![0]!).toBeCloseTo(4);
    });

    it("runs v up the wall from the model base", () => {
      expect(uvs(wall()).map(([, v]) => v)).toEqual([1, 1, 4]);
    });

    it("sets the face normal on every corner", () => {
      const normal = wall().getAttribute("normal");
      expect([normal.getX(2), normal.getY(2), normal.getZ(2)]).toEqual([0, 0, 1]);
    });
  });

  describe("with a slanted wall", () => {
    it("measures u along the slant, not along an axis", () => {
      const [a, b] = uvs(dressLandmark(triangle([0, 0, 0], [3, 0, -4], [3, 2, -4])));
      expect(Math.abs(b![0]! - a![0]!)).toBeCloseTo(5);
    });
  });

  describe("with a flat top", () => {
    it("maps the ground plane in metres", () => {
      expect(uvs(dressLandmark(triangle([1, 7, 2], [1, 7, 6], [4, 7, 2])))).toEqual([
        [1, 2],
        [1, 6],
        [4, 2],
      ]);
    });
  });

  describe("with a collapsed triangle", () => {
    it("still writes finite uvs", () => {
      const flat = uvs(dressLandmark(triangle([1, 1, 1], [1, 1, 1], [2, 2, 2]))).flat();
      expect(flat.every(Number.isFinite)).toBe(true);
    });
  });

  it("marks every corner as outside the facade atlas", () => {
    const facade = dressLandmark(triangle([0, 0, 0], [1, 0, 0], [1, 1, 0])).getAttribute("facade");
    expect([facade.getX(1), facade.getY(1)]).toEqual([NO_ATLAS, NO_ATLAS]);
  });
});
