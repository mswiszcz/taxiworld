import type { LicenceGrade } from "@taxiworld/shared";
import { formatMoney } from "./format.ts";
import type { ShiftPhoto } from "./shiftPhotos.ts";

export const SHARE_CARD_WIDTH = 1920;
export const SHARE_CARD_HEIGHT = 1280;
export const CLEAN_PHOTO_WIDTH = 1920;
export const CLEAN_PHOTO_HEIGHT = 1080;

export type ShareCardMode = "card" | "clean";

export interface ShareCardContext {
  driverName?: string;
  cabName?: string;
  grade?: LicenceGrade;
  money?: number;
  rank?: number;
  ranked?: number;
  solo?: boolean;
  sourceCanvas?: HTMLCanvasElement;
  alreadyGraded?: boolean;
}

export interface SpeedVerdict {
  label: string;
  bg: string;
  fg: string;
  hot: boolean;
}

const INK = "#161518";
const PAPER = "#fff8e7";
const CREAM = "#f6ebd1";
const TAXI = "#ffc42e";
const TAXI_BRIGHT = "#ffe169";
const CRIMSON = "#e11d36";
const CRIMSON_DARK = "#a30d20";
const ORANGE = "#ff7b1a";
const CASH = "#27c95d";
const SUBTLE_INK = "#4b4752";

const DISPLAY_FONT = '"Lilita One", "Arial Black", Impact, system-ui, sans-serif';
const BODY_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO_FONT = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

const GRADE_COLORS: Record<LicenceGrade, { bg: string; fg: string }> = {
  S: { bg: "#ffe066", fg: INK },
  A: { bg: "#3be37a", fg: INK },
  B: { bg: "#2fd0ff", fg: INK },
  C: { bg: "#ffc21a", fg: INK },
  D: { bg: "#ff8a00", fg: INK },
  E: { bg: "#5a5d63", fg: "#ffffff" },
};

export function speedVerdict(mph: number): SpeedVerdict {
  if (mph >= 110) return { label: "WARP SPEED!", bg: TAXI_BRIGHT, fg: INK, hot: true };
  if (mph >= 95) return { label: "LICENCE REVOKED", bg: CRIMSON, fg: "#ffffff", hot: true };
  if (mph >= 80) return { label: "RECKLESS CABBIE", bg: ORANGE, fg: "#ffffff", hot: false };
  return { label: "SPEED TRAP", bg: CRIMSON, fg: "#ffffff", hot: false };
}

function slugPart(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
}

export function photoShareFilename(photo: ShiftPhoto, mode: ShareCardMode = "card"): string {
  const suffix = mode === "clean" ? "-clean" : "";
  if (photo.kind === "speedcam") {
    const mphPart = photo.mph !== undefined ? `${Math.round(photo.mph)}mph` : slugPart(photo.badge);
    const placePart = slugPart(photo.location ?? "london");
    return `taxiworld-caught-${mphPart}-${placePart || "london"}${suffix}.png`;
  }
  const placePart = slugPart(photo.location ?? photo.headline.replace(/^greetings from /i, ""));
  return `taxiworld-postcard-${placePart || "london"}${suffix}.png`;
}

export function photoShareCaption(photo: ShiftPhoto, context: ShareCardContext = {}): string {
  const cab = (photo.cabName ?? context.cabName)?.trim();
  const cabBit = cab ? ` in the ${cab}` : "";
  if (photo.kind === "speedcam") {
    const mph = photo.mph !== undefined ? `${Math.round(photo.mph)} MPH` : photo.badge;
    const place = photo.location ?? "London";
    const verdict = photo.mph !== undefined ? speedVerdict(photo.mph).label : "CAUGHT!";
    const flexBits: string[] = [];
    if (context.grade) flexBits.push(`Grade ${context.grade}`);
    if (context.rank === 1 && (context.ranked ?? 0) > 1) flexBits.push("#1 on the London podium");
    const flex = flexBits.length > 0 ? ` · ${flexBits.join(" · ")}` : "";
    return `📸 Clocked ${mph} past the ${place} speed camera${cabBit}! (${verdict}${flex}) — Taxiworld`;
  }
  const place = photo.location ?? "London";
  const earned = photo.earnedFormatted ? ` (+${photo.earnedFormatted})` : "";
  return `🚕💨 Speedy drop-off at ${place}${cabBit}${earned}! — Taxiworld`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function drawCoverPhoto(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  const src = source as { width?: number; height?: number };
  const sw = src.width ?? 0;
  const sh = src.height ?? 0;
  if (sw <= 0 || sh <= 0) {
    ctx.fillStyle = "#222228";
    ctx.fillRect(dx, dy, dw, dh);
    return;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const targetAspect = dw / dh;
  const srcAspect = sw / sh;
  let sx = 0;
  let sy = 0;
  let cw = sw;
  let ch = sh;
  if (srcAspect > targetAspect) {
    cw = sh * targetAspect;
    sx = (sw - cw) / 2;
  } else if (srcAspect < targetAspect) {
    ch = sw / targetAspect;
    sy = (sh - ch) / 2;
  }
  ctx.drawImage(source, sx, sy, cw, ch, dx, dy, dw, dh);
}

function drawHalftoneCorner(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(22, 21, 24, 0.075)";
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 7 - row; col++) {
      const r = 4.2 - row * 0.55;
      if (r <= 0.5) continue;
      ctx.beginPath();
      ctx.arc(originX + col * stepX, originY + row * stepY, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawViewfinderBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const inset = 28;
  const arm = 54;
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 4;
  ctx.lineCap = "square";
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 6;

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x + inset, y + inset + arm);
  ctx.lineTo(x + inset, y + inset);
  ctx.lineTo(x + inset + arm, y + inset);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - inset - arm, y + inset);
  ctx.lineTo(x + w - inset, y + inset);
  ctx.lineTo(x + w - inset, y + inset + arm);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x + inset, y + h - inset - arm);
  ctx.lineTo(x + inset, y + h - inset);
  ctx.lineTo(x + inset + arm, y + h - inset);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - inset - arm, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset - arm);
  ctx.stroke();

  ctx.restore();
}

function drawGatsoImprint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cameraId: number | undefined,
  location: string,
): void {
  const camNum = String(cameraId ?? 1).padStart(2, "0");
  const text = `CAM ${camNum} · 1/2000s · ${location}`;
  ctx.save();
  ctx.font = `700 22px ${MONO_FONT}`;
  const textW = ctx.measureText(text).width;
  const pillW = Math.min(920, textW + 70);
  const pillH = 44;

  roundedRectPath(ctx, x, y, pillW, pillH, 10);
  ctx.fillStyle = "rgba(18, 17, 22, 0.78)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.stroke();

  // Red active REC indicator
  ctx.fillStyle = CRIMSON;
  ctx.beginPath();
  ctx.arc(x + 24, y + pillH / 2, 7.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + 44, y + pillH / 2 + 1, pillW - 60);
  ctx.restore();
}

function drawHeroBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  label: string,
  kind: ShiftPhoto["kind"],
  hot: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(kind === "speedcam" ? 0.055 : -0.055);
  ctx.font = `italic 400 54px ${DISPLAY_FONT}`;
  const metrics = ctx.measureText(label);
  const w = Math.max(190, metrics.width + 54);
  const h = 76;

  // Hard ink shadow
  roundedRectPath(ctx, -w / 2, -h / 2 + 7, w, h, 14);
  ctx.fillStyle = INK;
  ctx.fill();

  roundedRectPath(ctx, -w / 2, -h / 2, w, h, 14);
  ctx.fillStyle = kind === "speedcam" ? CRIMSON : CASH;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = hot ? TAXI_BRIGHT : INK;
  ctx.stroke();

  if (hot) {
    roundedRectPath(ctx, -w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 16);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  ctx.fillStyle = kind === "speedcam" ? "#ffffff" : INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 2);
  ctx.restore();
}

function drawRubberStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  label: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.19);
  ctx.globalAlpha = 0.88;
  ctx.font = `italic 400 50px ${DISPLAY_FONT}`;
  const textW = ctx.measureText(label).width;
  const w = Math.max(250, textW + 52);
  const h = 78;

  // Crisp backing scrim for readability over bright tarmac
  roundedRectPath(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.fillStyle = "rgba(255, 248, 231, 0.86)";
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = CRIMSON;
  ctx.stroke();

  roundedRectPath(ctx, -w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 7);
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = CRIMSON;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 2);
  ctx.restore();
}

function drawPostmarkStamp(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.16);
  ctx.globalAlpha = 0.9;

  // Wavy cancellation stripes extending left
  ctx.strokeStyle = CRIMSON;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const offsetY of [-24, 0, 24]) {
    ctx.beginPath();
    ctx.moveTo(-158, offsetY);
    ctx.quadraticCurveTo(-125, offsetY - 11, -92, offsetY);
    ctx.quadraticCurveTo(-60, offsetY + 11, -28, offsetY);
    ctx.stroke();
  }

  // Circular stamp disc
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 248, 231, 0.86)";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = CRIMSON;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = CRIMSON;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 18px ${BODY_FONT}`;
  ctx.fillText("LONDON · UK", 0, -20);
  ctx.font = `italic 400 26px ${DISPLAY_FONT}`;
  ctx.fillText("EXPRESS", 0, 4);
  ctx.font = `800 14px ${MONO_FONT}`;
  ctx.fillText("★ ROYAL FARE ★", 0, 28);
  ctx.restore();
}

function drawBrandPill(ctx: CanvasRenderingContext2D, rightX: number, topY: number): void {
  const pillW = 248;
  const pillH = 48;
  const x = rightX - pillW;
  const y = topY;

  ctx.save();
  // Hard ink shadow
  roundedRectPath(ctx, x, y + 4, pillW, pillH, 11);
  ctx.fillStyle = INK;
  ctx.fill();

  roundedRectPath(ctx, x, y, pillW, pillH, 11);
  ctx.fillStyle = TAXI;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Mini taxi checkerboard swatch on the left
  const sq = 8;
  const cx = x + 14;
  const cy = y + 16;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? INK : PAPER;
      ctx.fillRect(cx + c * sq, cy + r * sq, sq, sq);
    }
  }

  ctx.fillStyle = INK;
  ctx.font = `italic 400 30px ${DISPLAY_FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("TAXIWORLD", x + 48, y + pillH / 2 + 1);
  ctx.restore();
}

function drawTapePill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  kind: ShiftPhoto["kind"],
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(kind === "speedcam" ? -0.025 : 0.025);
  ctx.font = `900 22px ${BODY_FONT}`;
  const w = Math.max(250, ctx.measureText(text).width + 54);
  const h = 42;

  roundedRectPath(ctx, -w / 2, -h / 2 + 4, w, h, 8);
  ctx.fillStyle = INK;
  ctx.fill();

  roundedRectPath(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fillStyle = kind === "speedcam" ? CRIMSON : TAXI;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.fillStyle = kind === "speedcam" ? "#ffffff" : INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawGradeMedallion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  grade: LicenceGrade,
): void {
  const palette = GRADE_COLORS[grade];
  ctx.save();
  // Outer hard drop shadow
  ctx.beginPath();
  ctx.arc(cx, cy + 5, 42, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fillStyle = TAXI;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.fillStyle = palette.fg;
  ctx.font = `italic 400 44px ${DISPLAY_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(grade, cx, cy + 2);
  ctx.restore();
}

function drawStatChip(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  cy: number,
  text: string,
  bg: string,
  fg: string,
): number {
  ctx.save();
  ctx.font = `900 28px ${BODY_FONT}`;
  const w = ctx.measureText(text).width + 36;
  const h = 52;
  const x = rightX - w;
  const y = cy - h / 2;

  roundedRectPath(ctx, x, y + 4, w, h, 11);
  ctx.fillStyle = INK;
  ctx.fill();

  roundedRectPath(ctx, x, y, w, h, 11);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, cy + 1);
  ctx.restore();
  return x - 14;
}

function renderCleanMode(
  target: HTMLCanvasElement,
  photo: ShiftPhoto,
  context: ShareCardContext,
): void {
  if (target.width !== CLEAN_PHOTO_WIDTH) target.width = CLEAN_PHOTO_WIDTH;
  if (target.height !== CLEAN_PHOTO_HEIGHT) target.height = CLEAN_PHOTO_HEIGHT;
  if (typeof target.getContext !== "function") return;
  const ctx = target.getContext("2d");
  if (!ctx) return;

  drawCoverPhoto(
    ctx,
    context.sourceCanvas ?? photo.canvas,
    0,
    0,
    CLEAN_PHOTO_WIDTH,
    CLEAN_PHOTO_HEIGHT,
  );

  // Tasteful minimal corner watermark on clean mode
  const tag = "TAXIWORLD · LONDON";
  ctx.save();
  ctx.font = `800 22px ${BODY_FONT}`;
  const w = ctx.measureText(tag).width + 36;
  const h = 42;
  const x = CLEAN_PHOTO_WIDTH - w - 34;
  const y = CLEAN_PHOTO_HEIGHT - h - 28;
  roundedRectPath(ctx, x, y, w, h, 999);
  ctx.fillStyle = "rgba(22, 21, 24, 0.62)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 196, 46, 0.72)";
  ctx.stroke();

  ctx.fillStyle = PAPER;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tag, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

export function renderShareCard(
  target: HTMLCanvasElement,
  photo: ShiftPhoto,
  context: ShareCardContext = {},
  mode: ShareCardMode = "card",
): HTMLCanvasElement {
  if (mode === "clean") {
    renderCleanMode(target, photo, context);
    return target;
  }

  if (target.width !== SHARE_CARD_WIDTH) target.width = SHARE_CARD_WIDTH;
  if (target.height !== SHARE_CARD_HEIGHT) target.height = SHARE_CARD_HEIGHT;
  if (typeof target.getContext !== "function") return target;
  const ctx = target.getContext("2d");
  if (!ctx) return target;

  // 1. Archival warm cardstock base
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  // Subtle corner halftone dots
  drawHalftoneCorner(ctx, 36, 48, 22, 22);
  drawHalftoneCorner(ctx, SHARE_CARD_WIDTH - 36, SHARE_CARD_HEIGHT - 30, -22, -22);

  // 2. Top London taxi checkerboard rail
  const railH = 18;
  const cell = 18;
  for (let x = 0; x < SHARE_CARD_WIDTH; x += cell) {
    const col = Math.floor(x / cell);
    ctx.fillStyle = col % 2 === 0 ? TAXI : INK;
    ctx.fillRect(x, 0, cell, railH);
  }
  ctx.fillStyle = INK;
  ctx.fillRect(0, railH, SHARE_CARD_WIDTH, 4);

  // 3. Header metadata row
  const frameX = 48;
  const frameY = 92;
  const frameW = SHARE_CARD_WIDTH - frameX * 2;
  const frameH = 1026;

  ctx.save();
  ctx.fillStyle = SUBTLE_INK;
  ctx.font = `800 22px ${MONO_FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const camNum = String(photo.cameraId ?? 1).padStart(2, "0");
  const headerTag =
    photo.kind === "speedcam"
      ? `METROPOLITAN SPEED TRAP · CAM ${camNum}`
      : "LONDON EXPRESS · AIR MAIL POSTCARD";
  ctx.fillText(headerTag, frameX, 56);
  ctx.restore();

  drawBrandPill(ctx, SHARE_CARD_WIDTH - frameX, 32);

  // 4. Main 16:9 UI-free hero photograph
  ctx.save();
  roundedRectPath(ctx, frameX, frameY, frameW, frameH, 16);
  ctx.clip();
  drawCoverPhoto(ctx, context.sourceCanvas ?? photo.canvas, frameX, frameY, frameW, frameH);

  // Subtle edge vignette so the subject pops (softer when TrailerPostProcessor already graded)
  const vig = ctx.createRadialGradient(
    frameX + frameW / 2,
    frameY + frameH / 2,
    frameW * 0.34,
    frameX + frameW / 2,
    frameY + frameH / 2,
    frameW * 0.65,
  );
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, context.alreadyGraded ? "rgba(16, 15, 18, 0.10)" : "rgba(16, 15, 18, 0.24)");
  ctx.fillStyle = vig;
  ctx.fillRect(frameX, frameY, frameW, frameH);

  if (photo.kind === "speedcam") {
    drawViewfinderBrackets(ctx, frameX, frameY, frameW, frameH);
    drawGatsoImprint(ctx, frameX + 34, frameY + 34, photo.cameraId, photo.location ?? "LONDON");
  }
  ctx.restore();

  // Photo frame thick comic border
  roundedRectPath(ctx, frameX, frameY, frameW, frameH, 16);
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Tilted tape label bridging top edge of photo frame
  drawTapePill(
    ctx,
    SHARE_CARD_WIDTH / 2,
    frameY - 2,
    photo.kind === "speedcam" ? "★ PHOTO RADAR ★" : "★ LONDON POSTCARD ★",
    photo.kind,
  );

  // Hero badge + rubber stamp / postmark inside photo window
  const hotSpeed = photo.kind === "speedcam" && (photo.mph ?? 0) >= 95;
  drawHeroBadge(ctx, frameX + frameW - 148, frameY + 76, photo.badge, photo.kind, hotSpeed);

  if (photo.kind === "speedcam") {
    const stampLabel = (photo.mph ?? 0) >= 100 ? "100+ CLUB!" : photo.stamp;
    drawRubberStamp(ctx, frameX + frameW - 196, frameY + frameH - 84, stampLabel);
  } else {
    drawPostmarkStamp(ctx, frameX + frameW - 122, frameY + frameH - 102);
  }

  // 5. Bottom Polaroid caption strip
  const footTop = frameY + frameH + 20;
  const footCenterY = footTop + 62;

  // Right-side shift flex (grade medallion, rank, earnings)
  let rightCursor = SHARE_CARD_WIDTH - frameX;
  if (context.grade) {
    drawGradeMedallion(ctx, rightCursor - 44, footCenterY, context.grade);
    rightCursor -= 104;
  }
  if (context.rank !== undefined && (context.ranked ?? 0) > 1) {
    rightCursor = drawStatChip(
      ctx,
      rightCursor,
      footCenterY,
      `#${context.rank} LONDON`,
      context.rank === 1 ? TAXI : CREAM,
      INK,
    );
  }
  if (context.money !== undefined && context.money > 0) {
    rightCursor = drawStatChip(
      ctx,
      rightCursor,
      footCenterY,
      formatMoney(context.money),
      CASH,
      INK,
    );
  }

  // Left-side headline + verdict chip + driver/cab metadata
  const maxCopyWidth = Math.max(520, rightCursor - frameX - 24);
  const verdict =
    photo.kind === "speedcam" && photo.mph !== undefined ? speedVerdict(photo.mph) : undefined;

  ctx.save();
  let headFontSize = 62;
  ctx.font = `italic 400 ${headFontSize}px ${DISPLAY_FONT}`;
  const verdictAllowance = verdict ? 290 : 0;
  while (
    headFontSize > 34 &&
    ctx.measureText(photo.headline).width > maxCopyWidth - verdictAllowance
  ) {
    headFontSize -= 2;
    ctx.font = `italic 400 ${headFontSize}px ${DISPLAY_FONT}`;
  }
  const headY = footTop + 40;
  ctx.fillStyle = photo.kind === "speedcam" ? CRIMSON_DARK : INK;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(photo.headline, frameX, headY, maxCopyWidth - verdictAllowance);

  if (verdict) {
    const headWidth = Math.min(
      maxCopyWidth - verdictAllowance,
      ctx.measureText(photo.headline).width,
    );
    const chipX = frameX + headWidth + 24;
    ctx.save();
    ctx.translate(chipX, headY);
    ctx.rotate(-0.03);
    ctx.font = `900 20px ${BODY_FONT}`;
    const chipW = ctx.measureText(verdict.label).width + 32;
    const chipH = 38;
    roundedRectPath(ctx, 0, -chipH / 2 + 3, chipW, chipH, 8);
    ctx.fillStyle = INK;
    ctx.fill();
    roundedRectPath(ctx, 0, -chipH / 2, chipW, chipH, 8);
    ctx.fillStyle = verdict.bg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = verdict.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(verdict.label, chipW / 2, 1);
    ctx.restore();
  }

  const driver = (photo.driverName ?? context.driverName)?.trim();
  const cab = (photo.cabName ?? context.cabName)?.trim();
  const subParts = [photo.subline];
  if (driver) subParts.push(`DRIVER: ${driver.toUpperCase()}`);
  if (cab) subParts.push(cab.toUpperCase());
  const fullSubline = subParts.join(" · ");

  ctx.fillStyle = SUBTLE_INK;
  ctx.font = `800 24px ${BODY_FONT}`;
  ctx.fillText(fullSubline, frameX, footTop + 98, maxCopyWidth);
  ctx.restore();

  // Outer poster frame border
  ctx.lineWidth = 10;
  ctx.strokeStyle = INK;
  ctx.strokeRect(5, 5, SHARE_CARD_WIDTH - 10, SHARE_CARD_HEIGHT - 10);

  return target;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== "function") {
      reject(new Error("Canvas export is unavailable"));
      return;
    }
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Couldn't encode PNG image"));
    }, "image/png");
  });
}

export function canNativeSharePng(): boolean {
  if (typeof navigator === "undefined") return false;
  return typeof navigator.share === "function" && typeof File !== "undefined";
}

export function canCopyPngToClipboard(): boolean {
  if (typeof ClipboardItem === "undefined" || typeof navigator === "undefined") return false;
  return typeof navigator.clipboard?.write === "function";
}

export async function copyPhotoCardToClipboard(canvas: HTMLCanvasElement): Promise<boolean> {
  if (!canCopyPngToClipboard()) return false;
  // Pass Promise<Blob> directly inside the synchronous user gesture so Safari allows clipboard write.
  const blobPromise = canvasToPngBlob(canvas);
  const item = new ClipboardItem({ "image/png": blobPromise });
  await navigator.clipboard.write([item]);
  return true;
}

export async function downloadPhotoCard(
  canvas: HTMLCanvasElement,
  photo: ShiftPhoto,
  mode: ShareCardMode = "card",
): Promise<string> {
  const blob = await canvasToPngBlob(canvas);
  const filename = photoShareFilename(photo, mode);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return filename;
}

export async function sharePhotoCard(
  canvas: HTMLCanvasElement,
  photo: ShiftPhoto,
  context: ShareCardContext = {},
  mode: ShareCardMode = "card",
): Promise<"shared" | "cancelled" | "unsupported"> {
  if (!canNativeSharePng()) return "unsupported";
  const blob = await canvasToPngBlob(canvas);
  const filename = photoShareFilename(photo, mode);
  const file = new File([blob], filename, { type: "image/png" });
  const data: ShareData = {
    title: `Taxiworld — ${photo.headline}`,
    text: photoShareCaption(photo, context),
    files: [file],
  };
  if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
    return "unsupported";
  }
  try {
    await navigator.share(data);
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return "cancelled";
    }
    throw error;
  }
}
