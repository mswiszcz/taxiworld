import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import {
  DECALS,
  DECAL_ATLAS_SIZE,
  DECAL_GRID,
  type DecalKind,
} from "../../client/src/render/decalLayout.ts";

type Rgb = readonly [number, number, number];
type Ink = (x: number, y: number) => Rgb | undefined;

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const PNG_PATH = join(REPO, "tools/art/source/decals_atlas.png");
const KTX2_PATH = join(REPO, "client/public/textures", `decals_atlas-${DECAL_ATLAS_SIZE}.ktx2`);
const SAMPLES = 4;

const WHITE: Rgb = [255, 255, 255];
const IRON: Rgb = [58, 58, 64];
const IRON_LIGHT: Rgb = [104, 104, 110];
const SLOT: Rgb = [26, 26, 30];
const PAD: Rgb = [176, 72, 62];
const DOME: Rgb = [222, 128, 106];

const inBox = (x: number, y: number, cx: number, cy: number, hw: number, hh: number) =>
  Math.abs(x - cx) <= hw && Math.abs(y - cy) <= hh;

function distanceToSegment(x: number, y: number, [ax, ay]: Rgb2, [bx, by]: Rgb2): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

type Rgb2 = readonly [number, number];

function inHead(x: number, y: number, [bx, by]: Rgb2, [ax, ay]: Rgb2, half: number): boolean {
  const length = Math.hypot(ax - bx, ay - by);
  const ux = (ax - bx) / length;
  const uy = (ay - by) / length;
  const along = (x - bx) * ux + (y - by) * uy;
  const across = Math.abs(-(x - bx) * uy + (y - by) * ux);
  return along >= 0 && along <= length && across <= (half * (length - along)) / length;
}

const arrow: Ink = (x, y) =>
  inBox(x, y, 0, -0.6, 0.12, 0.8) || inHead(x, y, [0, 0.2], [0, 1.4], 0.5) ? WHITE : undefined;

const arrowTurn: Ink = (x, y) =>
  distanceToSegment(x, y, [0.35, -1.4], [0.35, 0]) < 0.16 ||
  distanceToSegment(x, y, [0.35, 0], [-0.25, 0.7]) < 0.16 ||
  inHead(x, y, [-0.18, 0.62], [-0.78, 1.3], 0.5)
    ? WHITE
    : undefined;

const manhole: Ink = (x, y) => {
  const radius = Math.hypot(x, y);
  if (radius > 0.38) return undefined;
  if (radius > 0.32) return IRON_LIGHT;
  return Math.abs(x % 0.16) < 0.03 || Math.abs(y % 0.16) < 0.03 ? IRON_LIGHT : IRON;
};

const gully: Ink = (x, y) => {
  if (!inBox(x, y, 0, 0, 0.19, 0.29)) return undefined;
  const slot = inBox(x, y, 0, 0, 0.13, 0.23) && Math.abs(((y + 0.23) % 0.092) - 0.046) < 0.026;
  return slot ? SLOT : IRON_LIGHT;
};

const tactile: Ink = (x, y) => {
  if (!inBox(x, y, 0, 0, 0.59, 0.29)) return undefined;
  const dome = Math.hypot(((x + 0.59) % 0.1) - 0.05, ((y + 0.29) % 0.1) - 0.05) < 0.03;
  return dome ? DOME : PAD;
};

const triangle = (t: number) => Math.abs((((t % 1) + 1) % 1) - 0.5) * 4 - 1;

const zigzag: Ink = (x, y) => (Math.abs(x - 0.2 * triangle(y)) < 0.14 ? WHITE : undefined);

const hatch: Ink = (x, y) => ((((x + y) % 1) + 1) % 1 < 0.42 ? WHITE : undefined);

const GLYPHS: Record<string, readonly string[]> = {
  L: ["X....", "X....", "X....", "X....", "X....", "X....", "XXXXX"],
  O: [".XXX.", "X...X", "X...X", "X...X", "X...X", "X...X", ".XXX."],
  K: ["X...X", "X..X.", "X.X..", "XX...", "X.X..", "X..X.", "X...X"],
  R: ["XXXX.", "X...X", "X...X", "XXXX.", "X.X..", "X..X.", "X...X"],
  I: ["XXXXX", "..X..", "..X..", "..X..", "..X..", "..X..", "XXXXX"],
  G: [".XXX.", "X...X", "X....", "X.XXX", "X...X", "X...X", ".XXXX"],
  H: ["X...X", "X...X", "X...X", "XXXXX", "X...X", "X...X", "X...X"],
  T: ["XXXXX", "..X..", "..X..", "..X..", "..X..", "..X..", "..X.."],
  E: ["XXXXX", "X....", "X....", "XXXX.", "X....", "X....", "XXXXX"],
  F: ["XXXXX", "X....", "X....", "XXXX.", "X....", "X....", "X...."],
  ">": ["..X..", "...X.", "....X", "XXXXX", "....X", "...X.", "..X.."],
  "<": ["..X..", ".X...", "X....", "XXXXX", "X....", ".X...", "..X.."],
};
const PITCH = 0.25;
const GLYPH_WIDTH = 0.2;
const GLYPH_HEIGHT = 0.6;

const lettering =
  (text: string): Ink =>
  (x, y) => {
    const slot = Math.floor((x + (text.length * PITCH) / 2) / PITCH);
    const glyph = GLYPHS[text[slot] ?? " "];
    if (!glyph) return undefined;
    const gx = (x + (text.length * PITCH) / 2) / PITCH - slot - (1 - GLYPH_WIDTH / PITCH) / 2;
    const column = Math.floor((gx * PITCH * 5) / GLYPH_WIDTH);
    const row = Math.floor((GLYPH_HEIGHT / 2 - y) * (7 / GLYPH_HEIGHT));
    return glyph[row]?.[column] === "X" ? WHITE : undefined;
  };

const INKS: Record<DecalKind, Ink> = {
  solid: () => WHITE,
  arrow,
  arrowTurn,
  manhole,
  gully,
  tactile,
  zigzag,
  hatch,
  lookRight: lettering("LOOK RIGHT >"),
  lookLeft: lettering("< LOOK LEFT"),
};

interface Texel {
  rgb: Rgb;
  coverage: number;
}

function sample(kind: DecalKind, px: number, py: number, pixelsX: number, pixelsY: number): Texel {
  const { width, height } = DECALS[kind];
  const sum = [0, 0, 0];
  let hits = 0;
  for (let sy = 0; sy < SAMPLES; sy++) {
    for (let sx = 0; sx < SAMPLES; sx++) {
      const x = ((px + (sx + 0.5) / SAMPLES) / pixelsX - 0.5) * width;
      const y = (0.5 - (py + (sy + 0.5) / SAMPLES) / pixelsY) * height;
      const ink = INKS[kind](x, y);
      if (!ink) continue;
      hits++;
      for (let c = 0; c < 3; c++) sum[c]! += ink[c]!;
    }
  }
  const rgb: Rgb = hits > 0 ? [sum[0]! / hits, sum[1]! / hits, sum[2]! / hits] : WHITE;
  return { rgb, coverage: hits / (SAMPLES * SAMPLES) };
}

function nearestOpaque(texels: readonly Texel[], pixelsX: number, at: number): Rgb {
  const x = at % pixelsX;
  const y = Math.floor(at / pixelsX);
  let best: Rgb = WHITE;
  let bestDistance = Infinity;
  texels.forEach((texel, i) => {
    if (texel.coverage === 0) return;
    const distance = ((i % pixelsX) - x) ** 2 + (Math.floor(i / pixelsX) - y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = texel.rgb;
    }
  });
  return best;
}

function paint(atlas: PNG, kind: DecalKind): void {
  const { col, row, cols, rows } = DECALS[kind];
  const cell = DECAL_ATLAS_SIZE / DECAL_GRID;
  const pixelsX = cols * cell;
  const pixelsY = rows * cell;
  const texels = Array.from({ length: pixelsX * pixelsY }, (_, i) =>
    sample(kind, i % pixelsX, Math.floor(i / pixelsX), pixelsX, pixelsY),
  );
  texels.forEach((texel, i) => {
    const rgb = texel.coverage > 0 ? texel.rgb : nearestOpaque(texels, pixelsX, i);
    const px = i % pixelsX;
    const py = Math.floor(i / pixelsX);
    const at = ((row * cell + py) * DECAL_ATLAS_SIZE + col * cell + px) * 4;
    rgb.forEach((channel, c) => (atlas.data[at + c] = Math.round(channel)));
    atlas.data[at + 3] = Math.round(texel.coverage * 255);
  });
}

const atlas = new PNG({ width: DECAL_ATLAS_SIZE, height: DECAL_ATLAS_SIZE });
for (const kind of Object.keys(DECALS) as DecalKind[]) paint(atlas, kind);
mkdirSync(dirname(PNG_PATH), { recursive: true });
writeFileSync(PNG_PATH, PNG.sync.write(atlas));
execFileSync(join(REPO, "tools/art/ktx2.sh"), ["color", PNG_PATH, KTX2_PATH]);
console.log(`wrote ${PNG_PATH} and ${KTX2_PATH}`);
