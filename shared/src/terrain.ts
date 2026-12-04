import type { Terrain } from "./city.ts";

type TerrainGrid = Pick<Terrain, "cellSize" | "cols" | "rows" | "minX" | "minY">;

export interface SurfacePoint {
  height: number;
  gx: number;
  gy: number;
}

export function encodeHeights(metres: ArrayLike<number>): string {
  const view = new DataView(new ArrayBuffer(metres.length * 2));
  for (let i = 0; i < metres.length; i++) {
    const decimetres = Math.round(metres[i]! * 10);
    view.setInt16(i * 2, Math.max(-32768, Math.min(32767, decimetres)), true);
  }
  let binary = "";
  for (let i = 0; i < view.byteLength; i++) binary += String.fromCharCode(view.getUint8(i));
  return btoa(binary);
}

export function decodeHeights(base64: string): Float32Array {
  const binary = atob(base64);
  const view = new DataView(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) view.setUint8(i, binary.charCodeAt(i));
  const heights = new Float32Array(binary.length >> 1);
  for (let i = 0; i < heights.length; i++) heights[i] = view.getInt16(i * 2, true) / 10;
  return heights;
}

export class TerrainSampler {
  private readonly heights: Float32Array;
  private readonly scratch: SurfacePoint = { height: 0, gx: 0, gy: 0 };

  constructor(
    private readonly terrain: TerrainGrid,
    heights: Float32Array,
  ) {
    if (heights.length !== terrain.cols * terrain.rows) {
      throw new Error(
        `Terrain has ${heights.length} heights, expected ${terrain.cols}×${terrain.rows}`,
      );
    }
    this.heights = heights;
  }

  static fromCity(terrain: Terrain): TerrainSampler {
    return new TerrainSampler(terrain, decodeHeights(terrain.heights));
  }

  static flat(level = 0): TerrainSampler {
    return new TerrainSampler(
      { cellSize: 1, cols: 1, rows: 1, minX: 0, minY: 0 },
      Float32Array.of(level),
    );
  }

  heightAt(x: number, y: number): number {
    return this.sample(x, y, this.scratch).height;
  }

  meshHeightAt(x: number, y: number): number {
    return this.sample(x, y, this.scratch, true).height;
  }

  sample(x: number, y: number, out: SurfacePoint, triangular = false): SurfacePoint {
    const { cellSize, cols, rows, minX, minY } = this.terrain;
    const fx = clamp((x - minX) / cellSize, 0, cols - 1);
    const fy = clamp((y - minY) / cellSize, 0, rows - 1);
    const col = Math.min(Math.floor(fx), Math.max(cols - 2, 0));
    const row = Math.min(Math.floor(fy), Math.max(rows - 2, 0));
    const col1 = Math.min(col + 1, cols - 1);
    const row1 = Math.min(row + 1, rows - 1);
    const tx = fx - col;
    const ty = fy - row;
    const h00 = this.heights[row * cols + col]!;
    const h10 = this.heights[row * cols + col1]!;
    const h01 = this.heights[row1 * cols + col]!;
    const h11 = this.heights[row1 * cols + col1]!;
    if (triangular) {
      const dx = ty <= tx ? h10 - h00 : h11 - h01;
      const dy = ty <= tx ? h11 - h10 : h01 - h00;
      out.height = h00 + tx * dx + ty * dy;
      out.gx = dx / cellSize;
      out.gy = dy / cellSize;
      return out;
    }
    const bottom = h00 + (h10 - h00) * tx;
    const top = h01 + (h11 - h01) * tx;
    out.height = bottom + (top - bottom) * ty;
    const insideX = x > minX && x < minX + (cols - 1) * cellSize;
    const insideY = y > minY && y < minY + (rows - 1) * cellSize;
    out.gx = insideX ? ((h10 - h00) * (1 - ty) + (h11 - h01) * ty) / cellSize : 0;
    out.gy = insideY ? (top - bottom) / cellSize : 0;
    return out;
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
