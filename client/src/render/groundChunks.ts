import { BatchedMesh, BufferAttribute, BufferGeometry, type Material } from "three";
import { CHUNK_SIZE } from "./cityGeometry.ts";

export interface GroundChunk {
  tier: number;
  key: string;
  geometry: BufferGeometry;
}

export function batchByChunk(
  source: BufferGeometry,
  material: Material,
  size = CHUNK_SIZE,
): BatchedMesh {
  const chunks = partitionByChunk(source, size);
  const vertices = chunks.reduce(
    (sum, { geometry }) => sum + geometry.getAttribute("position").count,
    0,
  );
  const indices = chunks.reduce((sum, { geometry }) => sum + (geometry.getIndex()?.count ?? 0), 0);
  const batch = new BatchedMesh(
    Math.max(1, chunks.length),
    Math.max(3, vertices),
    indices,
    material,
  );
  batch.sortObjects = false;
  for (const { geometry } of chunks) {
    batch.addInstance(batch.addGeometry(geometry));
    geometry.dispose();
  }
  return batch;
}

export function partitionByChunk(source: BufferGeometry, size = CHUNK_SIZE): GroundChunk[] {
  const position = source.getAttribute("position");
  const index = source.getIndex();
  const triangles = (index ? index.count : position.count) / 3;
  const vertexAt = (corner: number): number => (index ? index.getX(corner) : corner);
  const tierOf = (corner: number): number =>
    Math.max(
      0,
      source.groups.findIndex(({ start, count }) => corner >= start && corner < start + count),
    );
  const buckets = new Map<string, { tier: number; cx: number; cy: number; corners: number[] }>();
  for (let t = 0; t < triangles; t++) {
    let x = 0;
    let y = 0;
    for (let c = 0; c < 3; c++) {
      const vertex = vertexAt(t * 3 + c);
      x += position.getX(vertex);
      y -= position.getZ(vertex);
    }
    const cx = Math.floor(x / 3 / size);
    const cy = Math.floor(y / 3 / size);
    const tier = tierOf(t * 3);
    const key = `${tier}|${cx},${cy}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { tier, cx, cy, corners: [] };
      buckets.set(key, bucket);
    }
    bucket.corners.push(vertexAt(t * 3), vertexAt(t * 3 + 1), vertexAt(t * 3 + 2));
  }
  return [...buckets.entries()]
    .sort(([, a], [, b]) => a.tier - b.tier || a.cx - b.cx || a.cy - b.cy)
    .map(([, { tier, cx, cy, corners }]) => ({
      tier,
      key: `${cx},${cy}`,
      geometry: extract(source, corners, index !== null),
    }));
}

function extract(
  source: BufferGeometry,
  corners: readonly number[],
  indexed: boolean,
): BufferGeometry {
  const remap = new Map<number, number>();
  const order: number[] = [];
  const indices = corners.map((vertex) => {
    let slot = remap.get(vertex);
    if (slot === undefined) {
      slot = order.length;
      remap.set(vertex, slot);
      order.push(vertex);
    }
    return slot;
  });
  const chunk = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const { itemSize, normalized, array } = attribute as BufferAttribute;
    const TypedArray = array.constructor as new (length: number) => typeof array;
    const copy = new TypedArray(order.length * itemSize);
    order.forEach((vertex, slot) => {
      for (let k = 0; k < itemSize; k++) copy[slot * itemSize + k] = array[vertex * itemSize + k]!;
    });
    chunk.setAttribute(name, new BufferAttribute(copy, itemSize, normalized));
  }
  if (indexed) chunk.setIndex(indices);
  chunk.computeBoundingSphere();
  return chunk;
}
