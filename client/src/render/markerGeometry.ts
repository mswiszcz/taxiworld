import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  PlaneGeometry,
  RingGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const COLUMN_HEIGHT = 60;
const POLE_HEIGHT = 9;
const FLAG_SIZE: [number, number] = [4.2, 2.8];
const FENCE_HEIGHT = 0.75;
const FENCE_PANEL = 1.2;
const FENCE_SPACING = 1.6;
const FENCE_MIN_PANELS = 12;
const GLINT_RISE = 2.8;
const SHAFT_HEIGHT = 3;

const ATLAS = { cols: 8, rows: 4 };
const FENCE_GAP = 0.35;
const POLE_RADIUS = 0.12;
const FLAG_THICKNESS = 0.05;
const SHAFT_WIDTH = 0.55;
const SHAFT_REACH = 0.82;
const GLINT_SIZE = 0.28;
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

function atlasCell(col: number, row: number, cols = 1, rows = 1, inset = 0): UvRect {
  return {
    u0: (col + inset) / ATLAS.cols,
    u1: (col + cols - inset) / ATLAS.cols,
    v0: 1 - (row + rows - inset) / ATLAS.rows,
    v1: 1 - (row + inset) / ATLAS.rows,
  };
}

export const ATLAS_SIZE: [number, number] = [ATLAS.cols, ATLAS.rows];
export const FLAG_CELLS = { col: 0, row: 0, cols: 6, rows: 4 };
export const FENCE_CELLS = { col: 6, row: 0, cols: 2, rows: 2 };
export const PLAIN_CELL = { col: 6, row: 3 };

const FLAG_UV = atlasCell(FLAG_CELLS.col, FLAG_CELLS.row, FLAG_CELLS.cols, FLAG_CELLS.rows);
const FENCE_UV = atlasCell(FENCE_CELLS.col, FENCE_CELLS.row, FENCE_CELLS.cols, FENCE_CELLS.rows);
const PLAIN_UV = atlasCell(PLAIN_CELL.col, PLAIN_CELL.row, 1, 1, 0.25);
const FRONT_FACE_GROUPS = [4, 5];

function frontVertices(box: BoxGeometry): Set<number> {
  const index = box.getIndex();
  const vertices = new Set<number>();
  if (!index) return vertices;
  for (const group of FRONT_FACE_GROUPS) {
    const { start, count } = box.groups[group]!;
    for (let i = start; i < start + count; i++) vertices.add(index.getX(i));
  }
  return vertices;
}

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

export function fencePanelCount(radius: number, vfx: number): number {
  return Math.max(FENCE_MIN_PANELS, Math.round(((2 * Math.PI * radius) / FENCE_SPACING) * vfx));
}

export function fencePanelWidth(radius: number, count: number): number {
  return Math.min(FENCE_PANEL, ((2 * Math.PI * radius) / count) * 0.75);
}

function withSway(geometry: BufferGeometry, sway: (x: number) => number): BufferGeometry {
  const position = geometry.getAttribute("position");
  const values = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) values[i] = sway(position.getX(i));
  geometry.setAttribute("sway", new BufferAttribute(values, 1));
  return geometry;
}

function fence(radius: number, count: number): BufferGeometry[] {
  const reach = radius + FENCE_GAP;
  const width = fencePanelWidth(reach, count);
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const panel = new PlaneGeometry(width, FENCE_HEIGHT);
    remapUv(panel, () => FENCE_UV);
    return withSway(strip(panel, ["position", "uv"]), () => 0)
      .rotateY(Math.PI / 2 - angle)
      .translate(Math.cos(angle) * reach, FENCE_HEIGHT / 2, Math.sin(angle) * reach);
  });
}

function flag(radius: number): BufferGeometry[] {
  const pole = new CylinderGeometry(POLE_RADIUS, POLE_RADIUS, POLE_HEIGHT, 8);
  remapUv(pole, () => PLAIN_UV);
  pole.translate(0, POLE_HEIGHT / 2, 0);
  const cloth = new BoxGeometry(FLAG_SIZE[0], FLAG_SIZE[1], FLAG_THICKNESS, 6, 1, 1);
  const front = frontVertices(cloth);
  remapUv(cloth, (vertex) => (front.has(vertex) ? FLAG_UV : PLAIN_UV));
  cloth.translate(FLAG_SIZE[0] / 2 + 0.1, POLE_HEIGHT - FLAG_SIZE[1] / 2, 0);
  return [
    withSway(strip(pole, ["position", "uv"]), () => 0),
    withSway(strip(cloth, ["position", "uv"]), (x) => x),
  ].map((part) => part.translate(radius * 0.6, 0, 0));
}

export function beaconSolidGeometry(radius: number, panels: number): BufferGeometry {
  return merge([...fence(radius, panels), ...flag(radius)]);
}

export const SWAY = { amplitude: 0.14, speed: 3, ripple: 1.6 };
export const BREATH = { amplitude: 0.06, speed: 4 };

export function motionTime(time: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : time;
}

export const COLUMN_RGB: Rgb = [0.2, 1, 0.42];
const COLUMN_ALPHA = { foot: 0.55, top: 0.38 };
export const RING_TINT: Rgb = [0.2, 1.3, 0.58];
export const GOLD_COLUMN_RGB: Rgb = [1, 0.76, 0.1];
export const GOLD_RING_TINT: Rgb = [1.25, 0.92, 0.18];
const GLOW_TINT: Rgb = [0.5, 0.38, 0.07];
const GLOW_BAND = { inner: 0.55, peak: 0.8, outer: 1 };
const COLUMN_FADE = { hidden: 1.15, shown: 1.7 };

function scaled(tint: Rgb, share: number): Rgb {
  return [tint[0] * share, tint[1] * share, tint[2] * share];
}

export function columnFade(cameraDistance: number, radius: number): number {
  const near = radius * COLUMN_FADE.hidden;
  const far = radius * COLUMN_FADE.shown;
  const t = Math.min(1, Math.max(0, (cameraDistance - near) / (far - near)));
  return t * t * (3 - 2 * t);
}

export function beaconColumnGeometry(radius: number, columnRgb: Rgb = COLUMN_RGB): BufferGeometry {
  const column = new CylinderGeometry(radius * 0.55, radius * 0.75, COLUMN_HEIGHT, 24, 1, true);
  column.translate(0, COLUMN_HEIGHT / 2, 0);
  const position = column.getAttribute("position");
  const colors = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const height = position.getY(i) / COLUMN_HEIGHT;
    const alpha = COLUMN_ALPHA.foot + (COLUMN_ALPHA.top - COLUMN_ALPHA.foot) * height;
    colors.set([...columnRgb, alpha], i * 4);
  }
  column.setAttribute("color", new BufferAttribute(colors, 4));
  return strip(column, ["position", "color"]);
}

function breathing(geometry: BufferGeometry, side: number): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute("breath", new BufferAttribute(new Float32Array(count).fill(side), 1));
  return geometry;
}

function flatRing(
  inner: number,
  outer: number,
  segments: number,
  ringTint: Rgb = RING_TINT,
): BufferGeometry {
  const ring = new RingGeometry(inner, outer, segments).rotateX(-Math.PI / 2).translate(0, 0.3, 0);
  return paint(ring, () => ringTint);
}

export function beaconGlowGeometry(radius: number, ringTint: Rgb = RING_TINT): BufferGeometry {
  const glow = new RingGeometry(radius * GLOW_BAND.inner, radius * GLOW_BAND.outer, 24, 4);
  paint(glow.rotateX(-Math.PI / 2).translate(0, 0.12, 0), (x, _y, z) => {
    const at = Math.hypot(x, z) / radius;
    const reach =
      at < GLOW_BAND.peak ? GLOW_BAND.peak - GLOW_BAND.inner : GLOW_BAND.outer - GLOW_BAND.peak;
    return scaled(GLOW_TINT, Math.max(0, 1 - Math.abs(at - GLOW_BAND.peak) / reach));
  });
  return merge([
    breathing(flatRing(radius - 1.1, radius, 64, ringTint), 1),
    breathing(flatRing(radius * 0.5, radius * 0.58, 48, ringTint), -1),
    breathing(glow, 0),
  ]);
}

export interface PickupPalette {
  ring: Rgb;
  halo: Rgb;
  glintTip: Rgb;
  glintBelly: Rgb;
  shaftFoot: Rgb;
}

const LIME: Rgb = [0.6, 0.95, 0.2];
const HALO_TINT: Rgb = [0.12, 0.24, 0.08];
const GLINT_TIP: Rgb = [0.75, 0.95, 0.45];
const GLINT_BELLY: Rgb = [0.4, 0.8, 0.2];
const SHAFT_FOOT: Rgb = [0.35, 0.7, 0.15];
const DARK: Rgb = [0, 0, 0];

export const PICKUP_GREEN: PickupPalette = {
  ring: LIME,
  halo: HALO_TINT,
  glintTip: GLINT_TIP,
  glintBelly: GLINT_BELLY,
  shaftFoot: SHAFT_FOOT,
};

export const PICKUP_CYAN: PickupPalette = {
  ring: [0.22, 0.78, 1],
  halo: [0.06, 0.22, 0.3],
  glintTip: [0.62, 0.92, 1],
  glintBelly: [0.22, 0.74, 0.98],
  shaftFoot: [0.16, 0.56, 0.85],
};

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

function shaftGeometry(count: number, shaftFoot: Rgb): BufferGeometry {
  const geometry = new BufferGeometry();
  const colors: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    colors.push(...shaftFoot, ...shaftFoot, ...DARK, ...DARK);
    const base = i * 4;
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 12), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  return geometry;
}

function glintGeometry(count: number, glintTip: Rgb, glintBelly: Rgb): BufferGeometry {
  const geometry = new BufferGeometry();
  const colors: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    colors.push(
      ...glintTip,
      ...glintTip,
      ...glintBelly,
      ...glintBelly,
      ...glintBelly,
      ...glintBelly,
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

export function pickupGlow(
  radius: number,
  count: number,
  palette: PickupPalette = PICKUP_GREEN,
): PickupGlow {
  const ring = new RingGeometry(radius - 0.35, radius, 48).rotateX(-Math.PI / 2);
  paint(ring.translate(0, 0.25, 0), () => palette.ring);
  const halo = new CylinderGeometry(radius, radius, 1.2, 32, 1, true);
  paint(halo.translate(0, 0.6, 0), (_x, y) => scaled(palette.halo, 1 - y / 1.2));
  const shafts = shaftGeometry(count, palette.shaftFoot);
  const glints = glintGeometry(count, palette.glintTip, palette.glintBelly);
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

function put(target: Float32Array, at: number, x: number, y: number, z: number): void {
  target[at] = x;
  target[at + 1] = y;
  target[at + 2] = z;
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
    const at = (first + i * 4) * 3;
    put(positions, at, centreX - sideX, 0.2, centreZ - sideZ);
    put(positions, at + 3, centreX + sideX, 0.2, centreZ + sideZ);
    put(positions, at + 6, centreX - sideX, top, centreZ - sideZ);
    put(positions, at + 9, centreX + sideX, top, centreZ + sideZ);
  }
}

export function glintCycle(index: number, count: number, time: number): number {
  return fract(time / GLINT_PERIOD + index / count);
}

function poseGlints(
  positions: Float32Array,
  { first, count }: PickupGlowLayout["glints"],
  radius: number,
  time: number,
): void {
  for (let i = 0; i < count; i++) {
    const phase = glintCycle(i, count, time);
    const size = GLINT_SIZE * Math.sin(Math.PI * phase);
    const angle = i * GOLDEN_ANGLE;
    const reach =
      radius * (GLINT_REACH[0] + (GLINT_REACH[1] - GLINT_REACH[0]) * fract(i * GOLDEN_RATIO));
    const x = Math.cos(angle) * reach;
    const z = Math.sin(angle) * reach;
    const y = GLINT_BASE + phase * GLINT_RISE;
    const long = size * GLINT_STRETCH;
    const at = (first + i * 6) * 3;
    put(positions, at, x, y + long, z);
    put(positions, at + 3, x, y - long, z);
    put(positions, at + 6, x + size, y, z);
    put(positions, at + 9, x, y, z + size);
    put(positions, at + 12, x - size, y, z);
    put(positions, at + 15, x, y, z - size);
  }
}
