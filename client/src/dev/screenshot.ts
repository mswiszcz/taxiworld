import type { DevBridge } from "./devBridge.ts";
import {
  buildPositionReport,
  formatOverlayLines,
  screenshotFilename,
  type PositionReport,
} from "./positionInfo.ts";

const FONT_STACK = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
const LINE_COLORS = ["#ffffff", "#ffe082", "#b8e3ff"] as const;

export function drawCoordinateOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lines: readonly string[],
): void {
  if (lines.length === 0) return;
  const baseSize = Math.max(12, Math.min(20, Math.round(width / 82)));
  const padX = Math.max(12, Math.round(baseSize * 0.9));
  const padY = Math.max(8, Math.round(baseSize * 0.55));
  const lineHeight = Math.round(baseSize * 1.42);
  const bannerHeight = padY * 2 + lineHeight * lines.length;
  const top = Math.max(0, height - bannerHeight);

  ctx.save();
  ctx.fillStyle = "rgba(14, 10, 32, 0.86)";
  ctx.fillRect(0, top, width, bannerHeight);
  ctx.fillStyle = "#ffc21a";
  ctx.fillRect(0, top, width, 2);

  ctx.textBaseline = "top";
  const maxWidth = Math.max(60, width - padX * 2);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    let size = baseSize;
    ctx.font = `600 ${size}px ${FONT_STACK}`;
    while (size > 9 && ctx.measureText(line).width > maxWidth) {
      size -= 1;
      ctx.font = `600 ${size}px ${FONT_STACK}`;
    }
    ctx.fillStyle = LINE_COLORS[Math.min(i, LINE_COLORS.length - 1)]!;
    const y = top + padY + i * lineHeight + Math.round((baseSize - size) * 0.4);
    ctx.fillText(line, padX, y);
  }
  ctx.restore();
}

export async function captureAnnotatedCanvas(
  bridge: DevBridge,
  options: { overlay?: boolean; originUrl?: string } = {},
): Promise<{ canvas: HTMLCanvasElement; filename: string; report: PositionReport }> {
  const { canvas, handle } = await bridge.requestFrameCapture();
  const report = buildPositionReport({
    kind: handle.kind,
    camera: handle.camera,
    profile: handle.profile,
    wireframe: bridge.wireframe.enabled,
    city: handle.city,
    surfaceHeight: handle.surfaceHeight,
    cab: handle.cab?.(),
    originUrl: options.originUrl,
  });
  if (options.overlay !== false) {
    const ctx = canvas.getContext("2d");
    if (ctx) drawCoordinateOverlay(ctx, canvas.width, canvas.height, formatOverlayLines(report));
  }
  return { canvas, filename: screenshotFilename(report), report };
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Couldn't encode PNG screenshot"));
    }, "image/png");
  });
}

export async function downloadScreenshot(
  bridge: DevBridge,
  options: { overlay?: boolean; originUrl?: string } = {},
): Promise<{ filename: string; width: number; height: number; report: PositionReport }> {
  const { canvas, filename, report } = await captureAnnotatedCanvas(bridge, options);
  const blob = await canvasToPngBlob(canvas);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename, width: canvas.width, height: canvas.height, report };
}

export async function copyScreenshot(
  bridge: DevBridge,
  options: { overlay?: boolean; originUrl?: string } = {},
): Promise<{ width: number; height: number; report: PositionReport }> {
  if (typeof ClipboardItem === "undefined" || typeof navigator.clipboard?.write !== "function") {
    throw new Error("Image clipboard copy is unavailable in this browser");
  }
  const capturePromise = captureAnnotatedCanvas(bridge, options);
  const blobPromise = capturePromise.then(({ canvas }) => canvasToPngBlob(canvas));
  const item = new ClipboardItem({ "image/png": blobPromise });
  await navigator.clipboard.write([item]);
  const { canvas, report } = await capturePromise;
  return { width: canvas.width, height: canvas.height, report };
}
