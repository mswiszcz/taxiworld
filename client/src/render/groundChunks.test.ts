import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry, MeshBasicMaterial, Sphere, Vector3 } from "three";
import { CHUNK_SIZE } from "./cityGeometry.ts";
import { batchByChunk, partitionByChunk, type GroundChunk } from "./groundChunks.ts";
import { buildTerrainGeometry } from "./terrainGeometry.ts";

type Triangle = [Vector3, Vector3, Vector3];

function soup(triangles: readonly (readonly [number, number][])[]): BufferGeometry {
  const positions = triangles.flatMap((corners, t) =>
    corners.flatMap(([x, y]) => [x, t * 0.01, -y]),
  );
  const colors = triangles.flatMap((_, t) => Array<number>(9).fill(t / 10));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

function trianglesOf(geometry: BufferGeometry): Triangle[] {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = (index ? index.count : position.count) / 3;
  const at = (corner: number) =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(corner) : corner);
  return Array.from({ length: count }, (_, t) => [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)]);
}

function label([a, b, c]: Triangle): string {
  return [a, b, c].map((v) => v.toArray().join(",")).join("|");
}

function chunksOf(source: BufferGeometry): GroundChunk[] {
  return [...partitionByChunk(source).chunks()];
}

function cellOf({ geometry }: GroundChunk): string {
  return centroidKey(trianglesOf(geometry)[0]!);
}

function centroidKey(triangle: Triangle): string {
  const x = (triangle[0].x + triangle[1].x + triangle[2].x) / 3;
  const y = -(triangle[0].z + triangle[1].z + triangle[2].z) / 3;
  return `${Math.floor(x / CHUNK_SIZE)},${Math.floor(y / CHUNK_SIZE)}`;
}

describe("partitionByChunk", () => {
  const near = (x: number, y: number): [number, number][] => [
    [x, y],
    [x + 4, y],
    [x, y + 4],
  ];

  describe("with a triangle soup", () => {
    const source = soup([
      near(10, 10),
      near(CHUNK_SIZE + 10, 10),
      near(14, 18),
      near(-20, -20),
      near(10, CHUNK_SIZE + 10),
    ]);
    const chunks = chunksOf(source);

    it("puts every triangle in exactly one chunk", () => {
      const seen = chunks.flatMap(({ geometry }) => trianglesOf(geometry).map(label));
      expect(seen.toSorted()).toEqual(trianglesOf(source).map(label).toSorted());
    });

    it("groups triangles by their centroid cell", () => {
      for (const chunk of chunks) {
        for (const triangle of trianglesOf(chunk.geometry)) {
          expect(centroidKey(triangle)).toBe(cellOf(chunk));
        }
      }
    });

    it("uses floor for negative coordinates", () => {
      expect(chunks.map(cellOf)).toEqual(["-1,-1", "0,0", "0,1", "1,0"]);
    });

    it("keeps source order inside a chunk", () => {
      const origin = chunks.find((chunk) => cellOf(chunk) === "0,0")!;
      const colour = origin.geometry.getAttribute("color");
      expect([colour.getX(0), colour.getX(3)]).toEqual([0, 0.2].map(Math.fround));
    });

    it("carries every attribute along", () => {
      for (const { geometry } of chunks) {
        expect(geometry.getAttribute("color").count).toBe(geometry.getAttribute("position").count);
      }
    });

    it("leaves the source untouched", () => {
      expect(source.getAttribute("position").count).toBe(15);
    });
  });

  describe("with a triangle across a chunk border", () => {
    const border = CHUNK_SIZE;
    const [chunk] = chunksOf(
      soup([
        [
          [border - 30, 10],
          [border + 10, 10],
          [border - 30, 20],
        ],
      ]),
    );

    it("bounds the whole triangle", () => {
      const sphere = chunk!.geometry.boundingSphere!;
      for (const corner of trianglesOf(chunk!.geometry)[0]!) {
        expect(sphere.distanceToPoint(corner)).toBeLessThanOrEqual(1e-4);
      }
    });
  });

  describe("with an indexed terrain grid", () => {
    const grid = { cellSize: 64, cols: 12, rows: 12, minX: -300, minY: -300 };
    const heights = Float32Array.from({ length: 144 }, (_, i) => (i % 7) * 0.5);
    const source = buildTerrainGeometry(grid, heights, []);
    const chunks = chunksOf(source);

    it("splits it into several chunks", () => {
      expect(chunks.length).toBeGreaterThan(1);
    });

    it("puts every triangle in exactly one chunk", () => {
      const seen = chunks.flatMap(({ geometry }) => trianglesOf(geometry).map(label));
      expect(seen.toSorted()).toEqual(trianglesOf(source).map(label).toSorted());
    });

    it("sizes the batch for exactly its chunks", () => {
      const partition = partitionByChunk(source);
      const sum = (read: (chunk: GroundChunk) => number) =>
        chunks.reduce((total, chunk) => total + read(chunk), 0);
      expect(partition.count).toBe(chunks.length);
      expect(partition.vertices).toBe(
        sum(({ geometry }) => geometry.getAttribute("position").count),
      );
      expect(partition.indices).toBe(sum(({ geometry }) => geometry.getIndex()!.count));
    });

    it("keeps vertex data matching its position", () => {
      for (const { geometry } of chunks) {
        const normal = geometry.getAttribute("normal");
        const surface = geometry.getAttribute("surface");
        expect(normal.count).toBe(geometry.getAttribute("position").count);
        expect(surface.normalized).toBe(true);
        expect(surface.array).toBeInstanceOf(Uint8Array);
        for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.9);
      }
    });

    it("bounds every vertex of every chunk", () => {
      for (const { geometry } of chunks) {
        const sphere = geometry.boundingSphere!;
        for (const [a, b, c] of trianglesOf(geometry)) {
          for (const corner of [a!, b!, c!]) {
            expect(sphere.distanceToPoint(corner)).toBeLessThanOrEqual(1e-3);
          }
        }
      }
    });
  });

  describe("without triangles", () => {
    it("returns no chunks", () => {
      expect(chunksOf(soup([]))).toEqual([]);
    });

    it("still batches into an empty mesh", () => {
      const batch = batchByChunk(soup([]), new MeshBasicMaterial());
      expect(batch.instanceCount).toBe(0);
    });
  });

  describe("with draw tiers", () => {
    const source = soup([near(CHUNK_SIZE + 10, 10), near(10, 10), near(CHUNK_SIZE + 14, 14)]);
    source.addGroup(0, 3, 0);
    source.addGroup(3, 6, 0);
    const chunks = chunksOf(source);

    it("orders chunks by tier before position", () => {
      expect(chunks.map((chunk) => `${chunk.tier}:${cellOf(chunk)}`)).toEqual([
        "0:1,0",
        "1:0,0",
        "1:1,0",
      ]);
    });

    it("keeps each triangle in its own tier", () => {
      expect(chunks.map(({ geometry }) => trianglesOf(geometry).length)).toEqual([1, 1, 1]);
    });
  });

  describe("when batched", () => {
    const border = CHUNK_SIZE;
    const source = soup([
      near(10, 10),
      near(border + 10, 10),
      [
        [border - 30, 10],
        [border + 10, 10],
        [border - 30, 20],
      ],
      near(10, border + 10),
    ]);
    const batch = batchByChunk(source, new MeshBasicMaterial());
    const chunks = chunksOf(source);

    it("adds one instance per chunk", () => {
      expect(batch.instanceCount).toBe(chunks.length);
    });

    it("keeps tiers in painter order, not depth order", () => {
      expect(batch.sortObjects).toBe(false);
    });

    it("culls each chunk by its own bounds", () => {
      chunks.forEach(({ geometry }, id) => {
        const sphere = batch.getBoundingSphereAt(id, new Sphere())!;
        expect(sphere.center.distanceTo(geometry.boundingSphere!.center)).toBeLessThan(1e-3);
        expect(sphere.radius).toBeCloseTo(geometry.boundingSphere!.radius, 3);
      });
    });
  });
});
