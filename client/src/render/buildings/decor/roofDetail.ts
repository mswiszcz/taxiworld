import { BufferGeometry, Color } from "three";
import { pointInPolygon, segmentsCross, type Vec2 } from "@taxiworld/shared";
import { hash2, longestEdgeAngle, ringArea, ringCentroid } from "../../cityMath.ts";
import {
  PLINTH_STONE,
  WALL_SURFACE,
  feltColor,
  type FacadeStyle,
  type WallSurface,
} from "../../facades.ts";
import { boxQuads, quadGeometry } from "../quads.ts";
import { type RoofDeck } from "../roofShape.ts";

const CHIMNEY_STACK = 1.5;
const CHIMNEY_SIZE: [number, number, number] = [0.9, CHIMNEY_STACK, 0.6];
const CHIMNEY_COLOR = new Color("#B5543F");
const CHIMNEY_SALT = 61;
const PLANT_COLOR = "#A9AFB7";
const LIFT_COLOR = "#CFC8BB";
const SKYLIGHT_COLOR = "#9FC0D6";
const BIG_ROOF_AREA = 300;
const CROWDED_ROOF_AREA = 1200;
const ROOF_MARGIN = 1;
const LIFT_SIZE: [number, number, number] = [4, 2.8, 3.6];
const PLANT_SIZE: [number, number, number] = [2.4, 1.3, 1.8];
const SKYLIGHT_SIZE: [number, number] = [0.45, 1.6];
const SKYLIGHT_MAX = 16;
const SKYLIGHT_SLOTS: Vec2[] = [
  [0.5, 0.5],
  [0.5, 0.3],
  [0.5, 0.7],
  [0.25, 0.15],
  [0.75, 0.85],
  [0.25, 0.85],
  [0.75, 0.15],
];
const SKYLIGHT_AREA = 1500;
const MAX_SKYLIGHTS = 5;
const PLANT_AREA = 700;
const MAX_PLANTS = 10;
const BANDED_ROOF_AREA = 600;
const BAND_AREA = 2500;
const MAX_BANDS = 4;
const BAND_GAP = 0.6;
const BAND_SPANS = [0.85, 0.65, 0.45];
const BAND_TONES = [1.35, 1.0, 1.27, 1.08];
const PATCH_RISE = 0.06;
const RIDGE_SIZE: [number, number] = [0.4, 0.45];
const RIDGE_TONE = 1.55;

export function roofChimneys(
  ring: Vec2[],
  deck: RoofDeck,
  style: FacadeStyle,
  start: number,
  share: number,
): BufferGeometry[] {
  if (style.roofDetail !== "chimneys" || share <= 0) return [];
  const angle = longestEdgeAngle(ring);
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const back = ring.reduce((best, point) => {
    const along = point[0] * dx + point[1] * dy;
    return along < best[0] * dx + best[1] * dy ? point : best;
  }, ring[0]!);
  const centre = ringCentroid(ring);
  const span = ring.reduce(
    (max, p) => Math.max(max, (p[0] - back[0]) * dx + (p[1] - back[1]) * dy),
    0,
  );
  return [0.2, 0.8].flatMap((t) => {
    const along = span * t;
    const px = back[0] + dx * along;
    const py = back[1] + dy * along;
    const x = px + (centre[0] - px) * 0.35;
    const y = py + (centre[1] - py) * 0.35;
    if (hash2(x, y, CHIMNEY_SALT) >= share) return [];
    return chimney(boxRing([x, y], angle, CHIMNEY_SIZE), deck, start) ?? [];
  });
}

export function roofDetail(
  ring: Vec2[],
  deck: RoofDeck,
  style: FacadeStyle,
  start: number,
  height: number,
  roof: { rise: number; top: Vec2[] } | undefined,
): BufferGeometry[] {
  const boxes: BufferGeometry[] = [];
  const rise = roof?.rise ?? 0;
  const flatTop = rise === 0 ? ring : style.roofShape === "mansard" ? roof?.top : undefined;
  if (style.roofDetail === "none" || !flatTop || height <= 8) return boxes;
  const deckColor = rise === 0 ? `#${feltColor(style.roof).getHexString()}` : style.roof;
  const furniture = roofFurniture(flatTop, deckColor);
  for (const box of [...roofPatches(flatTop, deckColor), ...furniture])
    boxes.push(roofBox(box, deck.height, start));
  if (furniture.length === 0 && style.roofDetail === "plant") {
    const frame = roofFrame(flatTop);
    const size: [number, number, number] = [3, 1.4, 2.2];
    if (
      frame.inside(0, 0, size[0] / 2 + ROOF_MARGIN, size[2] / 2 + ROOF_MARGIN) &&
      frame.area > 150
    ) {
      const plant: RoofBox = {
        at: frame.world(0, 0),
        angle: frame.angle,
        size,
        color: PLANT_COLOR,
        surface: WALL_SURFACE.stucco,
      };
      boxes.push(roofBox(plant, deck.height, start));
    }
  }
  return boxes;
}

export interface RoofBox {
  at: Vec2;
  angle: number;
  size: [number, number, number];
  color: string;
  surface: WallSurface;
}

interface Placed {
  u: number;
  v: number;
  halfU: number;
  halfV: number;
}

interface RoofFrame {
  area: number;
  angle: number;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  roll: (salt: number) => number;
  world: (u: number, v: number) => Vec2;
  inside: (u: number, v: number, halfU: number, halfV: number) => boolean;
}

function roofFrame(ring: Vec2[]): RoofFrame {
  const angle = longestEdgeAngle(ring);
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const [cx, cy] = ringCentroid(ring);
  const local = ring.map(([x, y]): Vec2 => [
    (x - cx) * ux + (y - cy) * uy,
    -(x - cx) * uy + (y - cy) * ux,
  ]);
  const world = (u: number, v: number): Vec2 => [cx + u * ux - v * uy, cy + u * uy + v * ux];
  return {
    area: ringArea(ring),
    angle,
    uMin: Math.min(...local.map((p) => p[0]!)),
    uMax: Math.max(...local.map((p) => p[0]!)),
    vMin: Math.min(...local.map((p) => p[1]!)),
    vMax: Math.max(...local.map((p) => p[1]!)),
    roll: (salt) => hash2(cx, cy, salt),
    world,
    inside: (u, v, halfU, halfV) =>
      local.every(([pu, pv]) => Math.abs(pu! - u) >= halfU || Math.abs(pv! - v) >= halfV) &&
      !rectCrossed(local, u, v, halfU, halfV) &&
      [
        [u, v],
        [u - halfU, v - halfV],
        [u + halfU, v - halfV],
        [u + halfU, v + halfV],
        [u - halfU, v + halfV],
        [u, v - halfV],
        [u, v + halfV],
      ].every(([pu, pv]) => pointInPolygon(...world(pu!, pv!), ring)),
  };
}

function rectCrossed(ring: Vec2[], u: number, v: number, halfU: number, halfV: number): boolean {
  const corners: Vec2[] = [
    [u - halfU, v - halfV],
    [u + halfU, v - halfV],
    [u + halfU, v + halfV],
    [u - halfU, v + halfV],
  ];
  return ring.some((a, i) =>
    corners.some((c, k) =>
      segmentsCross(a, ring[(i + 1) % ring.length]!, c, corners[(k + 1) % 4]!),
    ),
  );
}

function bandCount(frame: RoofFrame): number {
  if (frame.area < BANDED_ROOF_AREA) return 0;
  return Math.min(MAX_BANDS, 2 + Math.floor(frame.area / BAND_AREA));
}

function tone(color: string, factor: number): string {
  return `#${new Color(color).multiplyScalar(factor).getHexString()}`;
}

export function roofPatches(ring: Vec2[], roof: string): RoofBox[] {
  const frame = roofFrame(ring);
  const bands = bandCount(frame);
  const width = (frame.uMax - frame.uMin) / bands;
  const across = frame.vMax - frame.vMin;
  const v = (frame.vMin + frame.vMax) / 2;
  const shift = Math.floor(frame.roll(25) * BAND_TONES.length);
  const patches: RoofBox[] = [];
  for (let k = 0; k < bands; k++) {
    const u = frame.uMin + width * (k + 0.5);
    const halfU = width / 2 - BAND_GAP;
    const span = BAND_SPANS.find((t) => frame.inside(u, v, halfU, (across * t) / 2));
    if (halfU <= 0 || span === undefined) continue;
    patches.push({
      at: frame.world(u, v),
      angle: frame.angle,
      size: [halfU * 2, PATCH_RISE, across * span],
      color: tone(roof, BAND_TONES[(k + shift) % BAND_TONES.length]!),
      surface: WALL_SURFACE.plain,
    });
  }
  return patches;
}

export function roofFurniture(ring: Vec2[], roof: string): RoofBox[] {
  const frame = roofFrame(ring);
  const { area, angle, uMin, uMax, vMin, vMax, roll, world } = frame;
  if (area < BIG_ROOF_AREA) return [];
  const placed: Placed[] = [];
  const boxes: RoofBox[] = [];
  const tryPlace = (
    u: number,
    v: number,
    size: [number, number, number],
    color: string,
    surface: WallSurface = WALL_SURFACE.plain,
  ) => {
    const halfU = size[0] / 2 + ROOF_MARGIN;
    const halfV = size[2] / 2 + ROOF_MARGIN;
    const clear = placed.every(
      (other) =>
        Math.abs(other.u - u) > other.halfU + halfU - ROOF_MARGIN ||
        Math.abs(other.v - v) > other.halfV + halfV - ROOF_MARGIN,
    );
    if (!clear || !frame.inside(u, v, halfU, halfV)) return false;
    placed.push({ u, v, halfU, halfV });
    boxes.push({ at: world(u, v), angle, size, color, surface });
    return true;
  };
  const along = (t: number) => uMin + (uMax - uMin) * t;
  const across = (t: number) => vMin + (vMax - vMin) * t;

  const bands = bandCount(frame);
  const ridge = tone(roof, RIDGE_TONE);
  for (let k = 1; k < bands; k++) {
    const u = along(k / bands);
    BAND_SPANS.some((t) =>
      tryPlace(u, across(0.5), [RIDGE_SIZE[0], RIDGE_SIZE[1], (vMax - vMin) * t - 2], ridge),
    );
  }
  const lift = (u: number, v: number) => tryPlace(u, v, LIFT_SIZE, LIFT_COLOR, WALL_SURFACE.stucco);
  if (!lift(along(0.2 + 0.6 * roll(21)), across(0.3 + 0.4 * roll(22)))) lift(0, 0);
  const strips =
    area < CROWDED_ROOF_AREA
      ? Number(roll(23) < 0.6)
      : Math.min(MAX_SKYLIGHTS, 1 + Math.floor((area / SKYLIGHT_AREA) * (0.5 + roll(23))));
  const length = Math.min(SKYLIGHT_MAX, (uMax - uMin) * 0.45);
  const strip: [number, number, number] = [length, SKYLIGHT_SIZE[0], SKYLIGHT_SIZE[1]];
  for (let k = 0, count = 0; length > 3 && k < SKYLIGHT_SLOTS.length && count < strips; k++) {
    if (
      tryPlace(along(SKYLIGHT_SLOTS[k]![0]), across(SKYLIGHT_SLOTS[k]![1]), strip, SKYLIGHT_COLOR)
    )
      count++;
  }
  const plants = Math.min(MAX_PLANTS, 1 + Math.floor((area / PLANT_AREA) * (0.5 + roll(24))));
  for (let k = 0, count = 0; k < plants * 2 && count < plants; k++) {
    const plant = tryPlace(
      along(roll(30 + k)),
      across(roll(50 + k)),
      PLANT_SIZE,
      PLANT_COLOR,
      WALL_SURFACE.stucco,
    );
    if (plant) count++;
  }
  return boxes;
}

function boxRing(
  [x, y]: Vec2,
  angle: number,
  [width, , depth]: readonly [number, number, number],
): Vec2[] {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const corner = (u: number, v: number): Vec2 => [
    x + (dx * u * width - dy * v * depth) / 2,
    y + (dy * u * width + dx * v * depth) / 2,
  ];
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

function roofBox(
  { at, angle, size, color, surface }: RoofBox,
  base: number,
  start: number,
): BufferGeometry {
  const ring = boxRing(at, angle, size);
  const feet = ring.map(() => base);
  const { sides, top } = boxQuads(ring, feet, base + size[1], start, new Color(color), surface);
  return quadGeometry([...sides, top])!;
}

function chimney(ring: Vec2[], deck: RoofDeck, start: number): BufferGeometry | undefined {
  const feet = ring.map(([x, y]) => deck.heightAt(x, y));
  if (!feet.every((foot) => foot !== undefined)) return undefined;
  const high = deck.height + CHIMNEY_STACK;
  const { sides, top } = boxQuads(ring, feet, high, start, CHIMNEY_COLOR, WALL_SURFACE.brick);
  return quadGeometry([...sides, { ...top, color: PLINTH_STONE, surface: WALL_SURFACE.stone }]);
}
