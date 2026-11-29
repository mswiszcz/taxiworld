import { BufferAttribute, BufferGeometry, Color } from "three";
import type { Building, CityData, Vec2 } from "@taxiworld/shared";
import { hash2 } from "./cityMath.ts";
import { NO_ATLAS, facadeStyle, groundRow } from "./facades.ts";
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
}

export const BLOCK_PITCH = 38;
export const STREET_GAP = 11;
export const EDGE_MARGIN = 14;
const PARK_CHANCE = 0.13;
const TOWER_CHANCE = 0.035;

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
        blocks.push({ rect: block, height: 0.3, park: true });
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
        blocks.push({ rect, height, park: false });
      }
    }
  }
  return blocks;
}

const PARK_COLOR = new Color("#6CC24A");

export function blocksGeometry(
  blocks: readonly Block[],
  groundAt: (x: number, y: number) => number,
): BufferGeometry | undefined {
  if (blocks.length === 0) return undefined;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const facades: number[] = [];
  const push = (
    corners: [number, number, number][],
    uv: [number, number][],
    color: Color,
    facade: [number, number],
  ) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      positions.push(...corners[k]!);
      uvs.push(...uv[k]!);
      colors.push(color.r, color.g, color.b);
      facades.push(...facade);
    }
  };
  for (const block of blocks) {
    const { minX, minY, maxX, maxY } = block.rect;
    const ground = Math.min(
      groundAt(minX, minY),
      groundAt(maxX, minY),
      groundAt(minX, maxY),
      groundAt(maxX, maxY),
    );
    const bottom = ground - (block.park ? 0 : 3);
    const top = ground + block.height;
    const footprint: Vec2[] = [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ];
    const building: Building = { height: block.height, base: ground, footprint };
    const style = facadeStyle(building);
    const wall = block.park ? PARK_COLOR : new Color(style.wall);
    const roof = block.park ? PARK_COLOR : new Color(style.roof);
    const facade: [number, number] = block.park
      ? [NO_ATLAS, NO_ATLAS]
      : [style.windows, groundRow(style)];
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = footprint[i]!;
      const [bx, by] = footprint[(i + 1) % 4]!;
      const length = Math.hypot(bx - ax, by - ay);
      const rise = top - ground;
      const sink = ground - bottom;
      push(
        [
          [ax, bottom, -ay],
          [bx, bottom, -by],
          [bx, top, -by],
          [ax, top, -ay],
        ],
        [
          [0, -sink],
          [length, -sink],
          [length, rise],
          [0, rise],
        ],
        wall,
        facade,
      );
    }
    push(
      footprint.map(([x, y]) => [x, top, -y] as [number, number, number]),
      [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      roof,
      [NO_ATLAS, NO_ATLAS],
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("facade", new BufferAttribute(new Float32Array(facades), 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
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
  height: number;
}

export function horizonSilhouettes(count: number): Silhouette[] {
  return Array.from({ length: count }, (_, i) => {
    const unit = hash2(i, 7, 71);
    const tall = hash2(i, 9, 72) < 0.12;
    return {
      angle: (i / count) * Math.PI * 2 + (hash2(i, 3, 73) - 0.5) * 0.02,
      width: 30 + hash2(i, 5, 74) * 60,
      height: tall ? 80 + unit * 60 : 20 + unit * 45,
    };
  });
}

export function silhouetteGeometry(
  silhouettes: readonly Silhouette[],
  radius: number,
  base: number,
): BufferGeometry {
  const positions: number[] = [];
  for (const { angle, width, height } of silhouettes) {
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
