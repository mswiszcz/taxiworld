import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { CROWD_FACES } from "../../client/src/render/models/crowdFaces.ts";
import { ATLAS_FILL, type AtlasCell } from "./atlasCells.ts";
import type { Image } from "./imageDiff.ts";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const ATLAS_PNG = "tools/art/source/crowd_atlas.png";
const KTX2_SIZES = [1024, 512] as const;
const SAMPLES = 4;
const STROKE = 1.5;

type Rgb = readonly [number, number, number];
type Shape = (u: number, v: number) => boolean;

const INK: Rgb = [28, 20, 20];
const SCLERA: Rgb = [250, 248, 244];
const LIPS: Rgb = [120, 44, 50];
const LENS: Rgb = [34, 34, 46];
const BEARD: Rgb = [58, 40, 34];

const EYE_LINE = CROWD_FACES.eyeLine;
const BOLD = 1.8;
const BROW_LINE = 0.42;
const MOUTH_LINE = 0.8;

type Eyes = "dot" | "tall" | "happy" | "sleepy" | "wide" | "wink" | "hidden";
type Brows = "none" | "flat" | "arched" | "angry" | "worried" | "thick";
type Mouth = "smile" | "grin" | "flat" | "open" | "smirk" | "small";
type Extra = "round glasses" | "square glasses" | "sunglasses";

interface Face {
  eyes: Eyes;
  spacing: number;
  brows: Brows;
  mouth: Mouth;
  extras?: readonly Extra[];
}

export const FACES: readonly Face[] = [
  { eyes: "dot", spacing: 0.18, brows: "flat", mouth: "smile" },
  { eyes: "tall", spacing: 0.2, brows: "arched", mouth: "grin" },
  { eyes: "happy", spacing: 0.19, brows: "arched", mouth: "open" },
  { eyes: "sleepy", spacing: 0.17, brows: "flat", mouth: "flat" },
  { eyes: "wide", spacing: 0.21, brows: "worried", mouth: "small" },
  { eyes: "dot", spacing: 0.21, brows: "angry", mouth: "flat", extras: ["square glasses"] },
  { eyes: "tall", spacing: 0.17, brows: "thick", mouth: "smirk" },
  { eyes: "tall", spacing: 0.19, brows: "none", mouth: "open" },
  { eyes: "happy", spacing: 0.2, brows: "none", mouth: "smile" },
  { eyes: "hidden", spacing: 0.19, brows: "flat", mouth: "grin", extras: ["sunglasses"] },
  { eyes: "wink", spacing: 0.19, brows: "arched", mouth: "smirk" },
  { eyes: "tall", spacing: 0.2, brows: "arched", mouth: "small", extras: ["round glasses"] },
  { eyes: "dot", spacing: 0.17, brows: "thick", mouth: "open" },
  { eyes: "sleepy", spacing: 0.2, brows: "flat", mouth: "small" },
  { eyes: "wide", spacing: 0.19, brows: "angry", mouth: "grin" },
  { eyes: "dot", spacing: 0.2, brows: "arched", mouth: "smile", extras: ["round glasses"] },
];

type FacialHair = "moustache" | "beard" | "goatee";
export const FACIAL_HAIR: readonly FacialHair[] = ["moustache", "beard", "goatee"];

const ellipse =
  (cu: number, cv: number, ru: number, rv: number): Shape =>
  (u, v) =>
    ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 <= 1;

const ring =
  (cu: number, cv: number, ru: number, rv: number, width: number): Shape =>
  (u, v) =>
    ellipse(cu, cv, ru, rv)(u, v) && !ellipse(cu, cv, ru - width, rv - width)(u, v);

const box =
  (u0: number, v0: number, u1: number, v1: number): Shape =>
  (u, v) =>
    u >= u0 && u <= u1 && v >= v0 && v <= v1;

function segment(u0: number, v0: number, u1: number, v1: number, radius: number): Shape {
  const du = u1 - u0;
  const dv = v1 - v0;
  const length = du * du + dv * dv;
  return (u, v) => {
    const t = Math.max(0, Math.min(1, ((u - u0) * du + (v - v0) * dv) / length));
    return (u - u0 - t * du) ** 2 + (v - v0 - t * dv) ** 2 <= (radius * STROKE) ** 2;
  };
}

function arc(
  cu: number,
  cv: number,
  ru: number,
  rv: number,
  from: number,
  to: number,
  radius: number,
) {
  const steps = 10;
  const points = Array.from({ length: steps + 1 }, (_, k) => {
    const angle = from + ((to - from) * k) / steps;
    return [cu + ru * Math.cos(angle), cv + rv * Math.sin(angle)] as const;
  });
  return union(
    ...points.slice(1).map(([u, v], k) => segment(points[k]![0], points[k]![1], u, v, radius)),
  );
}

const union =
  (...shapes: Shape[]): Shape =>
  (u, v) =>
    shapes.some((shape) => shape(u, v));

const mirrored =
  (make: (side: number) => Shape): Shape =>
  (u, v) =>
    make(-1)(u, v) || make(1)(u, v);

function sclera(face: Face): Shape {
  const at = (side: number) => 0.5 + side * face.spacing;
  switch (face.eyes) {
    case "dot":
    case "wide":
      return mirrored((side) => ellipse(at(side), EYE_LINE, 0.115, 0.125));
    case "tall":
      return mirrored((side) => ellipse(at(side), EYE_LINE, 0.1, 0.145));
    case "wink":
      return ellipse(at(-1), EYE_LINE, 0.115, 0.125);
    default:
      return () => false;
  }
}

function eyes(face: Face): Shape {
  const at = (side: number) => 0.5 + side * face.spacing;
  switch (face.eyes) {
    case "dot":
      return mirrored((side) => ellipse(at(side) + 0.01, EYE_LINE + 0.01, 0.075, 0.09));
    case "tall":
      return mirrored((side) => ellipse(at(side) + 0.01, EYE_LINE + 0.01, 0.065, 0.115));
    case "wide":
      return mirrored((side) =>
        union(ring(at(side), EYE_LINE, 0.1, 0.11, 0.025), ellipse(at(side), EYE_LINE, 0.045, 0.05)),
      );
    case "happy":
      return mirrored((side) =>
        arc(at(side), EYE_LINE + 0.04, 0.08, 0.08, Math.PI, 2 * Math.PI, 0.025),
      );
    case "sleepy":
      return mirrored((side) =>
        union(
          segment(at(side) - 0.085, EYE_LINE, at(side) + 0.085, EYE_LINE, 0.025),
          (u, v) => v >= EYE_LINE && ellipse(at(side), EYE_LINE, 0.07, 0.06)(u, v),
        ),
      );
    case "wink":
      return union(
        ellipse(at(-1) + 0.01, EYE_LINE + 0.01, 0.075, 0.09),
        arc(at(1), EYE_LINE + 0.04, 0.08, 0.07, Math.PI, 2 * Math.PI, 0.025),
      );
    case "hidden":
      return () => false;
  }
}

function brows(face: Face): Shape {
  const at = (side: number) => 0.5 + side * face.spacing;
  const tilt = (side: number, inner: number, outer: number, radius: number) =>
    segment(
      at(side) - side * 0.08,
      BROW_LINE + inner,
      at(side) + side * 0.08,
      BROW_LINE + outer,
      radius,
    );
  switch (face.brows) {
    case "none":
      return () => false;
    case "flat":
      return mirrored((side) => tilt(side, 0, 0, 0.022));
    case "arched":
      return mirrored((side) =>
        arc(at(side), BROW_LINE + 0.04, 0.085, 0.06, 1.15 * Math.PI, 1.85 * Math.PI, 0.022),
      );
    case "angry":
      return mirrored((side) => tilt(side, 0.04, -0.03, 0.026));
    case "worried":
      return mirrored((side) => tilt(side, -0.035, 0.03, 0.022));
    case "thick":
      return mirrored((side) => tilt(side, 0.005, -0.005, 0.038));
  }
}

function mouth(face: Face, weight = 1): Shape {
  switch (face.mouth) {
    case "smile":
      return arc(
        0.5,
        MOUTH_LINE - 0.06,
        0.13,
        0.08,
        0.15 * Math.PI,
        0.85 * Math.PI,
        0.026 * weight,
      );
    case "grin":
      return (u, v) => v >= MOUTH_LINE - 0.04 && ellipse(0.5, MOUTH_LINE - 0.04, 0.15, 0.1)(u, v);
    case "flat":
      return segment(0.41, MOUTH_LINE, 0.59, MOUTH_LINE, 0.024 * weight);
    case "open":
      return ellipse(0.5, MOUTH_LINE, 0.065 * Math.sqrt(weight), 0.075 * Math.sqrt(weight));
    case "smirk":
      return union(
        segment(0.4, MOUTH_LINE + 0.01, 0.53, MOUTH_LINE + 0.01, 0.024 * weight),
        segment(0.53, MOUTH_LINE + 0.01, 0.61, MOUTH_LINE - 0.04, 0.024 * weight),
      );
    case "small":
      return arc(0.5, MOUTH_LINE - 0.03, 0.06, 0.04, 0.2 * Math.PI, 0.8 * Math.PI, 0.024 * weight);
  }
}

function boldEyes(face: Face): Shape {
  const at = (side: number) => 0.5 + side * face.spacing;
  const dot = (side: number) => ellipse(at(side), EYE_LINE, 0.1, 0.125);
  const shut = (side: number) =>
    arc(at(side), EYE_LINE + 0.04, 0.08, 0.08, Math.PI, 2 * Math.PI, 0.025 * BOLD);
  switch (face.eyes) {
    case "dot":
    case "tall":
    case "wide":
      return mirrored(dot);
    case "happy":
      return mirrored(shut);
    case "sleepy":
      return mirrored((side) => (u, v) => v >= EYE_LINE - 0.02 && dot(side)(u, v));
    case "wink":
      return union(dot(-1), shut(1));
    case "hidden":
      return () => false;
  }
}

function extra(face: Face, kind: Extra): [Shape, Rgb, number] {
  const at = (side: number) => 0.5 + side * face.spacing;
  const bridge = segment(at(-1) + 0.09, EYE_LINE - 0.01, at(1) - 0.09, EYE_LINE - 0.01, 0.026);
  switch (kind) {
    case "round glasses":
      return [
        union(
          mirrored((side) => ring(at(side), EYE_LINE, 0.12, 0.11, 0.035)),
          bridge,
        ),
        INK,
        1,
      ];
    case "square glasses":
      return [
        union(
          mirrored(
            (side) => (u, v) =>
              box(at(side) - 0.12, EYE_LINE - 0.1, at(side) + 0.12, EYE_LINE + 0.09)(u, v) &&
              !box(at(side) - 0.085, EYE_LINE - 0.065, at(side) + 0.085, EYE_LINE + 0.055)(u, v),
          ),
          bridge,
        ),
        INK,
        1,
      ];
    case "sunglasses":
      return [
        union(
          mirrored((side) => ellipse(at(side), EYE_LINE, 0.12, 0.09)),
          bridge,
        ),
        LENS,
        1,
      ];
  }
}

function facialHair(kind: FacialHair): [Shape, Rgb, number] {
  const moustache = union(
    ellipse(0.42, MOUTH_LINE - 0.08, 0.1, 0.05),
    ellipse(0.58, MOUTH_LINE - 0.08, 0.1, 0.05),
  );
  switch (kind) {
    case "moustache":
      return [moustache, BEARD, 1];
    case "beard":
      return [
        union(
          moustache,
          (u, v) =>
            v >= MOUTH_LINE - 0.1 &&
            ellipse(0.5, MOUTH_LINE - 0.12, 0.36, 0.32)(u, v) &&
            !ellipse(0.5, MOUTH_LINE + 0.01, 0.085, 0.045)(u, v),
        ),
        BEARD,
        1,
      ];
    case "goatee":
      return [union(moustache, ellipse(0.5, MOUTH_LINE + 0.1, 0.07, 0.08)), BEARD, 1];
  }
}

export function faceLayers(face: Face): [Shape, Rgb, number][] {
  return [
    [sclera(face), SCLERA, 1],
    [eyes(face), INK, 1],
    [brows(face), INK, 1],
    [mouth(face), LIPS, 1],
    ...(face.extras ?? []).map((kind) => extra(face, kind)),
  ];
}

export function boldLayers(face: Face): [Shape, Rgb, number][] {
  return [
    [boldEyes(face), INK, 1],
    [mouth(face, BOLD), LIPS, 1],
    ...(face.extras ?? []).filter((kind) => kind === "sunglasses").map((kind) => extra(face, kind)),
  ];
}

export function faceCells(): AtlasCell[] {
  const { cell, faces, facialHair: hairs, faceRow, boldRow, hairRow } = CROWD_FACES;
  const row = (y: number, count: number) =>
    Array.from({ length: count }, (_, k) => ({ x: k * cell, y, side: cell }));
  return [...row(faceRow, faces), ...row(boldRow, faces), ...row(hairRow, hairs)];
}

function paint(image: Image, cell: AtlasCell, [shape, colour, alpha]: [Shape, Rgb, number]): void {
  for (let row = 0; row < cell.side; row++) {
    for (let column = 0; column < cell.side; column++) {
      let inside = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const u = (column + (sx + 0.5) / SAMPLES) / cell.side;
          const v = (row + (sy + 0.5) / SAMPLES) / cell.side;
          if (shape(u, v)) inside++;
        }
      }
      const cover = (alpha * inside) / SAMPLES ** 2;
      if (cover === 0) continue;
      const at = ((cell.y + row) * image.width + cell.x + column) * 4;
      for (let channel = 0; channel < 3; channel++) {
        image.data[at + channel] = Math.round(
          image.data[at + channel]! * (1 - cover) + colour[channel]! * cover,
        );
      }
    }
  }
}

export function drawFaces(image: Image): void {
  const { neutral, faceRow, bandEnd } = CROWD_FACES;
  for (let row = faceRow; row < bandEnd; row++) {
    for (let column = 0; column < image.width; column++) {
      const at = (row * image.width + column) * 4;
      image.data.fill(neutral, at, at + 3);
    }
  }
  const cells = faceCells();
  FACES.forEach((face, k) => {
    for (const layer of faceLayers(face)) paint(image, cells[k]!, layer);
    for (const layer of boldLayers(face)) paint(image, cells[FACES.length + k]!, layer);
  });
  FACIAL_HAIR.forEach((kind, k) => paint(image, cells[2 * FACES.length + k]!, facialHair(kind)));
}

export function faceCellProblems(image: Image): string[] {
  return faceCells().flatMap((cell) => {
    for (let row = cell.y; row < cell.y + cell.side; row++) {
      for (let column = cell.x; column < cell.x + cell.side; column++) {
        const at = (row * image.width + column) * 4;
        if (ATLAS_FILL.every((channel, i) => image.data[at + i] === channel)) {
          return [`crowd_atlas.png: face cell ${cell.x},${cell.y} holds the unbaked fill colour`];
        }
      }
    }
    return [];
  });
}

export function faceBandProblems(uvs: Record<string, ArrayLike<number>>): string[] {
  const { atlas, faceRow, bandEnd } = CROWD_FACES;
  return Object.entries(uvs).flatMap(([name, uv]) => {
    let inside = 0;
    for (let i = 1; i < uv.length; i += 2) {
      const row = uv[i]! * atlas;
      if (row >= faceRow && row < bandEnd) inside++;
    }
    return inside
      ? [`${name}.glb: ${inside} UVs fall in the crowd face band, rows ${faceRow}-${bandEnd - 1}`]
      : [];
  });
}

if (import.meta.main) {
  const path = join(REPO, ATLAS_PNG);
  const image = PNG.sync.read(readFileSync(path));
  drawFaces(image);
  writeFileSync(path, PNG.sync.write(image, { colorType: 2 }));
  for (const size of KTX2_SIZES) {
    execFileSync(
      join(REPO, "tools/art/ktx2.sh"),
      ["color", path, join(REPO, `client/public/textures/crowd-${size}.ktx2`), String(size)],
      { stdio: "inherit" },
    );
  }
  console.log(`art:faces: ${FACES.length} faces and ${FACIAL_HAIR.length} facial hair cells`);
}
