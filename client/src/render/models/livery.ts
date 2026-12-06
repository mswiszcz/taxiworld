import type { Texture } from "three";
import type { Decal } from "../../game/cabLook.ts";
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

type Side = (typeof SIDES)[number];
type Draw = (context: CanvasRenderingContext2D, side: Side) => void;

const liveries = new LruCache<string, Texture>(LIVERY_CACHE, (texture) => texture.dispose());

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

function paintDecal(context: CanvasRenderingContext2D, { design, color }: Decal): void {
  if (design === "twin") return twinStripes(context, color);
  if (design === "checker" || design === "racing") {
    const [rows, square] = design === "checker" ? [2, 0.08] : [3, 0.06];
    rearChequers(context, rows, square, color);
    for (const side of SIDES) chequers(rows, square, color)(context, side);
    return;
  }
  const draw = { speed: speedStripe, flames, bolt, number: raceNumber }[design](color);
  for (const side of SIDES) draw(context, side);
}

export function liveryTexture(paint: string, decals: readonly Decal[]): Texture {
  return liveries.get(`${paint}|${JSON.stringify(decals)}`, () => {
    const texture = canvasTexture(SIZE, (context) => {
      context.fillStyle = paint;
      context.fillRect(0, 0, SIZE, SIZE);
      for (const side of SIDES) sill(context, side);
      for (const decal of decals) paintDecal(context, decal);
    });
    texture.channel = 1;
    texture.flipY = false;
    texture.anisotropy = 4;
    return texture;
  });
}
