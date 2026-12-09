import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from "three";
import {
  openShore,
  SHORE_PARAPET,
  shoreChains,
  type BankEdge,
  type BankTile,
  type BridgeSpan,
  type Vec2,
  type Waterfront,
} from "@taxiworld/shared";
import { signedArea, SpatialGrid } from "./cityMath.ts";
import { surfaceWeights } from "./groundDetail.ts";

export function waterfrontGeometry(
  waterfront: Waterfront,
  waterHeight: number,
  ground: (x: number, y: number) => number,
  {
    roads,
    kerbs,
    spans = [],
    style = "full",
  }: {
    roads?: BufferGeometry;
    kerbs?: BufferGeometry;
    spans?: readonly BridgeSpan[];
    style?: WaterfrontStyle;
  } = {},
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

  const roadIndex = roadFootprints([roads, kerbs], blockSize);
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

  const sample = { height: 0, gx: 0, gy: 0 };
  const gradeAt = (x: number, y: number): number =>
    waterfront.sample(x, y, sample) ? sample.height : ground(x, y);
  const topAt = ([x, y]: Vec2): number => Math.max(waterHeight + 0.2, gradeAt(x, y) + 0.045);
  const wall = new WallBuilder(waterHeight - 0.5);
  const shore = openShore(waterfront.edges, spans, gradeAt);
  for (const { a, b, nx, ny } of shore.filter((edge) => edge.open)) {
    wall.face([a, topAt(a)], [b, topAt(b)], nx, ny);
  }
  const runs = shoreChains(shore.filter((edge) => !edge.open)).flatMap((chain) =>
    mergeRuns(chain, topAt),
  );
  runs.forEach((run, i) => {
    const before = runs[i - 1];
    const after = runs[i + 1];
    wall.parapet(
      run,
      before && joins(before, run) ? miter(before, run) : undefined,
      after && joins(run, after) ? miter(run, after) : undefined,
      style,
    );
  });

  const pavingColor = new Color(0xb9ab93);
  return {
    banks: geometry(wall.positions, wall.indices, wall.colors, "slab"),
    bankPaving: geometry(
      pavement,
      faces,
      Array.from({ length: pavement.length / 3 }, () => pavingColor.toArray()).flat(),
      "plaza",
    ),
    parapetRuns: runs.map(({ a, b, nx, ny, topA, topB }): ParapetRun => ({
      a,
      b,
      nx,
      ny,
      topA: topA + SHORE_PARAPET,
      topB: topB + SHORE_PARAPET,
    })),
  };
}

const BODY = 0.4;
const COPING_OUT = 0.48;
const COPING_BASE = 0.95;
const BAND_OUT = 0.46;
const BAND_TOP = 0.3;
const BAND_HEIGHT = 0.25;
const LAND_TUCK = 0.05;
const TOP_TOLERANCE = 0.02;
const SHARP_JOIN = 0.5;
const DARK = new Color(0x62584a);
const MIDDLE = new Color(0x9e8e78);
const LIGHT = new Color(0xc0ad90);

export type WaterfrontStyle = "full" | "plain";

export interface ParapetRun {
  a: Vec2;
  b: Vec2;
  nx: number;
  ny: number;
  topA: number;
  topB: number;
}

type Miter = Vec2;
interface Section {
  out: number;
  from: number;
  to: number;
  facing: "river" | "land" | "up";
  shade: readonly [Color, Color];
}
interface Cap {
  inner: number;
  outer: number;
  from: number;
  to: number;
  color: Color;
}

const FOOT = -Infinity;
const BAND_FOOT = -(BAND_TOP + BAND_HEIGHT);
const FULL_SECTIONS: readonly Section[] = [
  { facing: "river", out: BODY, from: FOOT, to: BAND_FOOT, shade: [DARK, MIDDLE] },
  { facing: "river", out: BAND_OUT, from: BAND_FOOT, to: -BAND_TOP, shade: [LIGHT, LIGHT] },
  { facing: "up", out: -BAND_TOP, from: BAND_OUT, to: BODY, shade: [LIGHT, LIGHT] },
  { facing: "river", out: BODY, from: -BAND_TOP, to: COPING_BASE, shade: [MIDDLE, MIDDLE] },
  {
    facing: "river",
    out: COPING_OUT,
    from: COPING_BASE,
    to: SHORE_PARAPET,
    shade: [LIGHT, LIGHT],
  },
  { facing: "up", out: SHORE_PARAPET, from: COPING_OUT, to: 0, shade: [LIGHT, LIGHT] },
  { facing: "land", out: 0, from: COPING_BASE, to: SHORE_PARAPET, shade: [LIGHT, LIGHT] },
  { facing: "land", out: 0, from: -LAND_TUCK, to: COPING_BASE, shade: [MIDDLE, MIDDLE] },
];
const PLAIN_SECTIONS: readonly Section[] = [
  { facing: "river", out: BODY, from: FOOT, to: SHORE_PARAPET, shade: [DARK, MIDDLE] },
  { facing: "up", out: SHORE_PARAPET, from: BODY, to: 0, shade: [LIGHT, LIGHT] },
  { facing: "land", out: 0, from: -LAND_TUCK, to: SHORE_PARAPET, shade: [MIDDLE, MIDDLE] },
];
const FULL_CAPS: readonly Cap[] = [
  { inner: 0, outer: BODY, from: FOOT, to: COPING_BASE, color: MIDDLE },
  { inner: BODY, outer: BAND_OUT, from: BAND_FOOT, to: -BAND_TOP, color: LIGHT },
  { inner: 0, outer: COPING_OUT, from: COPING_BASE, to: SHORE_PARAPET, color: LIGHT },
];
const PLAIN_CAPS: readonly Cap[] = [
  { inner: 0, outer: BODY, from: FOOT, to: SHORE_PARAPET, color: MIDDLE },
];

function mergeRuns(chain: readonly BankEdge[], topAt: (p: Vec2) => number): ParapetRun[] {
  const runs: ParapetRun[] = [];
  let i = 0;
  while (i < chain.length) {
    const first = chain[i]!;
    const tops = [topAt(first.a), topAt(first.b)];
    let j = i;
    while (j + 1 < chain.length) {
      const next = chain[j + 1]!;
      if (next.nx !== first.nx || next.ny !== first.ny) break;
      const candidate = [...tops, topAt(next.b)];
      if (!linear(chain.slice(i, j + 2), candidate)) break;
      tops.push(candidate.at(-1)!);
      j++;
    }
    runs.push({
      a: first.a,
      b: chain[j]!.b,
      nx: first.nx,
      ny: first.ny,
      topA: tops[0]!,
      topB: tops.at(-1)!,
    });
    i = j + 1;
  }
  return runs;
}

function linear(edges: readonly BankEdge[], tops: readonly number[]): boolean {
  const lengths = edges.map(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let along = 0;
  return tops.every((top, k) => {
    if (k > 0) along += lengths[k - 1]!;
    const expected = tops[0]! + (tops.at(-1)! - tops[0]!) * (along / total);
    return Math.abs(top - expected) <= TOP_TOLERANCE;
  });
}

function joins(before: ParapetRun, after: ParapetRun): boolean {
  if (Math.abs(before.b[0] - after.a[0]) > 1e-6 || Math.abs(before.b[1] - after.a[1]) > 1e-6)
    return false;
  return 1 + before.nx * after.nx + before.ny * after.ny > SHARP_JOIN;
}

function miter(before: ParapetRun, after: ParapetRun): Miter {
  const scale = 1 + before.nx * after.nx + before.ny * after.ny;
  return [-(before.nx + after.nx) / scale, -(before.ny + after.ny) / scale];
}

class WallBuilder {
  readonly positions: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  constructor(private readonly foot: number) {}

  face(a: [Vec2, number], b: [Vec2, number], nx: number, ny: number): void {
    this.quad(
      [
        [a[0], this.foot],
        [b[0], this.foot],
        [b[0], b[1]],
        [a[0], a[1]],
      ],
      [-nx, 0, -ny],
      [DARK, DARK, MIDDLE, MIDDLE],
    );
  }

  parapet(
    run: ParapetRun,
    start: Miter | undefined,
    end: Miter | undefined,
    style: WaterfrontStyle,
  ): void {
    const { a, b, nx, ny, topA, topB } = run;
    const square: Miter = [-nx, -ny];
    const ends = [
      { at: a, top: topA, miter: start ?? square },
      { at: b, top: topB, miter: end ?? square },
    ] as const;
    const sections = style === "full" ? FULL_SECTIONS : PLAIN_SECTIONS;
    for (const section of sections) {
      const corners = ends.map(({ at, top, miter }) => {
        const height = (h: number) => (h === FOOT ? this.foot : top + h);
        const point = (out: number): Vec2 => [at[0] + miter[0] * out, at[1] + miter[1] * out];
        return section.facing === "up"
          ? ([
              [point(section.from), height(section.out)],
              [point(section.to), height(section.out)],
            ] as const)
          : ([
              [point(section.out), height(section.from)],
              [point(section.out), height(section.to)],
            ] as const);
      });
      const outward: [number, number, number] =
        section.facing === "up"
          ? [0, 1, 0]
          : section.facing === "river"
            ? [-nx, 0, -ny]
            : [nx, 0, ny];
      this.quad([corners[0]![0], corners[1]![0], corners[1]![1], corners[0]![1]], outward, [
        section.shade[0],
        section.shade[0],
        section.shade[1],
        section.shade[1],
      ]);
    }
    const caps = style === "full" ? FULL_CAPS : PLAIN_CAPS;
    const along = [b[0] - a[0], b[1] - a[1]];
    ends.forEach(({ at, top, miter }, side) => {
      if (miter !== square) return;
      const sign = side === 0 ? -1 : 1;
      for (const { inner, outer, from, to, color } of caps) {
        const height = (h: number) => (h === FOOT ? this.foot : top + h);
        const point = (out: number): Vec2 => [at[0] - nx * out, at[1] - ny * out];
        this.quad(
          [
            [point(inner), height(from)],
            [point(outer), height(from)],
            [point(outer), height(to)],
            [point(inner), height(to)],
          ],
          [sign * along[0]!, 0, sign * along[1]!],
          [color, color, color, color],
        );
      }
    });
  }

  private quad(
    corners: readonly (readonly [Vec2, number])[],
    outward: readonly [number, number, number],
    shades: readonly Color[],
  ): void {
    const base = this.positions.length / 3;
    corners.forEach(([[x, y], h], k) => {
      this.positions.push(x, h, -y);
      this.colors.push(shades[k]!.r, shades[k]!.g, shades[k]!.b);
    });
    const p = this.positions;
    const v = (k: number, axis: number) => p[(base + k) * 3 + axis]!;
    const ux = v(1, 0) - v(0, 0);
    const uy = v(1, 1) - v(0, 1);
    const uz = v(1, 2) - v(0, 2);
    const wx = v(2, 0) - v(0, 0);
    const wy = v(2, 1) - v(0, 1);
    const wz = v(2, 2) - v(0, 2);
    const facing =
      (uy * wz - uz * wy) * outward[0] +
      (uz * wx - ux * wz) * outward[1] +
      (ux * wy - uy * wx) * -outward[2];
    if (facing >= 0) this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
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

function roadFootprints(
  layers: readonly (BufferGeometry | undefined)[],
  cellSize: number,
) {
  const grid = new SpatialGrid<{ ring: Ring; box: [number, number, number, number] }>(cellSize);
  for (const layer of layers) {
    if (!layer) continue;
    const positions = layer.getAttribute("position");
    const index = layer.index;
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
