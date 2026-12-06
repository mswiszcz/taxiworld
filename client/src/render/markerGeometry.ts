import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  RingGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const COLUMN_HEIGHT = 60;
export const POLE_HEIGHT = 9;
export const FLAG_SIZE: [number, number] = [4.2, 2.8];
export const FENCE_POSTS = 16;
export const FENCE_HEIGHT = 1.5;
export const GLINT_RISE = 2.8;
export const SHAFT_HEIGHT = 3;

const ATLAS = { cols: 8, rows: 4 };
const FENCE_GAP = 0.35;
const FENCE_THICKNESS = 0.22;
const FENCE_FILL = 0.62;
const FENCE_WIDTH = { min: 0.7, max: 2.2 };
const POLE_RADIUS = 0.12;
const FLAG_THICKNESS = 0.05;
const SHAFT_WIDTH = 0.55;
const SHAFT_REACH = 0.82;
const GLINT_SIZE = 0.4;
const GLINT_STRETCH = 1.7;
const GLINT_REACH = [0.3, 0.9] as const;
const GLINT_BASE = 0.35;
const GOLDEN_ANGLE = 2.399963;
const GOLDEN_RATIO = 0.618034;
const GLINT_PERIOD = 2.4;
const SHAFT_BREATH = 1.6;

type Rgb = readonly [number, number, number];

export interface UvRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export function atlasCell(col: number, row: number, cols = 1, rows = 1, inset = 0): UvRect {
  return {
    u0: (col + inset) / ATLAS.cols,
    u1: (col + cols - inset) / ATLAS.cols,
    v0: 1 - (row + rows - inset) / ATLAS.rows,
    v1: 1 - (row + inset) / ATLAS.rows,
  };
}

export const ATLAS_SIZE: [number, number] = [ATLAS.cols, ATLAS.rows];
export const FLAG_CELLS = { col: 0, row: 0, cols: 6, rows: 4 };
export const FENCE_CELLS = { col: 6, row: 0, cols: 2, rows: 3 };
export const PLAIN_CELL = { col: 6, row: 3 };

const FLAG_UV = atlasCell(FLAG_CELLS.col, FLAG_CELLS.row, FLAG_CELLS.cols, FLAG_CELLS.rows);
const FENCE_UV = atlasCell(FENCE_CELLS.col, FENCE_CELLS.row, FENCE_CELLS.cols, FENCE_CELLS.rows);
const PLAIN_UV = atlasCell(PLAIN_CELL.col, PLAIN_CELL.row, 1, 1, 0.25);
const FRONT_FACES = [4, 5];

function remapUv(geometry: BufferGeometry, rectOf: (vertex: number) => UvRect): BufferGeometry {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const { u0, u1, v0, v1 } = rectOf(i);
    uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  }
  return geometry;
}

function strip(geometry: BufferGeometry, attributes: string[]): BufferGeometry {
  for (const name of Object.keys(geometry.attributes)) {
    if (!attributes.includes(name)) geometry.deleteAttribute(name);
  }
  return geometry;
}

function paint(geometry: BufferGeometry, shade: (x: number, y: number, z: number) => Rgb) {
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    colors.set(shade(position.getX(i), position.getY(i), position.getZ(i)), i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return strip(geometry, ["position", "color"]);
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return whole;
}

export function fencePostCount(vfx: number): number {
  return Math.max(FENCE_POSTS / 2, Math.round(FENCE_POSTS * vfx));
}

function fence(radius: number, count: number): BufferGeometry[] {
  const reach = radius + FENCE_GAP;
  const width = Math.min(
    FENCE_WIDTH.max,
    Math.max(FENCE_WIDTH.min, ((2 * Math.PI * reach) / count) * FENCE_FILL),
  );
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const post = new BoxGeometry(width, FENCE_HEIGHT, FENCE_THICKNESS);
    remapUv(post, (vertex) => (FRONT_FACES.includes(Math.floor(vertex / 4)) ? FENCE_UV : PLAIN_UV));
    return strip(post, ["position", "uv"])
      .rotateY(Math.PI / 2 - angle)
      .translate(Math.cos(angle) * reach, FENCE_HEIGHT / 2, Math.sin(angle) * reach);
  });
}

function flag(radius: number): BufferGeometry[] {
  const pole = new CylinderGeometry(POLE_RADIUS, POLE_RADIUS, POLE_HEIGHT, 8);
  remapUv(pole, () => PLAIN_UV);
  pole.translate(0, POLE_HEIGHT / 2, 0);
  const cloth = new BoxGeometry(FLAG_SIZE[0], FLAG_SIZE[1], FLAG_THICKNESS);
  remapUv(cloth, (vertex) => (FRONT_FACES.includes(Math.floor(vertex / 4)) ? FLAG_UV : PLAIN_UV));
  cloth.translate(FLAG_SIZE[0] / 2 + 0.1, POLE_HEIGHT - FLAG_SIZE[1] / 2, 0);
  return [pole, cloth].map((part) => strip(part, ["position", "uv"]).translate(radius * 0.6, 0, 0));
}

export function beaconSolidGeometry(radius: number, posts: number): BufferGeometry {
  return merge([...fence(radius, posts), ...flag(radius)]);
}

const COLUMN_TINT: Rgb = [0.05, 0.2, 0.11];
const RING_TINT: Rgb = [0.2, 1.3, 0.58];
const GLOW_TINT: Rgb = [0.85, 0.65, 0.12];
const COLUMN_TOP_SHARE = 0.45;

function scaled(tint: Rgb, share: number): Rgb {
  return [tint[0] * share, tint[1] * share, tint[2] * share];
}

export function beaconGlowGeometry(radius: number): BufferGeometry {
  const column = new CylinderGeometry(radius * 0.55, radius * 0.75, COLUMN_HEIGHT, 24, 1, true);
  column.translate(0, COLUMN_HEIGHT / 2, 0);
  paint(column, (_x, y) => scaled(COLUMN_TINT, 1 - (1 - COLUMN_TOP_SHARE) * (y / COLUMN_HEIGHT)));
  const rings = [
    new RingGeometry(radius - 1.1, radius, 64),
    new RingGeometry(radius * 0.5, radius * 0.58, 48),
  ].map((ring) => paint(ring.rotateX(-Math.PI / 2).translate(0, 0.3, 0), () => RING_TINT));
  const glow = new CircleGeometry(radius, 32);
  paint(glow.rotateX(-Math.PI / 2).translate(0, 0.12, 0), (x, _y, z) =>
    scaled(GLOW_TINT, Math.max(0, 1 - Math.hypot(x, z) / radius)),
  );
  return merge([column, ...rings, glow]);
}

const LIME: Rgb = [1.07, 1.5, 0.35];
const HALO_TINT: Rgb = [0.3, 0.6, 0.2];
const GLINT_TIP: Rgb = [1, 1, 0.75];
const GLINT_BELLY: Rgb = [0.55, 0.9, 0.25];
const SHAFT_FOOT: Rgb = [0.6, 1.1, 0.25];
const DARK: Rgb = [0, 0, 0];

export interface PickupGlowLayout {
  shafts: { first: number; count: number };
  glints: { first: number; count: number };
}

export interface PickupGlow {
  geometry: BufferGeometry;
  layout: PickupGlowLayout;
}

export function pickupGlowCount(vfx: number): number {
  return Math.max(3, Math.round(6 * vfx));
}

function shaftGeometry(count: number): BufferGeometry {
  const geometry = new BufferGeometry();
  const colors: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    colors.push(...SHAFT_FOOT, ...SHAFT_FOOT, ...DARK, ...DARK);
    const base = i * 4;
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 12), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  return geometry;
}

function glintGeometry(count: number): BufferGeometry {
  const geometry = new BufferGeometry();
  const colors: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    colors.push(
      ...GLINT_TIP,
      ...GLINT_TIP,
      ...GLINT_BELLY,
      ...GLINT_BELLY,
      ...GLINT_BELLY,
      ...GLINT_BELLY,
    );
    const base = i * 6;
    for (let side = 0; side < 4; side++) {
      const next = 2 + ((side + 1) % 4);
      index.push(base, base + 2 + side, base + next, base + 1, base + next, base + 2 + side);
    }
  }
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 18), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  return geometry;
}

export function pickupGlow(radius: number, count: number): PickupGlow {
  const ring = new RingGeometry(radius - 0.35, radius, 48).rotateX(-Math.PI / 2);
  paint(ring.translate(0, 0.25, 0), () => LIME);
  const halo = new CylinderGeometry(radius, radius, 1.6, 32, 1, true);
  paint(halo.translate(0, 0.8, 0), (_x, y) => scaled(HALO_TINT, 1 - 0.75 * (y / 1.6)));
  const shafts = shaftGeometry(count);
  const glints = glintGeometry(count);
  const first = ring.getAttribute("position").count + halo.getAttribute("position").count;
  const geometry = merge([ring, halo, shafts, glints]);
  const layout = {
    shafts: { first, count },
    glints: { first: first + count * 4, count },
  };
  const position = geometry.getAttribute("position") as BufferAttribute;
  position.setUsage(DynamicDrawUsage);
  poseGlow(position.array as Float32Array, layout, radius, 0);
  return { geometry, layout };
}

function fract(value: number): number {
  return value - Math.floor(value);
}

export function poseGlow(
  positions: Float32Array,
  layout: PickupGlowLayout,
  radius: number,
  time: number,
): void {
  poseShafts(positions, layout.shafts, radius, time);
  poseGlints(positions, layout.glints, radius, time);
}

function poseShafts(
  positions: Float32Array,
  { first, count }: PickupGlowLayout["shafts"],
  radius: number,
  time: number,
): void {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.4;
    const centreX = Math.cos(angle) * radius * SHAFT_REACH;
    const centreZ = Math.sin(angle) * radius * SHAFT_REACH;
    const sideX = -Math.sin(angle) * SHAFT_WIDTH;
    const sideZ = Math.cos(angle) * SHAFT_WIDTH;
    const tall = SHAFT_HEIGHT * (0.65 + (0.35 * ((i * 2) % 3)) / 2);
    const top = 0.2 + tall * (0.8 + 0.2 * Math.sin(time * SHAFT_BREATH + i * 1.7));
    positions.set(
      [
        centreX - sideX,
        0.2,
        centreZ - sideZ,
        centreX + sideX,
        0.2,
        centreZ + sideZ,
        centreX - sideX,
        top,
        centreZ - sideZ,
        centreX + sideX,
        top,
        centreZ + sideZ,
      ],
      (first + i * 4) * 3,
    );
  }
}

export function glintPhase(index: number, count: number, time: number): number {
  return fract(time / GLINT_PERIOD + index / count);
}

function poseGlints(
  positions: Float32Array,
  { first, count }: PickupGlowLayout["glints"],
  radius: number,
  time: number,
): void {
  for (let i = 0; i < count; i++) {
    const phase = glintPhase(i, count, time);
    const size = GLINT_SIZE * Math.sin(Math.PI * phase);
    const angle = i * GOLDEN_ANGLE;
    const reach =
      radius * (GLINT_REACH[0] + (GLINT_REACH[1] - GLINT_REACH[0]) * fract(i * GOLDEN_RATIO));
    const x = Math.cos(angle) * reach;
    const z = Math.sin(angle) * reach;
    const y = GLINT_BASE + phase * GLINT_RISE;
    const long = size * GLINT_STRETCH;
    positions.set(
      [
        x,
        y + long,
        z,
        x,
        y - long,
        z,
        x + size,
        y,
        z,
        x,
        y,
        z + size,
        x - size,
        y,
        z,
        x,
        y,
        z - size,
      ],
      (first + i * 6) * 3,
    );
  }
}
