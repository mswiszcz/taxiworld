import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from "three";
import type { BankTile, Vec2, Waterfront } from "@taxiworld/shared";
import { signedArea, SpatialGrid } from "./cityMath.ts";
import { surfaceWeights } from "./groundDetail.ts";

export function waterfrontGeometry(
  waterfront: Waterfront,
  waterHeight: number,
  ground: (x: number, y: number) => number,
  roads?: BufferGeometry,
) {
  const vertices = new Map<string, number>();
  const pavement: number[] = [];
  const faces: number[] = [];
  const height = { height: 0, gx: 0, gy: 0 };
  const vertex = ([x, y]: Vec2): number => {
    const key = `${Math.fround(x)},${Math.fround(y)}`;
    const existing = vertices.get(key);
    if (existing !== undefined) return existing;
    const index = pavement.length / 3;
    vertices.set(key, index);
    const grade = waterfront.sample(x, y, height) ? height.height : ground(x, y);
    pavement.push(x, grade + 0.045, -y);
    return index;
  };
  const addTriangle = (a: Vec2, b: Vec2, c: Vec2): void => {
    if (signedArea([a, b, c]) <= 1e-6) return;
    const i = vertex(a);
    const j = vertex(b);
    const k = vertex(c);
    if (i !== j && j !== k && k !== i) faces.push(i, j, k);
  };
  const tiles = new Map<string, BankTile[]>();
  const blockSize = 24;
  for (const tile of waterfront.tiles) {
    const col = Math.floor(tile[0] / blockSize);
    const row = Math.floor(tile[1] / blockSize);
    const key = `${col},${row}`;
    const block = tiles.get(key);
    if (block) block.push(tile);
    else tiles.set(key, [tile]);
  }

  const roadIndex = roadFootprints(roads, blockSize);
  for (const block of tiles.values()) {
    const [x0, y0, size] = block[0]!;
    const left = Math.min(...block.map(([x]) => x));
    const bottom = Math.min(...block.map(([, y]) => y));
    const right = Math.min(waterfront.bounds.maxX, Math.max(...block.map(([x]) => x + size)));
    const top = Math.min(waterfront.bounds.maxY, Math.max(...block.map(([, y]) => y + size)));
    const boundary: Polygon = [
      [
        [left, bottom],
        [right, bottom],
        [right, top],
        [left, top],
      ],
    ];
    const covered = [...roadIndex.near(x0, y0, blockSize + size)]
      .filter(({ box }) => box[0] < right && box[1] < top && box[2] > left && box[3] > bottom)
      .map(({ ring }) => [ring]);
    const dry = polygonClipping.difference(boundary, [waterfront.river.polygon], ...covered);
    if (dry.length === 0) continue;
    const triangles = new SpatialGrid<[Vec2, Vec2, Vec2]>(4);
    forEachTriangle(dry, (a, b, c) => {
      triangles.insertBox(
        Math.min(a[0], b[0], c[0]),
        Math.min(a[1], b[1], c[1]),
        Math.max(a[0], b[0], c[0]),
        Math.max(a[1], b[1], c[1]),
        signedArea([a, b, c]) < 0 ? [a, c, b] : [a, b, c],
      );
    });
    for (const [x, y, size] of block) {
      const a: Vec2 = [x, y];
      const b: Vec2 = [x + size, y];
      const c: Vec2 = [x, y + size];
      const d: Vec2 = [x + size, y + size];
      for (const clip of triangles.near(x + size / 2, y + size / 2, size / 2)) {
        for (const triangle of [
          [a, b, d],
          [a, d, c],
        ]) {
          const piece = clipTriangle(triangle, clip);
          for (let i = 2; i < piece.length; i++) {
            addTriangle(piece[0]!, piece[i - 1]!, piece[i]!);
          }
        }
      }
    }
  }

  const wall: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const limestone = [0x62584a, 0x9e8e78, 0xc0ad90].map((c) => new Color(c));
  const sample = { height: 0, gx: 0, gy: 0 };
  for (const { a, b, nx, ny } of waterfront.edges) {
    const base = wall.length / 3;
    for (const [x, y] of [a, b]) {
      const grade = waterfront.sample(x, y, sample) ? sample.height : ground(x, y);
      const top = Math.max(waterHeight + 0.2, grade + 0.045);
      wall.push(x, waterHeight - 0.5, -y, x, top, -y, x, top + 0.18, -y);
      for (const color of limestone) colors.push(color.r, color.g, color.b);
    }
    const faces = [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5];
    const facesRiver = (b[1] - a[1]) * nx - (b[0] - a[0]) * ny > 0;
    for (let i = 0; i < faces.length; i += 3) {
      const [u, v, w] = faces.slice(i, i + 3);
      indices.push(base + u!, base + (facesRiver ? w! : v!), base + (facesRiver ? v! : w!));
    }
  }

  const pavingColor = new Color(0xb9ab93);
  return {
    banks: geometry(wall, indices, colors, "slab"),
    bankPaving: geometry(
      pavement,
      faces,
      Array.from({ length: pavement.length / 3 }, () => pavingColor.toArray()).flat(),
      "plaza",
    ),
  };
}

function forEachTriangle(
  pieces: MultiPolygon,
  addTriangle: (a: Vec2, b: Vec2, c: Vec2) => void,
): void {
  for (const [outline, ...holes] of pieces) {
    const rings = [outline!, ...holes].map((ring) => ring.slice(0, -1));
    const points = rings.flat();
    const [outer, ...inner] = rings.map((ring) => ring.map(([x, y]) => new Vector2(x, y)));
    for (const [a, b, c] of ShapeUtils.triangulateShape(outer!, inner)) {
      addTriangle(points[a!]!, points[b!]!, points[c!]!);
    }
  }
}

function clipTriangle(subject: Vec2[], clip: [Vec2, Vec2, Vec2]): Vec2[] {
  let polygon = subject;
  for (let i = 0; i < 3 && polygon.length > 0; i++) {
    const [ax, ay] = clip[i]!;
    const [bx, by] = clip[(i + 1) % 3]!;
    const inward = ([x, y]: Vec2) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const next: Vec2[] = [];
    let a = polygon[polygon.length - 1]!;
    let da = inward(a);
    for (const b of polygon) {
      const db = inward(b);
      if (da < 0 !== db < 0) {
        const t = da / (da - db);
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (db >= 0) next.push(b);
      a = b;
      da = db;
    }
    polygon = next;
  }
  return polygon;
}

function roadFootprints(roads: BufferGeometry | undefined, cellSize: number) {
  const grid = new SpatialGrid<{ ring: Ring; box: [number, number, number, number] }>(cellSize);
  if (!roads) return grid;
  const positions = roads.getAttribute("position");
  const index = roads.index;
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    const ring: Ring = [i, i + 1, i + 2].map((j) => {
      const v = index?.getX(j) ?? j;
      return [positions.getX(v), -positions.getZ(v)];
    });
    if (signedArea(ring) < 1e-6) continue;
    const x = ring.map(([x]) => x);
    const y = ring.map(([, y]) => y);
    const box: [number, number, number, number] = [
      Math.min(...x),
      Math.min(...y),
      Math.max(...x),
      Math.max(...y),
    ];
    grid.insertBox(...box, { ring, box });
  }
  return grid;
}

function geometry(
  positions: number[],
  indices: number[],
  colors: number[],
  surface: "slab" | "plaza",
): BufferGeometry | undefined {
  if (indices.length === 0) return undefined;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  const weights = new Uint8Array((positions.length / 3) * 4);
  for (let i = 0; i < weights.length; i += 4) weights.set(surfaceWeights(surface), i);
  geometry.setAttribute("surface", new BufferAttribute(weights, 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
