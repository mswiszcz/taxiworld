import { PARODY_CREATIVES, adCreativeUrl } from "@taxiworld/shared";
import { CanvasTexture, DataTexture, SRGBColorSpace, type Texture } from "three";
import { serverUrl } from "../../net/serverUrl.ts";

export const FLYER_ATLAS_COLS = 4;
export const FLYER_ATLAS_ROWS = 2;
export const FLYER_ATLAS_SIZE = 512;

export const FLYER_CREATIVES: readonly string[] = [
  ...PARODY_CREATIVES.post,
  "parody-taxi-man-mural",
];

export type FlyerImageLoader = (url: string) => Promise<CanvasImageSource | undefined>;

export interface FlyerAtlasOptions {
  creatives?: readonly string[];
  loader?: FlyerImageLoader;
  anisotropy?: number;
}

export interface FlyerAtlas {
  readonly texture: Texture;
  readonly count: number;
  readonly cols: number;
  readonly rows: number;
  dispose(): void;
}

const CELL_W = FLYER_ATLAS_SIZE / FLYER_ATLAS_COLS;
const CELL_H = FLYER_ATLAS_SIZE / FLYER_ATLAS_ROWS;
const MARGIN_X = 4;
const MARGIN_Y = 6;

const PLACEHOLDER_PALETTE = [
  { bg: "#E86F52", accent: "#FFF3B0", dark: "#232733" },
  { bg: "#3B8EA5", accent: "#FFD166", dark: "#1D2A3A" },
  { bg: "#52B788", accent: "#F8F9FA", dark: "#1B4332" },
  { bg: "#E9C46A", accent: "#FFFFFF", dark: "#2B2D42" },
  { bg: "#9B5DE5", accent: "#FEE440", dark: "#24193E" },
  { bg: "#F15BB5", accent: "#FFF1E6", dark: "#311E3E" },
  { bg: "#457B9D", accent: "#F1FAEE", dark: "#1D3557" },
  { bg: "#D64933", accent: "#FFE66D", dark: "#262322" },
] as const;

const imageCache = new Map<string, Promise<HTMLImageElement | undefined>>();

function loadCachedImage(url: string): Promise<HTMLImageElement | undefined> {
  const existing = imageCache.get(url);
  if (existing) return existing;
  if (typeof Image === "undefined") return Promise.resolve(undefined);

  const pending = new Promise<HTMLImageElement | undefined>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = url;
  });
  imageCache.set(url, pending);
  return pending;
}

function paintPlaceholder(ctx: CanvasRenderingContext2D, index: number): void {
  const col = index % FLYER_ATLAS_COLS;
  const row = Math.floor(index / FLYER_ATLAS_COLS);
  const x = col * CELL_W;
  const y = row * CELL_H;
  const theme = PLACEHOLDER_PALETTE[index % PLACEHOLDER_PALETTE.length]!;

  // Warm paper border
  ctx.fillStyle = "#F2ECE1";
  ctx.fillRect(x, y, CELL_W, CELL_H);

  // Poster field
  const ix = x + MARGIN_X;
  const iy = y + MARGIN_Y;
  const iw = CELL_W - MARGIN_X * 2;
  const ih = CELL_H - MARGIN_Y * 2;
  ctx.fillStyle = theme.bg;
  ctx.fillRect(ix, iy, iw, ih);

  // Bold headline banner
  ctx.fillStyle = theme.dark;
  ctx.fillRect(ix + 8, iy + 10, iw - 16, 30);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(ix + 14, iy + 18, iw - 28, 14);

  // Graphic hero block + footer copy bars
  ctx.fillStyle = theme.accent;
  ctx.fillRect(ix + 14, iy + 56, iw - 28, 120);
  ctx.fillStyle = theme.dark;
  ctx.fillRect(ix + 14, iy + 190, iw - 28, 12);
  ctx.fillRect(ix + 24, iy + 210, iw - 48, 10);
}

function fallbackTexture(): DataTexture {
  const tex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a runtime 4x2 Texture atlas containing our parody ad posters for street flyers.
 * Starts with procedural handbills immediately, then composites fetched WebP creatives as they arrive.
 */
export function createFlyerAtlas(options?: FlyerAtlasOptions): FlyerAtlas {
  const maxCells = FLYER_ATLAS_COLS * FLYER_ATLAS_ROWS;
  const creatives = (options?.creatives ?? FLYER_CREATIVES).slice(0, maxCells);
  const loader = options?.loader ?? loadCachedImage;

  let ctx: CanvasRenderingContext2D | null = null;
  let texture: Texture;

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = FLYER_ATLAS_SIZE;
    canvas.height = FLYER_ATLAS_SIZE;
    ctx = canvas.getContext("2d");
    if (ctx) {
      for (let i = 0; i < Math.max(1, creatives.length); i++) {
        paintPlaceholder(ctx, i);
      }
      const canvasTex = new CanvasTexture(canvas);
      canvasTex.colorSpace = SRGBColorSpace;
      canvasTex.anisotropy = options?.anisotropy ?? 4;
      canvasTex.needsUpdate = true;
      texture = canvasTex;
    } else {
      texture = fallbackTexture();
    }
  } else {
    texture = fallbackTexture();
  }

  let disposed = false;
  for (let i = 0; i < creatives.length; i++) {
    const creativeId = creatives[i]!;
    const col = i % FLYER_ATLAS_COLS;
    const row = Math.floor(i / FLYER_ATLAS_COLS);
    void loader(serverUrl(adCreativeUrl(creativeId))).then((img) => {
      if (!img || disposed || !ctx) return;
      try {
        ctx.drawImage(
          img,
          col * CELL_W + MARGIN_X,
          row * CELL_H + MARGIN_Y,
          CELL_W - MARGIN_X * 2,
          CELL_H - MARGIN_Y * 2,
        );
        texture.needsUpdate = true;
      } catch {
        // Ignore tainted or invalid canvas draws
      }
    });
  }

  return {
    texture,
    count: Math.max(1, creatives.length),
    cols: FLYER_ATLAS_COLS,
    rows: FLYER_ATLAS_ROWS,
    dispose() {
      if (disposed) return;
      disposed = true;
      texture.dispose();
    },
  };
}
