import type { QualityProfile } from "../render/quality.ts";

export const MAX_SHIFT_PHOTOS = 2;
export const PHOTO_CAPTURE_WIDTH = 640;
export const PHOTO_CAPTURE_HEIGHT = 360;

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

export interface ShiftPhotoRequest {
  kind: ShiftPhotoKind;
  score: number;
  headline: string;
  subline: string;
  badge: string;
  stamp: string;
}

export interface ShiftPhoto extends ShiftPhotoRequest {
  id: number;
  canvas: HTMLCanvasElement;
}

export interface ShiftPhotoAlbumOptions {
  qualityName: QualityProfile["name"];
  createCanvas?: (width: number, height: number) => HTMLCanvasElement;
}

export function speedCamPhotoRequest(mph: number, locationLabel: string): ShiftPhotoRequest {
  const rounded = Math.round(mph);
  const place = locationLabel.trim().toUpperCase() || "LONDON SPEED TRAP";
  return {
    kind: "speedcam",
    score: rounded,
    headline: `CAUGHT! ${rounded} MPH`,
    subline: `${place} · PHOTO RADAR`,
    badge: `${rounded} MPH`,
    stamp: "CAUGHT!",
  };
}

export function postcardPhotoRequest(
  landmarkName: string,
  landmarkId: string | undefined,
  earnedFormatted: string,
  earnedAmount: number,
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
  };
}

function defaultCreateCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function captureSnapshot(target: HTMLCanvasElement, sourceCanvas: CanvasImageSource): boolean {
  if (target.width !== PHOTO_CAPTURE_WIDTH) target.width = PHOTO_CAPTURE_WIDTH;
  if (target.height !== PHOTO_CAPTURE_HEIGHT) target.height = PHOTO_CAPTURE_HEIGHT;
  const ctx = target.getContext("2d");
  if (!ctx) return false;
  // Offscreen WebGL canvas blit at 640x360 (never calls canvas.toDataURL())
  ctx.drawImage(sourceCanvas, 0, 0, PHOTO_CAPTURE_WIDTH, PHOTO_CAPTURE_HEIGHT);
  return true;
}

/**
 * Stores up to 2 client-local shift snapshots per shift using offscreen 2D canvas blits
 * inside `stage.afterRender`. Disabled completely on the `"low"` quality profile.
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
    return this.qualityName !== "low";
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

    const canvas =
      replaceIndex !== undefined
        ? this.photos[replaceIndex]!.canvas
        : this.createCanvas(PHOTO_CAPTURE_WIDTH, PHOTO_CAPTURE_HEIGHT);

    try {
      const ok = captureSnapshot(canvas, sourceCanvas);
      if (!ok) return undefined;
    } catch {
      return undefined;
    }

    const shot: ShiftPhoto = {
      ...request,
      id: this.nextId++,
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
