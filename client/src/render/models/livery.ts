import type { Texture } from "three";
import vinylAtlas from "../../../../shared/src/vinylAtlas.json" with { type: "json" };
import type { Decal, WrapDecal } from "../../game/cabLook.ts";
import { LruCache } from "../lruCache.ts";
import { canvasTexture } from "./parts.ts";

const SIZE = 2048;
const LENGTH = 4.8;
const PX_PER_M = SIZE / LENGTH;
const SIDE_PX_PER_M = (SIZE * 0.375) / 2;
const BAND_Z = 1.0;
const SILL_TOP = 0.9;
const SIDES = [
  { bottom: SIZE, mirrored: false },
  { bottom: SIZE * 0.625, mirrored: true },
] as const;
const TOP = { top: 0, bottom: SIZE * 0.25 };
const FACE = { top: 0, bottom: SIZE * 0.125, low: 0.3, high: 1.4 };
const LIVERY_CACHE = 10;
const LIGHT_CONTRAST = "#f5f7fa";
const DARK_CONTRAST = "#15171c";
const BAND_HEIGHT = 0.16;
const FLAG = { front: 1.7, rear: 2.4, low: 0.62, high: 0.97 };
const FINISH = { front: 3.62, rear: 4.43, low: 0.62, high: 1.16, square: 0.09 };
const STARS = [
  [0.62, 1.08, 0.08],
  [1.65, 0.8, 0.16],
  [1.98, 0.6, 0.08],
  [2.18, 1.04, 0.08],
  [2.48, 0.68, 0.11],
  [2.9, 0.92, 0.16],
  [3.3, 0.66, 0.08],
  [3.48, 1.08, 0.11],
  [4.1, 1.0, 0.11],
] as const;

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0");
  const num = Number.parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [245, 247, 250];
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function shiftTone(hex: string, delta: number): string {
  const [r, g, b] = parseHex(hex);
  const toHex = (v: number) => clampChannel(v + delta).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function isLight(hex: string): boolean {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 155;
}

function contrastFor(color: string): string {
  return isLight(color) ? DARK_CONTRAST : LIGHT_CONTRAST;
}

let carbonTile: HTMLCanvasElement | undefined;

function getCarbonTile(): HTMLCanvasElement | undefined {
  if (typeof document === "undefined") return undefined;
  if (carbonTile) return carbonTile;
  const tile = document.createElement("canvas");
  tile.width = 16;
  tile.height = 16;
  const tc = tile.getContext("2d");
  if (!tc) return undefined;
  tc.fillStyle = "rgba(8, 10, 14, 0.44)";
  tc.fillRect(0, 0, 16, 16);
  const cell = 8;
  for (let py = 0; py < 16; py += cell) {
    for (let px = 0; px < 16; px += cell) {
      const diag = ((px + py) / cell) & 1;
      tc.fillStyle = diag ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.36)";
      tc.fillRect(px, py, cell * 0.72, cell * 0.46);
      tc.fillStyle = diag ? "rgba(0, 0, 0, 0.28)" : "rgba(210, 224, 244, 0.1)";
      tc.fillRect(px + cell * 0.28, py + cell * 0.46, cell * 0.72, cell * 0.54);
    }
  }
  carbonTile = tile;
  return tile;
}

type Side = (typeof SIDES)[number];
type Draw = (context: CanvasRenderingContext2D, side: Side) => void;
type Design = (color: string, paint: string) => Draw;

export interface LiveryOptions {
  carbon?: boolean;
  wrap?: WrapDecal;
}

const liveries = new LruCache<string, Texture>(LIVERY_CACHE, (texture) => texture.dispose());
const atlasListeners = new Set<() => void>();
let atlasImage: HTMLImageElement | undefined;
let atlasLoading = false;

export function onVinylAtlasLoaded(listener: () => void): () => void {
  atlasListeners.add(listener);
  return () => atlasListeners.delete(listener);
}

export function loadVinylAtlas(): HTMLImageElement | undefined {
  if (typeof Image === "undefined") return undefined;
  if (atlasImage?.complete && atlasImage.naturalWidth > 0) return atlasImage;
  if (!atlasLoading) {
    atlasLoading = true;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      atlasImage = image;
      liveries.clear();
      for (const listener of atlasListeners) listener();
    };
    image.onerror = () => {
      atlasLoading = false;
    };
    image.src = `${import.meta.env.BASE_URL}vinyls/vinyl_atlas.png`;
  }
  return undefined;
}

function paintCarbonWeave(context: CanvasRenderingContext2D): void {
  const tile = getCarbonTile();
  if (!tile) return;
  const pattern = context.createPattern(tile, "repeat");
  if (!pattern) return;
  context.save();
  context.fillStyle = pattern;
  context.fillRect(0, 0, SIZE, SIZE);
  context.restore();
}

function paintWrap(context: CanvasRenderingContext2D, wrap: WrapDecal): void {
  const atlas = loadVinylAtlas();
  if (!atlas || typeof document === "undefined") return;
  const cells = vinylAtlas.cells as Record<string, { col: number; row: number }>;
  const cell = cells[wrap.design];
  if (!cell) return;
  const cw = Math.floor(atlas.naturalWidth / vinylAtlas.cols);
  const ch = Math.floor(atlas.naturalHeight / vinylAtlas.rows);
  if (cw <= 0 || ch <= 0) return;

  const stamp = document.createElement("canvas");
  stamp.width = cw;
  stamp.height = ch;
  const sc = stamp.getContext("2d");
  if (!sc) return;
  sc.imageSmoothingEnabled = true;
  sc.imageSmoothingQuality = "high";
  sc.drawImage(atlas, cell.col * cw, cell.row * ch, cw, ch, 0, 0, cw, ch);
  sc.globalCompositeOperation = "source-in";
  sc.fillStyle = wrap.color;
  sc.fillRect(0, 0, cw, ch);

  const sideTop = y(SIDES[0], 1.24);
  const sideBottom = y(SIDES[0], 0.24);
  const sideHeight = sideBottom - sideTop;
  const marginX = SIZE * 0.045;
  const sideWidth = SIZE - marginX * 2;
  const shadow = isLight(wrap.color) ? "rgba(8, 10, 18, 0.72)" : "rgba(255, 255, 255, 0.35)";
  for (const side of SIDES) {
    const sy = y(side, 1.24);
    context.save();
    context.shadowColor = shadow;
    context.shadowBlur = SIZE * 0.005;
    if (side.mirrored) {
      context.translate(SIZE, 0);
      context.scale(-1, 1);
    }
    context.drawImage(stamp, marginX, sy, sideWidth, sideHeight);
    context.restore();
  }

  // Bonnet center vinyl flash positioned cleanly on the front hood (u = 0.05..0.35 in TOP strip)
  const hoodHeight = TOP.bottom - SIZE * 0.125;
  context.save();
  context.shadowColor = shadow;
  context.shadowBlur = SIZE * 0.004;
  context.globalAlpha = 0.9;
  context.drawImage(
    stamp,
    SIZE * 0.05,
    SIZE * 0.125 + hoodHeight * 0.08,
    SIZE * 0.3,
    hoodHeight * 0.84,
  );
  context.restore();
}

function x(side: Side, s: number): number {
  return (side.mirrored ? LENGTH - s : s) * PX_PER_M;
}

function y(side: Side, z: number): number {
  return side.bottom - z * SIDE_PX_PER_M;
}

function polygon(context: CanvasRenderingContext2D, side: Side, points: [number, number][]) {
  context.beginPath();
  points.forEach(([s, z], index) => {
    if (index === 0) context.moveTo(x(side, s), y(side, z));
    else context.lineTo(x(side, s), y(side, z));
  });
  context.closePath();
  context.fill();
}

function sill(context: CanvasRenderingContext2D, side: Side): void {
  const shade = context.createLinearGradient(0, y(side, 0.3), 0, y(side, SILL_TOP));
  shade.addColorStop(0, "rgba(0,0,0,0.28)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = shade;
  context.fillRect(0, y(side, SILL_TOP), SIZE, y(side, 0) - y(side, SILL_TOP));
}

function chequers(rows: number, square: number, color: string): Draw {
  const alt = contrastFor(color);
  return (context, side) => {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column * square < LENGTH; column++) {
        context.fillStyle = (column + row) % 2 === 0 ? color : alt;
        const s = column * square;
        const z = BAND_Z + row * square;
        polygon(context, side, [
          [s, z],
          [s + square, z],
          [s + square, z + square],
          [s, z + square],
        ]);
      }
    }
    const borderPx = Math.max(2, Math.round(SIZE * 0.002));
    context.fillStyle = color;
    context.fillRect(0, y(side, BAND_Z + rows * square) - borderPx, SIZE, borderPx);
    context.fillRect(0, y(side, BAND_Z), SIZE, borderPx);
  };
}

function rearChequers(
  context: CanvasRenderingContext2D,
  rows: number,
  square: number,
  color: string,
) {
  const alt = contrastFor(color);
  const width = SIZE * 0.5;
  const step = (square / 1.8) * width;
  const rowPx = ((square / (FACE.high - FACE.low)) * (FACE.bottom - FACE.top)) | 0;
  const base = FACE.bottom - ((BAND_Z - FACE.low) / (FACE.high - FACE.low)) * FACE.bottom;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column * step < width; column++) {
      context.fillStyle = (column + row) % 2 === 0 ? color : alt;
      context.fillRect(column * step, base - (row + 1) * rowPx, step, rowPx);
    }
  }
  const borderPx = Math.max(2, Math.round(SIZE * 0.002));
  context.fillStyle = color;
  context.fillRect(0, base - rows * rowPx - borderPx, width, borderPx);
  context.fillRect(0, base, width, borderPx);
}

function speedStripe(color: string): Draw {
  const accent = shiftTone(color, isLight(color) ? -48 : 48);
  return (context, side) => {
    context.fillStyle = color;
    polygon(context, side, [
      [0.45, 0.61],
      [0.85, 0.74],
      [4.35, 0.74],
      [4.35, 0.6],
      [0.8, 0.6],
    ]);
    context.fillStyle = accent;
    polygon(context, side, [
      [0.9, 0.77],
      [4.35, 0.77],
      [4.35, 0.755],
      [0.86, 0.755],
    ]);
    polygon(context, side, [
      [0.82, 0.585],
      [4.35, 0.585],
      [4.35, 0.57],
      [0.78, 0.57],
    ]);
  };
}

function flames(color: string): Draw {
  const tongues = [
    [0.62, 0.96, 2.38],
    [0.5, 0.81, 1.98],
    [0.41, 0.66, 1.6],
    [0.34, 0.54, 1.24],
  ] as const;
  const keyline = shiftTone(color, -68);
  const inner = shiftTone(color, isLight(color) ? -32 : 58);
  return (context, side) => {
    for (const [index, fill, pad] of [
      [0, keyline, -0.025],
      [0, color, 0],
      [1, inner, 0.055],
    ] as const) {
      context.fillStyle = fill;
      for (const [low, high, reach] of tongues) {
        const middle = (low + high) / 2;
        context.beginPath();
        context.moveTo(x(side, 0.14), y(side, low + pad));
        context.quadraticCurveTo(
          x(side, reach * 0.62 - index * 0.08),
          y(side, low - 0.055 + pad * 0.5),
          x(side, reach - pad * 3.8),
          y(side, middle),
        );
        context.quadraticCurveTo(
          x(side, reach * 0.56 - index * 0.08),
          y(side, high + 0.045 - pad * 0.5),
          x(side, 0.14),
          y(side, high - pad),
        );
        context.closePath();
        context.fill();
      }
    }
  };
}

function bolt(color: string): Draw {
  const keyline = shiftTone(color, -64);
  const sheen = shiftTone(color, isLight(color) ? -34 : 52);
  return (context, side) => {
    context.fillStyle = keyline;
    polygon(context, side, [
      [0.92, 0.89],
      [2.62, 0.89],
      [2.38, 0.74],
      [3.82, 0.76],
      [2.12, 0.47],
      [2.38, 0.62],
      [1.02, 0.64],
    ]);
    context.fillStyle = color;
    polygon(context, side, [
      [1.0, 0.86],
      [2.5, 0.86],
      [2.3, 0.72],
      [3.7, 0.74],
      [2.2, 0.5],
      [2.45, 0.64],
      [1.1, 0.66],
    ]);
    context.fillStyle = sheen;
    polygon(context, side, [
      [1.12, 0.83],
      [2.36, 0.83],
      [2.18, 0.73],
      [3.42, 0.73],
      [2.18, 0.69],
      [2.32, 0.76],
      [1.18, 0.77],
    ]);
  };
}

function raceNumber(color: string): Draw {
  const disc = contrastFor(color);
  return (context, side) => {
    const cx = x(side, 3.05);
    const cy = y(side, 0.74);
    const r = 0.28 * SIDE_PX_PER_M;
    context.fillStyle = color;
    context.beginPath();
    context.arc(cx, cy, r + Math.round(SIZE * 0.008), 0, Math.PI * 2);
    context.fill();
    context.fillStyle = disc;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = Math.max(2, Math.round(SIZE * 0.004));
    context.beginPath();
    context.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = color;
    context.font = `900 ${Math.round(0.35 * SIDE_PX_PER_M)}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("07", cx, cy + Math.round(SIZE * 0.004));
  };
}

function chevronRow(
  context: CanvasRenderingContext2D,
  [left, right]: [number, number],
  [top, bottom]: [number, number],
  pointsLeft: boolean,
): void {
  const height = bottom - top;
  const depth = height * 0.6;
  const thick = height * 0.5;
  const step = height * 1.4;
  const middle = (top + bottom) / 2;
  const sign = pointsLeft ? 1 : -1;
  for (
    let tip = pointsLeft ? left : right;
    tip >= left - step && tip <= right + step;
    tip += sign * step
  ) {
    context.beginPath();
    context.moveTo(tip, middle);
    context.lineTo(tip + sign * depth, top);
    context.lineTo(tip + sign * (depth + thick), top);
    context.lineTo(tip + sign * thick, middle);
    context.lineTo(tip + sign * (depth + thick), bottom);
    context.lineTo(tip + sign * depth, bottom);
    context.closePath();
    context.fill();
  }
}

function chevrons(context: CanvasRenderingContext2D, color: string): void {
  const faceRow = ((BAND_HEIGHT / (FACE.high - FACE.low)) * (FACE.bottom - FACE.top)) | 0;
  const faceBase = FACE.bottom - ((BAND_Z - FACE.low) / (FACE.high - FACE.low)) * FACE.bottom;
  const strips = [
    ...SIDES.map((side) => ({
      across: [0, SIZE] as [number, number],
      along: [y(side, BAND_Z + BAND_HEIGHT), y(side, BAND_Z)] as [number, number],
      pointsLeft: !side.mirrored,
    })),
    {
      across: [0, SIZE * 0.5] as [number, number],
      along: [faceBase - faceRow, faceBase] as [number, number],
      pointsLeft: true,
    },
  ];
  const alt = contrastFor(color);
  for (const { across, along, pointsLeft } of strips) {
    context.fillStyle = alt;
    context.fillRect(across[0], along[0], across[1] - across[0], along[1] - along[0]);
    context.save();
    context.beginPath();
    context.rect(across[0], along[0], across[1] - across[0], along[1] - along[0]);
    context.clip();
    context.fillStyle = color;
    chevronRow(context, across, along, pointsLeft);
    context.restore();
    const borderPx = Math.max(2, Math.round(SIZE * 0.002));
    context.fillStyle = color;
    context.fillRect(across[0], along[0] - borderPx, across[1] - across[0], borderPx);
    context.fillRect(across[0], along[1], across[1] - across[0], borderPx);
  }
}

function sweep(color: string): Draw {
  const accent = shiftTone(color, isLight(color) ? -44 : 44);
  return (context, side) => {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x(side, 1.35), y(side, 0.6));
    context.quadraticCurveTo(x(side, 3.05), y(side, 0.72), x(side, 3.56), y(side, 1.21));
    context.lineTo(x(side, 3.3), y(side, 1.72));
    context.lineTo(x(side, 3.42), y(side, 1.72));
    context.lineTo(x(side, 3.72), y(side, 1.21));
    context.quadraticCurveTo(x(side, 3.15), y(side, 0.56), x(side, 1.35), y(side, 0.6));
    context.closePath();
    context.fill();
    context.fillStyle = accent;
    context.beginPath();
    context.moveTo(x(side, 1.55), y(side, 0.52));
    context.quadraticCurveTo(x(side, 3.15), y(side, 0.62), x(side, 3.78), y(side, 1.18));
    context.lineTo(x(side, 3.84), y(side, 1.18));
    context.quadraticCurveTo(x(side, 3.2), y(side, 0.55), x(side, 1.55), y(side, 0.52));
    context.closePath();
    context.fill();
  };
}

function unionFlag(color: string): Draw {
  const diagonals = (context: CanvasRenderingContext2D) => {
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(60, 30);
    context.moveTo(60, 0);
    context.lineTo(0, 30);
  };
  const cross = (context: CanvasRenderingContext2D) => {
    context.beginPath();
    context.moveTo(30, 0);
    context.lineTo(30, 30);
    context.moveTo(0, 15);
    context.lineTo(60, 15);
  };
  const field = shiftTone(color, isLight(color) ? -110 : -55);
  const fimbriation = contrastFor(field);
  return (context, side) => {
    const left = x(side, FLAG.front);
    context.save();
    context.translate(left, y(side, FLAG.high));
    context.scale((x(side, FLAG.rear) - left) / 60, (y(side, FLAG.low) - y(side, FLAG.high)) / 30);
    context.beginPath();
    context.rect(0, 0, 60, 30);
    context.clip();
    context.fillStyle = field;
    context.fillRect(0, 0, 60, 30);
    context.strokeStyle = fimbriation;
    context.lineWidth = 6;
    diagonals(context);
    context.stroke();
    context.save();
    context.beginPath();
    for (const [[ax, ay], [bx, by]] of [
      [
        [60, 15],
        [60, 30],
      ],
      [
        [30, 30],
        [0, 30],
      ],
      [
        [0, 15],
        [0, 0],
      ],
      [
        [30, 0],
        [60, 0],
      ],
    ] as const) {
      context.moveTo(30, 15);
      context.lineTo(ax, ay);
      context.lineTo(bx, by);
      context.closePath();
    }
    context.clip();
    context.strokeStyle = color;
    context.lineWidth = 4;
    diagonals(context);
    context.stroke();
    context.restore();
    context.strokeStyle = fimbriation;
    context.lineWidth = 10;
    cross(context);
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = 6;
    cross(context);
    context.stroke();
    context.restore();
  };
}

function finishLine(color: string, paint: string): Draw {
  const { front, rear, low, high, square } = FINISH;
  return (context, side) => {
    context.fillStyle = paint;
    polygon(context, side, [
      [front, low],
      [rear, low],
      [rear, high],
      [front, high],
    ]);
    context.fillStyle = color;
    for (let row = 0; low + (row + 1) * square <= high + 1e-6; row++) {
      for (let column = row % 2; front + (column + 1) * square <= rear + 1e-6; column += 2) {
        const s = front + column * square;
        const z = low + row * square;
        polygon(context, side, [
          [s, z],
          [s + square, z],
          [s + square, z + square],
          [s, z + square],
        ]);
      }
    }
  };
}

function stars(color: string): Draw {
  const outline = shiftTone(color, -60);
  const inner = shiftTone(color, isLight(color) ? -25 : 45);
  return (context, side) => {
    for (const [s, z, radius] of STARS) {
      for (const [fill, scale] of [
        [outline, 1.15],
        [color, 1.0],
        [inner, 0.56],
      ] as const) {
        context.fillStyle = fill;
        polygon(
          context,
          side,
          Array.from({ length: 10 }, (_, point): [number, number] => {
            const reach = (point % 2 === 0 ? radius : radius * 0.42) * scale;
            const angle = Math.PI / 2 + (point * Math.PI) / 5;
            return [s + Math.cos(angle) * reach, z + Math.sin(angle) * reach];
          }),
        );
      }
    }
  };
}

function twinStripes(context: CanvasRenderingContext2D, color: string): void {
  context.fillStyle = color;
  const across = (value: number) => TOP.bottom - value * (TOP.bottom - SIZE * 0.125);
  for (const [from, to] of [
    [0.36, 0.45],
    [0.55, 0.64],
  ] as const) {
    context.fillRect(0, across(to), SIZE, across(from) - across(to));
  }
  const pinstripe = 0.012;
  for (const [from, to] of [
    [0.335, 0.335 + pinstripe],
    [0.665 - pinstripe, 0.665],
  ] as const) {
    context.fillRect(0, across(to), SIZE, across(from) - across(to));
  }
  const face = FACE.bottom;
  for (const [from, to] of [
    [0.36, 0.45],
    [0.55, 0.64],
    [0.335, 0.335 + pinstripe],
    [0.665 - pinstripe, 0.665],
  ] as const) {
    context.fillRect(from * SIZE * 0.5, 0, (to - from) * SIZE * 0.5, face);
    context.fillRect(SIZE * 0.5 + from * SIZE * 0.5, 0, (to - from) * SIZE * 0.5, face);
  }
}

const SIDE_DESIGNS: Record<
  Exclude<Decal["design"], "twin" | "checker" | "racing" | "chevron">,
  Design
> = {
  speed: speedStripe,
  flames,
  bolt,
  number: raceNumber,
  sweep,
  flag: unionFlag,
  finish: finishLine,
  stars,
};

function paintDecal(
  context: CanvasRenderingContext2D,
  { design, color }: Decal,
  paint: string,
): void {
  if (design === "twin") return twinStripes(context, color);
  if (design === "chevron") return chevrons(context, color);
  if (design === "checker" || design === "racing") {
    const [rows, square] = design === "checker" ? [2, BAND_HEIGHT / 2] : [3, 0.06];
    rearChequers(context, rows, square, color);
    for (const side of SIDES) chequers(rows, square, color)(context, side);
    return;
  }
  const draw = SIDE_DESIGNS[design](color, paint);
  for (const side of SIDES) draw(context, side);
}

export function liveryTexture(
  paint: string,
  decals: readonly Decal[],
  options: LiveryOptions = {},
): Texture {
  const wrapKey = options.wrap ? `${options.wrap.design}:${options.wrap.color}` : "";
  const key = `${paint}|${options.carbon ? "c" : ""}|${wrapKey}|${JSON.stringify(decals)}`;
  return liveries.get(key, () => {
    const texture = canvasTexture(SIZE, (context) => {
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.fillStyle = paint;
      context.fillRect(0, 0, SIZE, SIZE);
      if (options.carbon) paintCarbonWeave(context);
      for (const side of SIDES) sill(context, side);
      for (const decal of decals) paintDecal(context, decal, paint);
      if (options.wrap) paintWrap(context, options.wrap);
    });
    texture.channel = 1;
    texture.flipY = false;
    texture.anisotropy = 8;
    return texture;
  });
}
