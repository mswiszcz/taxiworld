import { describe, expect, it } from "vitest";
import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
  type BufferGeometry,
} from "three";
import {
  bridgeSpans,
  openShore,
  throughRiver,
  Waterfront,
  type Area,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { pointInsideRing } from "./river.ts";
import { waterfrontGeometry, type WaterfrontStyle } from "./waterfrontGeometry.ts";

const LAND = 2;
const heightAt = (x: number) => (x < 0 || x > 40 ? LAND : 0);

function bankOf({
  half = 20,
  roads = [],
  style = "full",
}: { half?: number; roads?: Road[]; style?: WaterfrontStyle } = {}) {
  const bounds = { minX: -60, minY: -half, maxX: 100, maxY: half };
  const river: Area = {
    kind: "water",
    polygon: [
      [0, -half],
      [40, -half],
      [40, half],
      [0, half],
    ],
  };
  const waterfront = new Waterfront(river, bounds, roads, heightAt);
  const spans = bridgeSpans(
    roads.filter((road) => road.bridge),
    heightAt,
  );
  const sample = { height: 0, gx: 0, gy: 0 };
  const top = (y: number) => (waterfront.sample(0, y, sample) ? sample.height : LAND) + 0.045;
  const built = waterfrontGeometry(waterfront, 0, heightAt, { spans, style });
  const shore = openShore(waterfront.edges, spans, (x, y) =>
    waterfront.sample(x, y, sample) ? sample.height : heightAt(x),
  );
  return { ...built, waterfront, shore, top };
}

const bridge = (): Road => ({
  kind: "major",
  bridge: true,
  width: 8,
  points: [
    [-8, 0],
    [48, 0],
  ],
});

function verticesOf(geometry: BufferGeometry | undefined): Vector3[] {
  const position = geometry!.getAttribute("position");
  return Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i),
  );
}

const westBank = (vertices: Vector3[]) => vertices.filter(({ x }) => x < 20);
const triangles = (geometry: BufferGeometry | undefined) => geometry!.index!.count / 3;

function capFaces(geometry: BufferGeometry | undefined, y: number): number[] {
  const position = geometry!.getAttribute("position");
  const index = geometry!.index!;
  const facing: number[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    if ([a, b, c].some((p) => Math.abs(-p.z - y) > 1e-3 || p.x > 20)) continue;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    facing.push(Math.sign(-normal.z));
  }
  return facing;
}

function faceAt(geometry: BufferGeometry | undefined, fromX: number, height: number) {
  const wall = new Mesh(geometry, new MeshBasicMaterial());
  return new Raycaster(
    new Vector3(fromX, height, 0),
    new Vector3(Math.sign(-fromX), 0, 0),
  ).intersectObject(wall)[0]?.point.x;
}

describe("waterfrontGeometry", () => {
  describe("with a straight bank", () => {
    const { banks, top } = bankOf();
    const vertices = westBank(verticesOf(banks));

    it("tops the coping 1.1 m above the wall", () => {
      const highest = Math.max(...vertices.map(({ y }) => y));
      expect(highest).toBeCloseTo(top(0) + 1.1, 5);
    });

    it("keeps every vertex on the river side", () => {
      for (const { x } of vertices) expect(-x).toBeLessThanOrEqual(1e-6);
    });

    it("overhangs the coping on the river side", () => {
      expect(faceAt(banks, 10, top(0) + 1.05)).toBeCloseTo(0.48, 5);
      expect(faceAt(banks, 10, top(0) + 0.5)).toBeCloseTo(0.4, 5);
      expect(faceAt(banks, -10, top(0) + 1.05)).toBeCloseTo(0, 5);
      expect(faceAt(banks, -10, top(0) + 0.5)).toBeCloseTo(0, 5);
    });

    it("draws a face band below the top", () => {
      const band = vertices.filter(({ x }) => Math.abs(x - 0.46) < 1e-5).map(({ y }) => y - top(0));
      expect(Math.max(...band)).toBeCloseTo(-0.3, 5);
      expect(Math.min(...band)).toBeCloseTo(-0.55, 5);
    });

    it("exports runs at the coping top", () => {
      const { parapetRuns } = bankOf();
      const west = parapetRuns.find(({ a }) => a[0] === 0)!;
      expect(west.nx).toBe(-1);
      expect(west.topA).toBeCloseTo(top(west.a[1]) + 1.1, 5);
    });
  });

  describe("with a bridge road crossing the edge", () => {
    const { banks, shore, top } = bankOf({ roads: [bridge()] });
    const gap = shore.filter(({ open, a }) => open && a[0] === 0);
    const from = Math.min(...gap.flatMap(({ a, b }) => [a[1], b[1]]));
    const to = Math.max(...gap.flatMap(({ a, b }) => [a[1], b[1]]));

    it("leaves the bridge mouth open", () => {
      expect(from).toBeLessThan(-4.5);
      expect(to).toBeGreaterThan(4.5);
      const inside = westBank(verticesOf(banks)).filter(
        ({ y, z }) => -z > from + 1e-6 && -z < to - 1e-6 && y > top(-z) + 1e-3,
      );
      expect(inside).toEqual([]);
    });

    it("caps both ends of the gap", () => {
      expect(capFaces(banks, from).filter((sign) => sign > 0).length).toBeGreaterThanOrEqual(6);
      expect(capFaces(banks, to).filter((sign) => sign < 0).length).toBeGreaterThanOrEqual(6);
    });
  });

  describe("with a bend in the bank", () => {
    const polygon: Vec2[] = [
      [0, -20],
      [40, -20],
      [40, 20],
      [-8, 20],
      [0, 0],
    ];
    const bounds = { minX: -60, minY: -20, maxX: 100, maxY: 20 };
    const ground = (x: number, y: number) => (pointInsideRing(polygon, x, y) ? 0 : LAND);
    const waterfront = new Waterfront({ kind: "water", polygon }, bounds, [], ground);
    const { banks } = waterfrontGeometry(waterfront, 0, ground);
    const near = (p: Vector3) => Math.hypot(p.x, p.z) < 2;

    it("keeps the corner on the river side", () => {
      const corner = verticesOf(banks).filter(near);
      expect(corner.length).toBeGreaterThan(0);
      for (const { x, z } of corner) {
        expect(
          pointInsideRing(polygon, x, -z) || Math.abs(x) < 1e-6 || Math.abs(2.5 * x - z) < 1e-5,
        ).toBe(true);
      }
    });

    it("closes the corner", () => {
      const wall = new Mesh(banks, new MeshBasicMaterial({ side: DoubleSide }));
      for (const angle of [-0.3, 0, 0.1, 0.2, 0.3, 0.6]) {
        const direction = new Vector3(-Math.cos(angle), 0, Math.sin(angle));
        const origin = new Vector3(0, LAND + 1.05, 0).addScaledVector(direction, -5);
        expect(new Raycaster(origin, direction, 0, 4.8).intersectObject(wall)).not.toHaveLength(0);
      }
    });
  });

  describe("with the plain style", () => {
    const full = bankOf();
    const plain = bankOf({ style: "plain" });
    const heights = (geometry: BufferGeometry | undefined) =>
      verticesOf(geometry).map(({ y }) => y);

    it("uses fewer triangles than full", () => {
      expect(triangles(plain.banks)).toBeLessThan(triangles(full.banks));
    });

    it("keeps the top height", () => {
      expect(Math.max(...heights(plain.banks))).toBeCloseTo(Math.max(...heights(full.banks)), 5);
    });

    it("drops the overhang and band", () => {
      expect(faceAt(plain.banks, 10, plain.top(0) + 1.05)).toBeCloseTo(0.4, 5);
      expect(faceAt(plain.banks, 10, plain.top(0) - 0.4)).toBeCloseTo(0.4, 5);
    });

    it("stays above the full wall foot", () => {
      expect(Math.min(...heights(plain.banks))).toBeGreaterThanOrEqual(
        Math.min(...heights(full.banks)),
      );
    });
  });

  describe("with collinear edges", () => {
    it("merges a long run into one", () => {
      const long = triangles(bankOf({ half: 20 }).banks);
      const short = triangles(bankOf({ half: 2 }).banks);
      expect(Math.abs(long - short)).toBeLessThanOrEqual(28);
    });
  });

  describe("without a through-river", () => {
    it("draws no banks", () => {
      const surface: CitySurface = {
        surfaceHeight: () => 0,
        terrainHeight: () => 0,
        deckHeight: () => 0,
        waterLevel: () => 0,
      };
      const lake: Vec2[] = [
        [10, 10],
        [30, 10],
        [30, 30],
        [10, 30],
      ];
      const areas: Area[] = [{ kind: "water", polygon: lake }];
      const bounds = { minX: 0, minY: 0, maxX: 40, maxY: 40 };
      expect(throughRiver(areas, bounds)).toBeUndefined();
      const geometry = buildCityGeometry({ buildings: [], roads: [], areas, bounds }, surface);
      expect(geometry.banks).toBeUndefined();
      expect(geometry.parapetRuns).toEqual([]);
    });
  });
});
