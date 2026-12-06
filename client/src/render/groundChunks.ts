import { BatchedMesh, BufferAttribute, BufferGeometry, type Material } from "three";
import { CHUNK_SIZE } from "./cityGeometry.ts";

export interface GroundChunk {
  tier: number;
  geometry: BufferGeometry;
}

export interface GroundPartition {
  count: number;
  vertices: number;
  indices: number;
  chunks(): Generator<GroundChunk>;
}

interface Scratch {
  owner: Int32Array;
  slots: Int32Array;
  order: Uint32Array;
}

interface Bucket {
  tier: number;
  start: number;
  end: number;
  vertices: number;
}

export function batchByChunk(source: BufferGeometry, material: Material): BatchedMesh {
  const partition = partitionByChunk(source);
  const batch = new BatchedMesh(
    Math.max(1, partition.count),
    Math.max(3, partition.vertices),
    partition.indices,
    material,
  );
  batch.sortObjects = false;
  for (const { geometry } of partition.chunks()) {
    batch.addInstance(batch.addGeometry(geometry));
    geometry.dispose();
  }
  return batch;
}

export function partitionByChunk(source: BufferGeometry): GroundPartition {
  const position = source.getAttribute("position");
  const index = source.getIndex();
  const vertexArray = position.array;
  const cornerArray = index?.array;
  const triangles = (index ? index.count : position.count) / 3;
  if (triangles === 0) return { count: 0, vertices: 0, indices: 0, chunks: function* () {} };
  const tiers = tiersOf(source, triangles);
  const cellsX = new Int32Array(triangles);
  const cellsY = new Int32Array(triangles);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let t = 0; t < triangles; t++) {
    let x = 0;
    let y = 0;
    for (let c = 0; c < 3; c++) {
      const vertex = cornerArray ? cornerArray[t * 3 + c]! : t * 3 + c;
      x += vertexArray[vertex * 3]!;
      y -= vertexArray[vertex * 3 + 2]!;
    }
    const cx = Math.floor(x / 3 / CHUNK_SIZE);
    const cy = Math.floor(y / 3 / CHUNK_SIZE);
    cellsX[t] = cx;
    cellsY[t] = cy;
    minX = Math.min(minX, cx);
    maxX = Math.max(maxX, cx);
    minY = Math.min(minY, cy);
    maxY = Math.max(maxY, cy);
  }

  const height = maxY - minY + 1;
  const slots = new Uint32Array(Math.max(1, source.groups.length) * (maxX - minX + 1) * height + 1);
  const slotOf = (t: number): number =>
    (tiers[t]! * (maxX - minX + 1) + cellsX[t]! - minX) * height + cellsY[t]! - minY;
  for (let t = 0; t < triangles; t++) slots[slotOf(t) + 1]!++;
  for (let slot = 1; slot < slots.length; slot++) slots[slot]! += slots[slot - 1]!;
  const corners = new Uint32Array(triangles * 3);
  const fill = slots.slice();
  for (let t = 0; t < triangles; t++) {
    const at = fill[slotOf(t)]!++ * 3;
    for (let c = 0; c < 3; c++) corners[at + c] = cornerArray ? cornerArray[t * 3 + c]! : t * 3 + c;
  }

  const owner = new Int32Array(position.count).fill(-1);
  const buckets: Bucket[] = [];
  const perTier = (maxX - minX + 1) * height;
  for (let slot = 0; slot < slots.length - 1; slot++) {
    const start = slots[slot]! * 3;
    const end = slots[slot + 1]! * 3;
    if (end === start) continue;
    let vertices = 0;
    for (let i = start; i < end; i++) {
      const vertex = corners[i]!;
      if (owner[vertex] !== buckets.length) {
        owner[vertex] = buckets.length;
        vertices++;
      }
    }
    buckets.push({ tier: Math.floor(slot / perTier), start, end, vertices });
  }

  return {
    count: buckets.length,
    vertices: buckets.reduce((sum, bucket) => sum + bucket.vertices, 0),
    indices: index ? corners.length : 0,
    *chunks() {
      const scratch: Scratch = {
        owner: owner.fill(-1),
        slots: new Int32Array(position.count),
        order: new Uint32Array(Math.max(0, ...buckets.map(({ vertices }) => vertices))),
      };
      for (const [id, { tier, start, end, vertices }] of buckets.entries()) {
        const geometry = extract(source, corners.subarray(start, end), vertices, id, scratch);
        yield { tier, geometry };
      }
    },
  };
}

function tiersOf(source: BufferGeometry, triangles: number): Uint8Array {
  const tiers = new Uint8Array(triangles);
  for (let g = source.groups.length - 1; g >= 0; g--) {
    const { start, count } = source.groups[g]!;
    tiers.fill(g, Math.ceil(start / 3), Math.min(triangles, Math.ceil((start + count) / 3)));
  }
  return tiers;
}

function extract(
  source: BufferGeometry,
  corners: Uint32Array,
  vertices: number,
  id: number,
  { owner, slots, order }: Scratch,
): BufferGeometry {
  let used = 0;
  const indices = new Uint32Array(corners.length);
  for (let i = 0; i < corners.length; i++) {
    const vertex = corners[i]!;
    if (owner[vertex] !== id) {
      owner[vertex] = id;
      slots[vertex] = used;
      order[used++] = vertex;
    }
    indices[i] = slots[vertex]!;
  }
  const chunk = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const { itemSize, normalized, array } = attribute as BufferAttribute;
    const TypedArray = array.constructor as new (length: number) => typeof array;
    const copy = new TypedArray(vertices * itemSize);
    for (let slot = 0; slot < vertices; slot++) {
      for (let k = 0; k < itemSize; k++) {
        copy[slot * itemSize + k] = array[order[slot]! * itemSize + k]!;
      }
    }
    chunk.setAttribute(name, new BufferAttribute(copy, itemSize, normalized));
  }
  if (source.index) chunk.setIndex(new BufferAttribute(indices, 1));
  chunk.computeBoundingSphere();
  return chunk;
}
