import {
  CanvasTexture,
  DataTexture,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  Texture,
  type WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from "three";

export type UvRect = readonly [u0: number, v0: number, uW: number, vH: number];

export interface AdAtlasOptions {
  cols: number;
  rows: number;
  width: number;
  height: number;
  placeholderColor?: string;
  anisotropy?: number;
  pad?: number;
}

const DEFAULT_PLACEHOLDER = "#f2e8cf";
const DEFAULT_PAD = 2;
const PATCHED_MATERIALS = new WeakSet<MeshStandardMaterial>();

function fallbackTexture(): Texture {
  const texture = new DataTexture(new Uint8Array([242, 232, 207, 255]), 1, 1);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function isDrawableSource(source: unknown): source is CanvasImageSource {
  if (!source || typeof source !== "object") return false;
  const candidate = source as { width?: number; naturalWidth?: number; height?: number };
  return (candidate.naturalWidth ?? candidate.width ?? 0) > 0;
}

/**
 * Packs dynamic ad creative images into a single padded CanvasTexture grid so all
 * instances sharing a geometry kind draw in one InstancedMesh via `aUvRect`.
 */
export class AdAtlas {
  readonly texture: Texture;
  readonly placeholderRect: UvRect;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly context: CanvasRenderingContext2D | undefined;
  private readonly cols: number;
  private readonly width: number;
  private readonly height: number;
  private readonly cellW: number;
  private readonly cellH: number;
  private readonly pad: number;
  private readonly capacity: number;
  private readonly cells = new Map<string, number>();
  private readonly order: string[] = [];
  private nextSlot = 1;

  constructor({
    cols,
    rows,
    width,
    height,
    placeholderColor = DEFAULT_PLACEHOLDER,
    anisotropy = 8,
    pad = DEFAULT_PAD,
  }: AdAtlasOptions) {
    this.cols = cols;
    this.width = width;
    this.height = height;
    this.cellW = Math.floor(width / cols);
    this.cellH = Math.floor(height / rows);
    this.pad = pad;
    this.capacity = Math.max(1, cols * rows);
    this.placeholderRect = this.cellRect(0);

    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (context) {
        this.canvas = canvas;
        this.context = context;
        this.fillCell(0, placeholderColor);
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.minFilter = LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
        this.texture = texture;
        return;
      }
    }
    this.texture = fallbackTexture();
  }

  /** Returns the current UV rect for `creativeId`, or cell 0's placeholder if unloaded. */
  rectOf(creativeId: string): UvRect {
    const slot = this.cells.get(creativeId);
    return slot === undefined ? this.placeholderRect : this.cellRect(slot);
  }

  /** Allocates (or reuses) a cell for `creativeId` and paints `source` with edge clamping. */
  draw(creativeId: string, source?: unknown): UvRect {
    const slot = this.allocateSlot(creativeId);
    if (this.context && this.canvas && isDrawableSource(source)) {
      const { x0, y0, innerX, innerY, innerW, innerH } = this.cellBounds(slot);
      this.context.drawImage(source, innerX, innerY, innerW, innerH);
      // Clone edge strips into the padding gutter to prevent bilinear/mipmap bleed.
      this.context.drawImage(this.canvas, innerX, innerY, innerW, 1, innerX, y0, innerW, this.pad);
      this.context.drawImage(
        this.canvas,
        innerX,
        innerY + innerH - 1,
        innerW,
        1,
        innerX,
        innerY + innerH,
        innerW,
        this.pad,
      );
      this.context.drawImage(this.canvas, innerX, y0, 1, this.cellH, x0, y0, this.pad, this.cellH);
      this.context.drawImage(
        this.canvas,
        innerX + innerW - 1,
        y0,
        1,
        this.cellH,
        innerX + innerW,
        y0,
        this.pad,
        this.cellH,
      );
      this.texture.needsUpdate = true;
    }
    return this.cellRect(slot);
  }

  dispose(): void {
    this.texture.dispose();
  }

  private allocateSlot(creativeId: string): number {
    const existing = this.cells.get(creativeId);
    if (existing !== undefined) return existing;
    if (this.capacity <= 1) {
      this.cells.set(creativeId, 0);
      return 0;
    }
    let slot: number;
    if (this.nextSlot < this.capacity) {
      slot = this.nextSlot++;
    } else {
      const oldest = this.order.shift()!;
      slot = this.cells.get(oldest)!;
      this.cells.delete(oldest);
    }
    this.cells.set(creativeId, slot);
    this.order.push(creativeId);
    return slot;
  }

  private cellBounds(slot: number) {
    const col = slot % this.cols;
    const row = Math.floor(slot / this.cols);
    const x0 = col * this.cellW;
    const y0 = row * this.cellH;
    const innerW = Math.max(1, this.cellW - 2 * this.pad);
    const innerH = Math.max(1, this.cellH - 2 * this.pad);
    return {
      x0,
      y0,
      innerX: x0 + this.pad,
      innerY: y0 + this.pad,
      innerW,
      innerH,
    };
  }

  private cellRect(slot: number): UvRect {
    const { innerX, innerY, innerW, innerH } = this.cellBounds(slot);
    // CanvasTexture uses flipY = true, so canvas y = 0 maps to UV v = 1.
    return [
      innerX / this.width,
      1 - (innerY + innerH) / this.height,
      innerW / this.width,
      innerH / this.height,
    ];
  }

  private fillCell(slot: number, color: string): void {
    if (!this.context) return;
    const { x0, y0 } = this.cellBounds(slot);
    this.context.fillStyle = color;
    this.context.fillRect(x0, y0, this.cellW, this.cellH);
  }
}

/**
 * Patches a MeshStandardMaterial vertex shader to transform `vMapUv` and
 * `vEmissiveMapUv` per instance via `attribute vec4 aUvRect` (`[u0, v0, uW, vH]`).
 */
export function applyAtlasUv(material: MeshStandardMaterial): MeshStandardMaterial {
  if (PATCHED_MATERIALS.has(material)) return material;
  PATCHED_MATERIALS.add(material);
  const prevKey = material.customProgramCacheKey;
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => `${prevKey ? prevKey.call(material) : ""}|ad-atlas-uv`;
  material.onBeforeCompile = (
    shader: WebGLProgramParametersWithUniforms,
    renderer: WebGLRenderer,
  ) => {
    prevCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aUvRect;")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = aUvRect.xy + vMapUv * aUvRect.zw;
#endif
#ifdef USE_EMISSIVEMAP
  vEmissiveMapUv = aUvRect.xy + vEmissiveMapUv * aUvRect.zw;
#endif`,
      );
  };
  return material;
}
