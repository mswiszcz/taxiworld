import type { Texture } from "three";
import vinylAtlas from "../../../../shared/src/vinylAtlas.json" with { type: "json" };
import type { Decal, WrapDecal } from "../../game/cabLook.ts";
import { LruCache } from "../lruCache.ts";
import { canvasTexture } from "./parts.ts";

const SIZE = 512;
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
const HIGHLIGHT = "#ffd84a";
const LIVERY_CACHE = 24;
const ROUNDEL = "#f5f5f5";
const BAND_HEIGHT = 0.16;
const FLAG_RED = "#c8102e";
const FLAG_BLUE = "#012169";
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
  const step = 8;
  context.save();
  context.fillStyle = "rgba(8, 10, 14, 0.42)";
  context.fillRect(0, 0, SIZE, SIZE);
  for (let py = 0; py < SIZE; py += step) {
    for (let px = 0; px < SIZE; px += step) {
      const diag = ((px + py) / step) & 1;
      context.fillStyle = diag ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.34)";
      context.fillRect(px, py, step * 0.7, step * 0.45);
      context.fillStyle = diag ? "rgba(0, 0, 0, 0.25)" : "rgba(210, 224, 244, 0.08)";
      context.fillRect(px + step * 0.3, py + step * 0.45, step * 0.7, step * 0.55);
    }
  }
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
  sc.drawImage(atlas, cell.col * cw, cell.row * ch, cw, ch, 0, 0, cw, ch);
  sc.globalCompositeOperation = "source-in";
  sc.fillStyle = wrap.color;
  sc.fillRect(0, 0, cw, ch);

  const sideTop = y(SIDES[0], 1.24);
  const sideBottom = y(SIDES[0], 0.24);
  const sideHeight = sideBottom - sideTop;
  const marginX = 24;
  const sideWidth = SIZE - marginX * 2;
  for (const side of SIDES) {
    const sy = y(side, 1.24);
    context.save();
    context.shadowColor = "rgba(8, 10, 18, 0.72)";
    context.shadowBlur = 5;
    if (side.mirrored) {
      context.translate(SIZE, 0);
      context.scale(-1, 1);
    }
    context.drawImage(stamp, marginX, sy, sideWidth, sideHeight);
    context.restore();
  }

  // Bonnet / roof center vinyl flash along TOP strip
  const hoodHeight = TOP.bottom - SIZE * 0.125;
  context.save();
  context.shadowColor = "rgba(8, 10, 18, 0.65)";
  context.shadowBlur = 4;
  context.globalAlpha = 0.88;
  context.drawImage(
    stamp,
    SIZE * 0.45,
    SIZE * 0.125 + hoodHeight * 0.12,
    SIZE * 0.48,
    hoodHeight * 0.76,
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
  return (context, side) => {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column * square < LENGTH; column++) {
        context.fillStyle = (column + row) % 2 === 0 ? color : ROUNDEL;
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
  };
}

function rearChequers(
  context: CanvasRenderingContext2D,
  rows: number,
  square: number,
  color: string,
) {
  const width = SIZE * 0.5;
  const step = (square / 1.8) * width;
  const rowPx = ((square / (FACE.high - FACE.low)) * (FACE.bottom - FACE.top)) | 0;
  const base = FACE.bottom - ((BAND_Z - FACE.low) / (FACE.high - FACE.low)) * FACE.bottom;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column * step < width; column++) {
      context.fillStyle = (column + row) % 2 === 0 ? color : ROUNDEL;
      context.fillRect(column * step, base - (row + 1) * rowPx, step, rowPx);
    }
  }
}

function speedStripe(color: string): Draw {
  return (context, side) => {
    context.fillStyle = color;
    polygon(context, side, [
      [0.5, 0.62],
      [0.8, 0.72],
      [4.3, 0.72],
      [4.3, 0.6],
      [0.8, 0.6],
    ]);
  };
}

function flames(color: string): Draw {
  const tongues = [
    [0.62, 0.95, 2.3],
    [0.5, 0.8, 1.9],
    [0.42, 0.66, 1.55],
    [0.36, 0.55, 1.2],
  ] as const;
  return (context, side) => {
    for (const [index, fill] of [color, HIGHLIGHT].entries()) {
      context.fillStyle = fill;
      const inset = index * 0.06;
      for (const [low, high, reach] of tongues) {
        const middle = (low + high) / 2;
        context.beginPath();
        context.moveTo(x(side, 0.15), y(side, low + inset));
        context.quadraticCurveTo(
          x(side, reach * 0.6),
          y(side, low - 0.05),
          x(side, reach - inset * 4),
          y(side, middle),
        );
        context.quadraticCurveTo(
          x(side, reach * 0.55),
          y(side, high + 0.04),
          x(side, 0.15),
          y(side, high - inset),
        );
        context.closePath();
        context.fill();
      }
    }
  };
}

function bolt(color: string): Draw {
  return (context, side) => {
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
  };
}

function raceNumber(color: string): Draw {
  return (context, side) => {
    const cx = x(side, 3.05);
    const cy = y(side, 0.74);
    context.fillStyle = ROUNDEL;
    context.beginPath();
    context.arc(cx, cy, 0.27 * SIDE_PX_PER_M, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = color;
    context.font = `bold ${Math.round(0.36 * SIDE_PX_PER_M)}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("07", cx, cy + 1);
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
  for (const { across, along, pointsLeft } of strips) {
    context.fillStyle = ROUNDEL;
    context.fillRect(across[0], along[0], across[1] - across[0], along[1] - along[0]);
    context.save();
    context.beginPath();
    context.rect(across[0], along[0], across[1] - across[0], along[1] - along[0]);
    context.clip();
    context.fillStyle = color;
    chevronRow(context, across, along, pointsLeft);
    context.restore();
  }
}

function sweep(color: string): Draw {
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
  return (context, side) => {
    const left = x(side, FLAG.front);
    context.save();
    context.translate(left, y(side, FLAG.high));
    context.scale((x(side, FLAG.rear) - left) / 60, (y(side, FLAG.low) - y(side, FLAG.high)) / 30);
    context.beginPath();
    context.rect(0, 0, 60, 30);
    context.clip();
    context.fillStyle = FLAG_BLUE;
    context.fillRect(0, 0, 60, 30);
    context.strokeStyle = color;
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
    context.strokeStyle = FLAG_RED;
    context.lineWidth = 4;
    diagonals(context);
    context.stroke();
    context.restore();
    context.strokeStyle = color;
    context.lineWidth = 10;
    cross(context);
    context.stroke();
    context.strokeStyle = FLAG_RED;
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
  return (context, side) => {
    context.fillStyle = color;
    for (const [s, z, radius] of STARS) {
      polygon(
        context,
        side,
        Array.from({ length: 10 }, (_, point): [number, number] => {
          const reach = point % 2 === 0 ? radius : radius * 0.42;
          const angle = Math.PI / 2 + (point * Math.PI) / 5;
          return [s + Math.cos(angle) * reach, z + Math.sin(angle) * reach];
        }),
      );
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
  const face = FACE.bottom;
  for (const [from, to] of [
    [0.36, 0.45],
    [0.55, 0.64],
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
      context.fillStyle = paint;
      context.fillRect(0, 0, SIZE, SIZE);
      if (options.carbon) paintCarbonWeave(context);
      for (const side of SIDES) sill(context, side);
      for (const decal of decals) paintDecal(context, decal, paint);
      if (options.wrap) paintWrap(context, options.wrap);
    });
    texture.channel = 1;
    texture.flipY = false;
    texture.anisotropy = 4;
    return texture;
  });
}
