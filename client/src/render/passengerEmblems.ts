import { CanvasTexture, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from "three";
import { PASSENGER_KINDS, type PassengerKind } from "@taxiworld/shared";

export type EmblemKind = Exclude<PassengerKind, "regular"> | "stamp";

export const EMBLEM_KINDS: readonly EmblemKind[] = [
  ...PASSENGER_KINDS.filter(
    (kind): kind is Exclude<PassengerKind, "regular"> => kind !== "regular",
  ),
  "stamp",
];

export const EMBLEM_HEX: Record<EmblemKind, number> = {
  impatient: 0xff3b30,
  thrill: 0xff7a1a,
  nervous: 0x38bdf8,
  group: 0xa855f7,
  tourist: 0x14b8a6,
  vip: 0xffd60a,
  stamp: 0xffffff,
};

const SIZE = 128;
const GLYPH_RADIUS = 0.6 * (SIZE / 2);
const RIM = "#1b1b1b";
const RIM_WIDTH = 0.06 * SIZE;
const WHITE = "#ffffff";

export function emblemFor(passenger: PassengerKind): EmblemKind | undefined {
  return passenger !== "regular" && Object.hasOwn(EMBLEM_HEX, passenger) ? passenger : undefined;
}

type Glyph = (context: CanvasRenderingContext2D, color: string) => void;

function stopwatch(context: CanvasRenderingContext2D): void {
  context.lineCap = "round";
  context.strokeStyle = WHITE;
  context.fillStyle = WHITE;
  context.lineWidth = 0.16;
  context.beginPath();
  context.arc(0, 0.1, 0.72, 0, Math.PI * 2);
  context.stroke();
  context.fillRect(-0.12, -0.95, 0.24, 0.22);
  context.lineWidth = 0.14;
  context.beginPath();
  context.moveTo(0, 0.1);
  context.lineTo(0.476, -0.175);
  context.stroke();
}

function bolt(context: CanvasRenderingContext2D): void {
  context.fillStyle = WHITE;
  context.beginPath();
  context.moveTo(0.25, -1);
  context.lineTo(-0.5, 0.1);
  context.lineTo(-0.02, 0.1);
  context.lineTo(-0.25, 1);
  context.lineTo(0.5, -0.15);
  context.lineTo(0.02, -0.15);
  context.closePath();
  context.fill();
}

function heart(context: CanvasRenderingContext2D): void {
  context.fillStyle = WHITE;
  context.beginPath();
  context.moveTo(0, 0.85);
  context.bezierCurveTo(-1.1, 0.2, -0.6, -0.9, 0, -0.35);
  context.bezierCurveTo(0.6, -0.9, 1.1, 0.2, 0, 0.85);
  context.fill();
}

function silhouette(
  context: CanvasRenderingContext2D,
  x: number,
  headY: number,
  outline: string,
): void {
  context.fillStyle = WHITE;
  context.strokeStyle = outline;
  context.lineWidth = 0.1;
  context.beginPath();
  context.arc(x, headY, 0.27, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.beginPath();
  context.ellipse(x, headY + 0.85, 0.5, 0.5, 0, Math.PI, Math.PI * 2);
  context.closePath();
  context.fill();
  context.stroke();
}

function crowd(context: CanvasRenderingContext2D, color: string): void {
  silhouette(context, -0.52, -0.32, color);
  silhouette(context, 0.52, -0.32, color);
  silhouette(context, 0, -0.1, color);
}

function camera(context: CanvasRenderingContext2D, color: string): void {
  context.fillStyle = WHITE;
  context.beginPath();
  context.roundRect(-0.85, -0.45, 1.7, 1.1, 0.18);
  context.fill();
  context.fillRect(-0.35, -0.7, 0.4, 0.28);
  context.fillStyle = color;
  context.beginPath();
  context.arc(0, 0.1, 0.36, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = WHITE;
  context.beginPath();
  context.arc(0, 0.1, 0.22, 0, Math.PI * 2);
  context.fill();
}

function crown(context: CanvasRenderingContext2D): void {
  context.fillStyle = WHITE;
  context.beginPath();
  context.moveTo(-0.8, 0.35);
  context.lineTo(-0.9, -0.6);
  context.lineTo(-0.4, -0.05);
  context.lineTo(0, -0.75);
  context.lineTo(0.4, -0.05);
  context.lineTo(0.9, -0.6);
  context.lineTo(0.8, 0.35);
  context.closePath();
  context.fill();
  context.fillRect(-0.8, 0.35, 1.6, 0.28);
}

function postmark(context: CanvasRenderingContext2D): void {
  const red = "#c4121f";
  context.strokeStyle = red;
  context.lineCap = "round";
  context.lineWidth = 0.32;
  context.beginPath();
  context.arc(0, 0, 1.24, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 0.16;
  context.beginPath();
  context.arc(0, 0, 0.84, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 0.16;
  for (const y of [-0.3, 0, 0.3]) {
    context.beginPath();
    context.moveTo(-0.5, y);
    context.bezierCurveTo(-0.18, y - 0.16, 0.18, y + 0.16, 0.5, y);
    context.stroke();
  }
}

const GLYPHS: Record<EmblemKind, Glyph> = {
  impatient: stopwatch,
  thrill: bolt,
  nervous: heart,
  group: crowd,
  tourist: camera,
  vip: crown,
  stamp: postmark,
};

export function emblemTexture(kind: EmblemKind): CanvasTexture {
  const element = document.createElement("canvas");
  element.width = SIZE;
  element.height = SIZE;
  const context = element.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");

  const color = `#${EMBLEM_HEX[kind].toString(16).padStart(6, "0")}`;
  const centre = SIZE / 2;
  context.beginPath();
  context.arc(centre, centre, centre, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
  context.beginPath();
  context.arc(centre, centre, centre - RIM_WIDTH / 2, 0, Math.PI * 2);
  context.strokeStyle = RIM;
  context.lineWidth = RIM_WIDTH;
  context.stroke();

  context.save();
  context.translate(centre, centre);
  context.scale(GLYPH_RADIUS, GLYPH_RADIUS);
  GLYPHS[kind](context, color);
  context.restore();

  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function emblemGeometry(): BufferGeometry {
  return new PlaneGeometry(1.5, 1.5);
}

const cachedEmblems = new Map<EmblemKind, CanvasTexture>();

export function cachedEmblemTexture(kind: EmblemKind): CanvasTexture {
  let texture = cachedEmblems.get(kind);
  if (!texture) {
    texture = emblemTexture(kind);
    cachedEmblems.set(kind, texture);
  }
  return texture;
}
