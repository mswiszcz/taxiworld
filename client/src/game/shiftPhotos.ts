import type { QualityProfile } from "../render/quality.ts";

export const MAX_SHIFT_PHOTOS = 2;
export const PHOTO_CAPTURE_WIDTH = 1920;
export const PHOTO_CAPTURE_HEIGHT = 1080;

export const PHOTO_CAPTURE_SIZES: Record<
  QualityProfile["name"],
  { width: number; height: number }
> = {
  desktop: { width: 1920, height: 1080 },
  phone: { width: 1920, height: 1080 },
  low: { width: 1280, height: 720 },
};

const HERO_LANDMARK_IDS = new Set([
  "big-ben",
  "london-eye",
  "trafalgar-square",
  "westminster-abbey",
  "piccadilly-circus",
  "palace-of-westminster",
  "national-gallery",
]);

export type ShiftPhotoKind = "speedcam" | "postcard";

export interface ShiftPhotoMeta {
  cameraId?: number;
  driverName?: string;
  cabName?: string;
  capturedAt?: number;
}

export interface ShiftPhotoRequest {
  kind: ShiftPhotoKind;
  score: number;
  headline: string;
  subline: string;
  badge: string;
  stamp: string;
  location?: string;
  mph?: number;
  cameraId?: number;
  driverName?: string;
  cabName?: string;
  earnedFormatted?: string;
  capturedAt?: number;
}

export interface ShiftPhoto extends ShiftPhotoRequest {
  id: number;
  qualityName?: QualityProfile["name"];
  canvas: HTMLCanvasElement;
}

export interface ShiftPhotoAlbumOptions {
  qualityName: QualityProfile["name"];
  createCanvas?: (width: number, height: number) => HTMLCanvasElement;
}

export function speedCamPhotoRequest(
  mph: number,
  locationLabel: string,
  meta: ShiftPhotoMeta = {},
): ShiftPhotoRequest {
  const rounded = Math.round(mph);
  const place = locationLabel.trim().toUpperCase() || "LONDON SPEED TRAP";
  return {
    kind: "speedcam",
    score: rounded,
    headline: `CAUGHT! ${rounded} MPH`,
    subline: `${place} · PHOTO RADAR`,
    badge: `${rounded} MPH`,
    stamp: "CAUGHT!",
    location: place,
    mph: rounded,
    cameraId: meta.cameraId,
    driverName: meta.driverName,
    cabName: meta.cabName,
    capturedAt: meta.capturedAt ?? Date.now(),
  };
}

export function postcardPhotoRequest(
  landmarkName: string,
  landmarkId: string | undefined,
  earnedFormatted: string,
  earnedAmount: number,
  meta: ShiftPhotoMeta = {},
): ShiftPhotoRequest {
  const name = landmarkName.trim() || "London";
  const heroBonus = landmarkId && HERO_LANDMARK_IDS.has(landmarkId) ? 200 : 0;
  return {
    kind: "postcard",
    score: Math.round(earnedAmount) + heroBonus,
    headline: `GREETINGS FROM ${name.toUpperCase()}!`,
    subline: `SPEEDY DROP-OFF · +${earnedFormatted}`,
    badge: "SPEEDY!",
    stamp: "LONDON",
    location: name.toUpperCase(),
    earnedFormatted,
    cameraId: meta.cameraId,
    driverName: meta.driverName,
    cabName: meta.cabName,
    capturedAt: meta.capturedAt ?? Date.now(),
  };
}

function defaultCreateCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function captureSnapshot(
  target: HTMLCanvasElement,
  sourceCanvas: CanvasImageSource,
  width: number,
  height: number,
): boolean {
  if (width <= 0 || height <= 0) return false;
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  const ctx = target.getContext("2d");
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Offscreen WebGL canvas blit with aspect-preserving center cover-crop (never calls canvas.toDataURL())
  const src = sourceCanvas as { width?: number; height?: number };
  const sw = src.width ?? 0;
  const sh = src.height ?? 0;
  if (sw > 0 && sh > 0 && Math.abs(sw / sh - width / height) > 0.01) {
    const targetAspect = width / height;
    const srcAspect = sw / sh;
    let sx = 0;
    let sy = 0;
    let cropW = sw;
    let cropH = sh;
    if (srcAspect > targetAspect) {
      cropW = sh * targetAspect;
      sx = (sw - cropW) / 2;
    } else {
      cropH = sw / targetAspect;
      sy = (sh - cropH) / 2;
    }
    ctx.drawImage(sourceCanvas, sx, sy, cropW, cropH, 0, 0, width, height);
  } else {
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
  }
  return true;
}

/**
 * Stores up to 2 client-local shift snapshots per shift using offscreen 2D canvas blits
 * from a clean high-resolution render pass across all quality profiles.
 */
export class ShiftPhotoAlbum {
  private readonly qualityName: QualityProfile["name"];
  private readonly createCanvas: (width: number, height: number) => HTMLCanvasElement;
  private photos: ShiftPhoto[] = [];
  private pending: ShiftPhotoRequest | undefined;
  private nextId = 1;

  constructor(options: ShiftPhotoAlbumOptions) {
    this.qualityName = options.qualityName;
    this.createCanvas = options.createCanvas ?? defaultCreateCanvas;
  }

  get enabled(): boolean {
    return true;
  }

  get captureSize(): { width: number; height: number } {
    return PHOTO_CAPTURE_SIZES[this.qualityName];
  }

  hasPending(): boolean {
    return this.enabled && this.pending !== undefined;
  }

  private replaceIndexFor(request: ShiftPhotoRequest): number | undefined {
    if (this.photos.length < MAX_SHIFT_PHOTOS) return undefined;

    const sameKindIndices = this.photos
      .map((photo, index) => ({ photo, index }))
      .filter(({ photo }) => photo.kind === request.kind);

    if (sameKindIndices.length === 0) {
      // Preserve variety: replace the lower-scored opposite-kind shot.
      return this.photos[0]!.score <= this.photos[1]!.score ? 0 : 1;
    }

    // Replace the lowest-scored photo of the same kind only if strictly beaten.
    sameKindIndices.sort((a, b) => a.photo.score - b.photo.score);
    const weakest = sameKindIndices[0]!;
    return request.score > weakest.photo.score ? weakest.index : undefined;
  }

  wouldAccept(request: ShiftPhotoRequest): boolean {
    if (!this.enabled) return false;
    if (this.photos.length < MAX_SHIFT_PHOTOS) return true;
    return this.replaceIndexFor(request) !== undefined;
  }

  queue(request: ShiftPhotoRequest): boolean {
    if (!this.wouldAccept(request)) return false;
    if (!this.pending) {
      this.pending = request;
      return true;
    }
    const replacePending =
      (this.pending.kind === request.kind && request.score > this.pending.score) ||
      (this.pending.kind !== request.kind &&
        this.photos.some((p) => p.kind === this.pending!.kind) &&
        !this.photos.some((p) => p.kind === request.kind));
    if (replacePending) this.pending = request;
    return true;
  }

  captureFromCanvas(sourceCanvas: CanvasImageSource): ShiftPhoto | undefined {
    const request = this.pending;
    this.pending = undefined;
    if (!this.enabled || !request) return undefined;

    const replaceIndex = this.replaceIndexFor(request);
    if (this.photos.length >= MAX_SHIFT_PHOTOS && replaceIndex === undefined) {
      return undefined;
    }

    const { width, height } = this.captureSize;
    const canvas =
      replaceIndex !== undefined
        ? this.photos[replaceIndex]!.canvas
        : this.createCanvas(width, height);

    try {
      const ok = captureSnapshot(canvas, sourceCanvas, width, height);
      if (!ok) return undefined;
    } catch {
      return undefined;
    }

    const shot: ShiftPhoto = {
      ...request,
      id: this.nextId++,
      qualityName: this.qualityName,
      canvas,
    };
    if (replaceIndex !== undefined) {
      this.photos[replaceIndex] = shot;
    } else {
      this.photos.push(shot);
    }
    return shot;
  }

  list(): readonly ShiftPhoto[] {
    return this.photos;
  }

  clear(): void {
    this.pending = undefined;
    for (const photo of this.photos) {
      photo.canvas.width = 0;
      photo.canvas.height = 0;
    }
    this.photos = [];
  }
}
