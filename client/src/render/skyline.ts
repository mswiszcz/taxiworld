import { BufferAttribute, BufferGeometry, Color, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CityData, Vec2 } from "@taxiworld/shared";
import {
  roofline,
  type GeometryRecorder,
  type PieceKind,
  type RecordedPiece,
} from "./cityGeometry.ts";
import { PARAPET_DROP, PARAPET_RISE, roofEnvelope } from "./buildings/envelope.ts";
import { bodyHeight } from "./buildings/storeys.ts";
import { planUv, quadGeometry, type Quad, type Span } from "./buildings/quads.ts";
import { hash2 } from "./cityMath.ts";
import {
  KIND_SURFACE,
  NO_ATLAS,
  WALL_SURFACE,
  facadeStyle,
  feltColor,
  groundRow,
} from "./facades.ts";
import type { EdgeInterval } from "./river.ts";

type Bounds = CityData["bounds"];

export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Block {
  rect: Rect;
  height: number;
  park: boolean;
  outside: number;
  party: number[];
}

export const BLOCK_PITCH = 38;
export const STREET_GAP = 11;
export const EDGE_MARGIN = 14;
const PARK_CHANCE = 0.13;
const TOWER_CHANCE = 0.035;
const [SOUTH, EAST, NORTH, WEST] = [0, 1, 2, 3];

export function exitRects(exits: readonly EdgeInterval[], bounds: Bounds, band: number): Rect[] {
  return exits.map(({ edge, from, to }) => {
    switch (edge) {
      case "west":
        return {
          minX: bounds.minX - band,
          maxX: bounds.minX + 1,
          minY: bounds.minY + from,
          maxY: bounds.minY + to,
        };
      case "east":
        return {
          minX: bounds.maxX - 1,
          maxX: bounds.maxX + band,
          minY: bounds.minY + from,
          maxY: bounds.minY + to,
        };
      case "south":
        return {
          minX: bounds.minX + from,
          maxX: bounds.minX + to,
          minY: bounds.minY - band,
          maxY: bounds.minY + 1,
        };
      case "north":
        return {
          minX: bounds.minX + from,
          maxX: bounds.minX + to,
          minY: bounds.maxY - 1,
          maxY: bounds.maxY + band,
        };
    }
  });
}

function overlaps(a: Rect, b: Rect, margin = 0): boolean {
  return (
    a.minX < b.maxX + margin &&
    a.maxX > b.minX - margin &&
    a.minY < b.maxY + margin &&
    a.maxY > b.minY - margin
  );
}

export function outskirtBlocks(bounds: Bounds, band: number, water: readonly Rect[]): Block[] {
  const blocks: Block[] = [];
  const inner: Rect = {
    minX: bounds.minX - EDGE_MARGIN,
    minY: bounds.minY - EDGE_MARGIN,
    maxX: bounds.maxX + EDGE_MARGIN,
    maxY: bounds.maxY + EDGE_MARGIN,
  };
  const size = BLOCK_PITCH - STREET_GAP;
  const c0 = Math.floor((bounds.minX - band) / BLOCK_PITCH);
  const c1 = Math.ceil((bounds.maxX + band) / BLOCK_PITCH);
  const r0 = Math.floor((bounds.minY - band) / BLOCK_PITCH);
  const r1 = Math.ceil((bounds.maxY + band) / BLOCK_PITCH);
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const x = col * BLOCK_PITCH;
      const y = row * BLOCK_PITCH;
      const block: Rect = { minX: x, minY: y, maxX: x + size, maxY: y + size };
      if (overlaps(block, inner)) continue;
      const outside = Math.max(
        bounds.minX - block.maxX,
        block.minX - bounds.maxX,
        bounds.minY - block.maxY,
        block.minY - bounds.maxY,
      );
      if (outside > band) continue;
      if (water.some((rect) => overlaps(block, rect, 6))) continue;
      const roll = hash2(x, y, 61);
      if (roll < PARK_CHANCE) {
        blocks.push({ rect: block, height: 0.3, park: true, outside, party: [] });
        continue;
      }
      const parts = 1 + Math.floor(hash2(x, y, 62) * 3);
      const along = hash2(x, y, 63) < 0.5;
      const step = size / parts;
      for (let k = 0; k < parts; k++) {
        const a = k * step + (k > 0 ? 0.6 : 0);
        const b = (k + 1) * step;
        const rect = along
          ? { minX: x + a, maxX: x + b, minY: y, maxY: y + size }
          : { minX: x, maxX: x + size, minY: y + a, maxY: y + b };
        const unit = hash2(rect.minX, rect.minY, 64);
        const tower = hash2(rect.minX, rect.minY, 65) < TOWER_CHANCE;
        const height = tower ? 45 + unit * 50 : 11 + unit * 15;
        const party = [
          ...(k > 0 ? [along ? WEST : SOUTH] : []),
          ...(k < parts - 1 ? [along ? EAST : NORTH] : []),
        ];
        blocks.push({ rect, height, park: false, outside, party });
      }
    }
  }
  return blocks;
}

const PARK_COLOR = new Color("#6CC24A");
const PLAIN: [number, number] = [NO_ATLAS, NO_ATLAS];

export interface RooflineDetail {
  cornices: boolean;
  roofShapes: boolean;
  roofDetail: boolean;
}

export interface OutskirtRoofs {
  detail: RooflineDetail;
  reach: number;
}

const BARE: RooflineDetail = { cornices: false, roofShapes: false, roofDetail: false };

export function blocksGeometry(
  blocks: readonly Block[],
  groundAt: (x: number, y: number) => number,
  roofs: OutskirtRoofs,
  record?: GeometryRecorder,
): BufferGeometry | undefined {
  const pieces = blocks.flatMap((block, index) =>
    blockPieces(block, groundAt, block.outside <= roofs.reach ? roofs.detail : BARE, (piece) =>
      record?.(index, piece),
    ),
  );
  if (pieces.length === 0) return undefined;
  const geometry = mergeGeometries(pieces);
  geometry.computeBoundingSphere();
  return geometry;
}

function blockPieces(
  block: Block,
  groundAt: (x: number, y: number) => number,
  detail: RooflineDetail,
  record: (piece: RecordedPiece) => void,
): BufferGeometry[] {
  const { minX, minY, maxX, maxY } = block.rect;
  const ground = Math.min(
    groundAt(minX, minY),
    groundAt(maxX, minY),
    groundAt(minX, maxY),
    groundAt(maxX, maxY),
  );
  const ring: Vec2[] = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const style = facadeStyle({ height: block.height, base: ground, footprint: ring });
  const attic = detail.cornices && style.cornice ? PARAPET_DROP : 0;
  const height = block.park ? block.height : bodyHeight(block.height, style, attic, Math.round);
  const bottom = ground - (block.park ? 0 : 3);
  const top = ground + height;
  const wall = block.park ? PARK_COLOR : new Color(style.wall);
  const facade: [number, number] = block.park ? PLAIN : [style.windows, groundRow(style)];
  const surface = block.park ? WALL_SURFACE.plain : KIND_SURFACE[style.kind];
  const walls = ring.map((a, i): Quad => {
    const b = ring[(i + 1) % 4]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return {
      corners: [at(a, bottom), at(b, bottom), at(b, top), at(a, top)],
      uv: [
        [0, bottom - ground],
        [length, bottom - ground],
        [length, top - ground],
        [0, top - ground],
      ],
      color: wall,
      facade,
      surface,
    };
  });
  const party = new Set(block.party);
  const spans = ring.map((_, i): Span[] => (party.has(i) ? [] : [[0, 1]]));
  const line = block.park
    ? undefined
    : roofline(
        {
          ring,
          party,
          spans,
          style,
          start: ground,
          top,
          attic,
          roof: roofEnvelope(
            ring,
            party,
            detail.roofShapes ? style.roofShape : "flat",
            top,
            top + (attic > 0 ? PARAPET_RISE : 0),
          ),
        },
        detail.roofDetail,
      );
  const deck: Quad = {
    corners: ring.map((p) => at(p, top)),
    uv: ring.map(planUv),
    facade: PLAIN,
    ...(block.park
      ? { color: PARK_COLOR }
      : { color: feltColor(style.roof), surface: WALL_SURFACE.felt }),
  };
  const body = quadGeometry(line?.roof ? walls : [...walls, deck])!;
  const drawn = (piece: PieceKind, geometries: readonly BufferGeometry[]) => {
    for (const geometry of geometries) record({ kind: "drawn", piece, geometry });
  };
  drawn("body", [body]);
  if (!line) return [body];
  drawn("parapet", line.parapets);
  drawn("roof", line.roof ? [line.roof.geometry] : []);
  drawn("edge", line.edges);
  drawn("chimney", line.chimneys);
  drawn("roofBox", line.boxes);
  const roof = line.roof?.geometry ?? body;
  record({ kind: "roof", geometry: roof });
  if (line.slab) record(line.slab);
  for (const geometry of line.chimneys) record({ kind: "chimney", geometry });
  for (const geometry of line.boxes) record({ kind: "roofBox", geometry });
  return [
    body,
    ...line.parapets,
    ...(line.roof ? [line.roof.geometry] : []),
    ...line.edges,
    ...line.chimneys,
    ...line.boxes,
  ];
}

const HAZE_START = 40;
const HAZE_MAX = 0.92;
const HAZE_RINGS = 6;

export function hazeRings(band: number): number[] {
  return Array.from(
    { length: HAZE_RINGS + 1 },
    (_, k) => HAZE_START + ((band - HAZE_START) * k) / HAZE_RINGS,
  );
}

export function setHaze(geometry: BufferGeometry, bounds: Bounds, band: number): void {
  const position = geometry.getAttribute("position");
  const haze = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = -position.getZ(i);
    const dx = Math.max(bounds.minX - x, 0, x - bounds.maxX);
    const dy = Math.max(bounds.minY - y, 0, y - bounds.maxY);
    const t = Math.min(1, Math.max(0, (Math.hypot(dx, dy) - HAZE_START) / (band - HAZE_START)));
    haze[i] = HAZE_MAX * t * (2 - t);
  }
  geometry.setAttribute("haze", new BufferAttribute(haze, 1));
}

export function hazed<T extends Material>(material: T): T {
  const key = material.customProgramCacheKey();
  const compile = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float haze;\nvarying float vHaze;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHaze = haze;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vHaze;")
      .replace(
        "#include <fog_fragment>",
        "#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, vHaze);\n#endif",
      );
  };
  material.customProgramCacheKey = () => `${key}|haze`;
  return material;
}

export function rectsGeometry(rects: readonly Rect[], level: number): BufferGeometry | undefined {
  if (rects.length === 0) return undefined;
  const positions = rects.flatMap(({ minX, minY, maxX, maxY }) => [
    minX,
    level,
    -minY,
    maxX,
    level,
    -minY,
    maxX,
    level,
    -maxY,
    minX,
    level,
    -minY,
    maxX,
    level,
    -maxY,
    minX,
    level,
    -maxY,
  ]);
  const uvs = rects.flatMap(({ minX, minY, maxX, maxY }) => [
    minX,
    minY,
    maxX,
    minY,
    maxX,
    maxY,
    minX,
    minY,
    maxX,
    maxY,
    minX,
    maxY,
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export interface Silhouette {
  angle: number;
  width: number;
  rise: number;
}

export const HAZE_BAND_RISE = Math.tan((5 * Math.PI) / 180);

export function horizonSilhouettes(count: number): Silhouette[] {
  return Array.from({ length: count }, (_, i) => {
    const unit = hash2(i, 7, 71);
    const tall = hash2(i, 9, 72) < 0.12;
    return {
      angle: (i / count) * Math.PI * 2 + (hash2(i, 3, 73) - 0.5) * 0.02,
      width: 30 + hash2(i, 5, 74) * 60,
      rise: HAZE_BAND_RISE * (tall ? 0.75 + unit * 0.25 : 0.25 + unit * 0.45),
    };
  });
}

export function silhouetteGeometry(
  silhouettes: readonly Silhouette[],
  radius: number,
  base: number,
): BufferGeometry {
  const positions: number[] = [];
  for (const { angle, width, rise } of silhouettes) {
    const height = rise * radius;
    const cx = Math.cos(angle) * radius;
    const cz = -Math.sin(angle) * radius;
    const tx = -Math.sin(angle);
    const tz = -Math.cos(angle);
    const half = width / 2;
    const a = [cx - tx * half, base, cz - tz * half];
    const b = [cx + tx * half, base, cz + tz * half];
    const c = [cx + tx * half, base + height, cz + tz * half];
    const d = [cx - tx * half, base + height, cz - tz * half];
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.computeBoundingSphere();
  return geometry;
}
