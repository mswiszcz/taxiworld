import type { QualityProfile } from "../render/quality.ts";

export const MAX_SHIFT_PHOTOS = 2;
export const PHOTO_CAPTURE_WIDTH = 320;
export const PHOTO_CAPTURE_HEIGHT = 180;
export const POLAROID_FRAME = 10;
export const POLAROID_WIDTH = PHOTO_CAPTURE_WIDTH + POLAROID_FRAME * 2;
export const POLAROID_HEIGHT = 244;

const DISPLAY_FONT = '"Lilita One", "Arial Black", system-ui, sans-serif';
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

function drawSpeedCamOverlay(ctx: CanvasRenderingContext2D, photo: ShiftPhotoRequest): void {
  const left = POLAROID_FRAME;
  const top = POLAROID_FRAME;
  const right = left + PHOTO_CAPTURE_WIDTH;
  const bottom = top + PHOTO_CAPTURE_HEIGHT;

  // Radar viewfinder corner brackets inside the 320x180 viewport
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 2;
  const inset = 10;
  const arm = 16;
  const corners: readonly [number, number, number, number][] = [
    [left + inset, top + inset, 1, 1],
    [right - inset, top + inset, -1, 1],
    [left + inset, bottom - inset, 1, -1],
    [right - inset, bottom - inset, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * arm);
    ctx.stroke();
  }

  // Bottom-left radar speed pill
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.strokeStyle = "#ffd11a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect?.(left + 12, bottom - 34, 96, 24, 6);
  if (!ctx.roundRect) ctx.rect(left + 12, bottom - 34, 96, 24);
  ctx.fill();
  ctx.stroke();
  ctx.font = `700 13px ${DISPLAY_FONT}`;
  ctx.fillStyle = "#ffd11a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(photo.badge, left + 60, bottom - 22, 84);

  // Top-right angled red rubber stamp ("CAUGHT!")
  ctx.translate(right - 56, top + 28);
  ctx.rotate(-0.18);
  ctx.fillStyle = "rgba(226, 35, 26, 0.9)";
  ctx.strokeStyle = "#fff6e5";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect?.(-44, -14, 88, 28, 4);
  if (!ctx.roundRect) ctx.rect(-44, -14, 88, 28);
  ctx.fill();
  ctx.stroke();
  ctx.font = `800 13px ${DISPLAY_FONT}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(photo.stamp, 0, 1, 78);
  ctx.restore();
}

function drawPostcardOverlay(ctx: CanvasRenderingContext2D, photo: ShiftPhotoRequest): void {
  const left = POLAROID_FRAME;
  const top = POLAROID_FRAME;
  const right = left + PHOTO_CAPTURE_WIDTH;

  ctx.save();
  // Top-left sunny yellow "SPEEDY!" badge
  ctx.translate(left + 52, top + 24);
  ctx.rotate(-0.08);
  ctx.fillStyle = "#ffc42e";
  ctx.strokeStyle = "#1b1b1f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect?.(-40, -13, 80, 26, 12);
  if (!ctx.roundRect) ctx.rect(-40, -13, 80, 26);
  ctx.fill();
  ctx.stroke();
  ctx.font = `800 12px ${DISPLAY_FONT}`;
  ctx.fillStyle = "#1b1b1f";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(photo.badge, 0, 1, 72);
  ctx.restore();

  // Top-right UK postage stamp box + wavy postmark lines
  ctx.save();
  const stampX = right - 48;
  const stampY = top + 10;
  ctx.fillStyle = "#faf6ec";
  ctx.strokeStyle = "#d8d0be";
  ctx.lineWidth = 1.5;
  ctx.fillRect(stampX, stampY, 38, 44);
  ctx.strokeRect(stampX, stampY, 38, 44);
  ctx.fillStyle = "#e2231a";
  ctx.fillRect(stampX + 4, stampY + 4, 30, 36);
  ctx.font = `700 8px ${DISPLAY_FONT}`;
  ctx.fillStyle = "#ffe066";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(photo.stamp, stampX + 19, stampY + 22, 28);

  // Postmark cancellation arcs across the left edge of the stamp
  ctx.strokeStyle = "rgba(27, 27, 31, 0.58)";
  ctx.lineWidth = 1.4;
  for (let row = 0; row < 3; row++) {
    const y = stampY + 12 + row * 9;
    ctx.beginPath();
    ctx.moveTo(stampX - 24, y);
    ctx.quadraticCurveTo(stampX - 12, y - 4, stampX + 2, y);
    ctx.stroke();
  }
  ctx.restore();
}

function compositePolaroid(
  target: HTMLCanvasElement,
  sourceCanvas: CanvasImageSource,
  photo: ShiftPhotoRequest,
): boolean {
  if (target.width !== POLAROID_WIDTH) target.width = POLAROID_WIDTH;
  if (target.height !== POLAROID_HEIGHT) target.height = POLAROID_HEIGHT;
  const ctx = target.getContext("2d");
  if (!ctx) return false;

  // Polaroid warm paper card background
  ctx.fillStyle = "#faf6ec";
  ctx.fillRect(0, 0, POLAROID_WIDTH, POLAROID_HEIGHT);
  ctx.strokeStyle = "#d8d0be";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, POLAROID_WIDTH - 2, POLAROID_HEIGHT - 2);

  // Offscreen WebGL canvas blit at 320x180 (never calls canvas.toDataURL())
  ctx.drawImage(
    sourceCanvas,
    POLAROID_FRAME,
    POLAROID_FRAME,
    PHOTO_CAPTURE_WIDTH,
    PHOTO_CAPTURE_HEIGHT,
  );

  // Thin dark inner photo border
  ctx.strokeStyle = "rgba(27, 27, 31, 0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(POLAROID_FRAME, POLAROID_FRAME, PHOTO_CAPTURE_WIDTH, PHOTO_CAPTURE_HEIGHT);

  if (photo.kind === "speedcam") drawSpeedCamOverlay(ctx, photo);
  else drawPostcardOverlay(ctx, photo);

  // Bottom Polaroid comic caption strip
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 18px ${DISPLAY_FONT}`;
  ctx.fillStyle = photo.kind === "speedcam" ? "#b91c1c" : "#1b1b1f";
  ctx.fillText(photo.headline, POLAROID_WIDTH / 2, 210, POLAROID_WIDTH - 24);
  ctx.font = `700 11px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "#4b5563";
  ctx.fillText(photo.subline, POLAROID_WIDTH / 2, 230, POLAROID_WIDTH - 24);
  ctx.restore();
  return true;
}

/**
 * Stores up to 2 client-local Polaroid/tabloid snapshots per shift using offscreen 2D canvas blits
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
        : this.createCanvas(POLAROID_WIDTH, POLAROID_HEIGHT);

    try {
      const ok = compositePolaroid(canvas, sourceCanvas, request);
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
