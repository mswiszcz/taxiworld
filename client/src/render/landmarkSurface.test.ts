import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE } from "./facades.ts";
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

  it("leaves metal plain", () => {
    expect(landmarkSurface("gold")).toBe(WALL_SURFACE.plain);
  });

  it("maps brushed steel and dark steel to zinc relief", () => {
    expect(landmarkSurface("brushed_alu")).toBe(WALL_SURFACE.zinc);
    expect(landmarkSurface("steel_dark")).toBe(WALL_SURFACE.zinc);
  });

  it("maps concrete to stucco relief, dark granite to stone, and roof felt to felt", () => {
    expect(landmarkSurface("concrete")).toBe(WALL_SURFACE.stucco);
    expect(landmarkSurface("dark_granite")).toBe(WALL_SURFACE.stone);
    expect(landmarkSurface("roof_felt")).toBe(WALL_SURFACE.felt);
  });

  it("marks window glass apart from every wall surface", () => {
    expect(landmarkSurface("glass_lancet")).toBeLessThan(0);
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

describe("dressLandmark windows", () => {
  function glazed(material: string, ...panes: [number, number, number, number, number][]) {
    const corners = panes.flatMap(
      ([left, right, foot, head, depth]): [number, number, number][] => [
        [left, foot, depth],
        [right, foot, depth],
        [right, head, depth],
        [left, foot, depth],
        [right, head, depth],
        [left, head, depth],
      ],
    );
    const geometry = triangle(...corners);
    const codes = new Float32Array(corners.length).fill(landmarkSurface(material));
    geometry.setAttribute("wallSurface", new BufferAttribute(codes, 1));
    return dressLandmark(geometry);
  }
  const span = (geometry: BufferGeometry, from: number, axis: 0 | 1) => {
    const uv = geometry.getAttribute("uv");
    const values = [0, 1, 2, 3, 4, 5].map((k) =>
      axis === 0 ? uv.getX(from + k) : uv.getY(from + k),
    );
    return [Math.min(...values), Math.max(...values)];
  };

  describe("with a lancet pane", () => {
    const pane = () => glazed("glass_lancet", [10, 11.4, 20, 29.5, 5]);

    it("draws the gothic window row", () => {
      expect(pane().getAttribute("facade").getX(4)).toBe(ATLAS_ROWS.gothic);
    });

    it("fits the pane across one lancet of the tile", () => {
      const [left, right] = span(pane(), 0, 0);
      expect([left, right].map((u) => Number(u!.toFixed(3)))).toEqual([1.155, 1.845]);
    });

    it("fits the pane from the sill to the apex", () => {
      const [foot, head] = span(pane(), 0, 1);
      expect([foot, head].map((v) => Number(v!.toFixed(3)))).toEqual([0.455, 4.465]);
    });

    it("leaves the glass without a wall surface", () => {
      expect(pane().getAttribute("wallSurface").getX(3)).toBe(WALL_SURFACE.plain);
    });
  });

  describe("with two panes on one wall", () => {
    const wall = () => glazed("glass_sash", [0, 1.4, 3, 6.2, 5], [3, 4.4, 3, 6.2, 5]);

    it("fits each pane to the whole window", () => {
      const widths = [0, 6].map((from) => {
        const [left, right] = span(wall(), from, 0);
        return Number((right! - left!).toFixed(3));
      });
      expect(widths).toEqual([1.04, 1.04]);
    });

    it("gives each pane its own bay", () => {
      const bays = [0, 6].map((from) => Math.floor(span(wall(), from, 0)[0]! / 4));
      expect(bays[0]).not.toBe(bays[1]);
    });
  });

  describe("with the thin edge of a glass slab", () => {
    it("keeps it out of the atlas", () => {
      const edge = glazed("glass_lancet", [10, 10.2, 20, 29.5, 5]);
      expect(edge.getAttribute("facade").getX(0)).toBe(NO_ATLAS);
    });
  });

  describe("with glass lying flat", () => {
    it("keeps it out of the atlas", () => {
      const geometry = triangle([0, 3, 0], [0, 3, 2], [2, 3, 0]);
      const codes = new Float32Array(3).fill(landmarkSurface("glass_sash"));
      geometry.setAttribute("wallSurface", new BufferAttribute(codes, 1));
      expect(dressLandmark(geometry).getAttribute("facade").getX(0)).toBe(NO_ATLAS);
    });
  });
});
