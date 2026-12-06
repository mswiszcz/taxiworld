import { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { hash2, ringArea } from "../cityMath.ts";
import { WALL_SURFACE } from "../facades.ts";
import { boxQuads, FLAT_UV, PLAIN, type Quad } from "../buildings/quads.ts";
import { boxRing, roofFrame, type RoofFrame } from "../buildings/decor/roofDetail.ts";
import { louvreFace } from "./louvres.ts";

export type UnitKind = "ac" | "hut" | "vent" | "aerial";

export interface RoofUnit {
  kind: UnitKind;
  at: Vec2;
  angle: number;
  base: number;
  rank: number;
}

export interface JointLine {
  through: Vec2;
  along: Vec2;
}

export interface ClutterDeck {
  ring: Vec2[];
  margin: number;
  base: number;
  keepOuts: readonly (readonly Vec2[])[];
  joints: readonly JointLine[];
  hut: boolean;
}

export const UNIT_SIZE: Record<UnitKind, [number, number, number]> = {
  ac: [1.1, 0.75, 0.8],
  hut: [2.4, 2.8, 2],
  vent: [0.25, 1.2, 0.25],
  aerial: [0.9, 2.2, 0.1],
};

export const CLUTTER_GAP = 0.4;

const AC_STEP = 1.3;
const TRIES = 12;
const RANK_SALT = 71;
const MIN_AREA = 20;
const HUT_AREA = 60;
const BIG_AREA = 400;
const HUT_SHARE = 0.35;
const AC_SHARE = 0.7;
const LONE_AERIAL = 0.25;
const TRIO_AREA = 100;
const TRIO_SHARE = 0.3;
const VENT_ROW_AREA = 300;
const MAX_VENTS = 2;
const MAST = 0.04;
const BAR = 0.03;
const BAR_DROP = 0.3;
const AC_SIDE = new Color("#C9CDD1");
const AC_FAN = new Color("#4B5158");
const VENT_SIDE = new Color("#6B7178");
const VENT_CAP = new Color("#3A3F45");
const HUT_WALL = new Color("#CFC8BB");
const HUT_ROOF = new Color("#5C5F66");
const AERIAL = new Color("#A7ADB4");

interface Footprint {
  u: number;
  v: number;
  halfU: number;
  halfV: number;
}

export function roofUnits(deck: ClutterDeck): RoofUnit[] {
  const frame = roofFrame(deck.ring);
  const area = ringArea(deck.ring);
  const placed: Vec2[][] = [];
  const units: RoofUnit[] = [];
  const add = (
    kind: UnitKind,
    at: Vec2,
    base = deck.base,
    rank = hash2(at[0], at[1], RANK_SALT),
  ) => {
    const unit = { kind, at, angle: frame.angle, base, rank };
    units.push(unit);
    return unit;
  };
  const fits = (spot: Footprint) => clear(frame, deck, placed, spot);
  const seek = (salt: number, halfU: number, halfV: number): Footprint | undefined => {
    for (let k = 0; k < TRIES; k++) {
      const spot = {
        u: frame.uMin + (frame.uMax - frame.uMin) * frame.roll(salt + k),
        v: frame.vMin + (frame.vMax - frame.vMin) * frame.roll(salt + 100 + k),
        halfU,
        halfV,
      };
      if (fits(spot)) {
        placed.push(rectangle(frame, spot));
        return spot;
      }
    }
    return undefined;
  };
  const single = (kind: UnitKind, salt: number) => {
    const [width, , depth] = UNIT_SIZE[kind];
    const spot = seek(salt, width / 2, depth / 2);
    return spot && add(kind, frame.world(spot.u, spot.v));
  };

  if (area < MIN_AREA) return units;
  const pick = frame.roll(1);
  const hut = deck.hut && area >= HUT_AREA && pick < HUT_SHARE ? single("hut", 200) : undefined;
  if (hut) add("aerial", hut.at, hut.base + UNIT_SIZE.hut[1], hut.rank);
  else if (frame.roll(2) < LONE_AERIAL) single("aerial", 300);
  const big = area >= BIG_AREA;
  if ((!hut && pick < AC_SHARE) || big) {
    const count = area >= TRIO_AREA && frame.roll(400) < TRIO_SHARE ? 3 : 2;
    const [width, , depth] = UNIT_SIZE.ac;
    const spot = seek(500, ((count - 1) * AC_STEP + width) / 2, depth / 2);
    for (let k = 0; spot && k < count; k++)
      add("ac", frame.world(spot.u + (k - (count - 1) / 2) * AC_STEP, spot.v));
  }
  if ((!hut && pick >= AC_SHARE) || big) {
    const vents = Math.min(MAX_VENTS, 1 + Math.floor(area / VENT_ROW_AREA));
    for (let k = 0; k < vents; k++) single("vent", 700 + k * TRIES * 2);
  }
  return units;
}

function rectangle(frame: RoofFrame, { u, v, halfU, halfV }: Footprint): Vec2[] {
  return [
    frame.world(u - halfU, v - halfV),
    frame.world(u + halfU, v - halfV),
    frame.world(u + halfU, v + halfV),
    frame.world(u - halfU, v + halfV),
  ];
}

function clear(
  frame: RoofFrame,
  deck: ClutterDeck,
  placed: readonly (readonly Vec2[])[],
  spot: Footprint,
): boolean {
  if (!frame.inside(spot.u, spot.v, spot.halfU + deck.margin, spot.halfV + deck.margin))
    return false;
  const corners = rectangle(frame, {
    ...spot,
    halfU: spot.halfU + CLUTTER_GAP,
    halfV: spot.halfV + CLUTTER_GAP,
  });
  const crossed = deck.joints.some(({ through, along }) => {
    const sides = corners.map(
      ([x, y]) => (x - through[0]) * along[0] + (y - through[1]) * along[1],
    );
    return Math.min(...sides) < 0 && Math.max(...sides) > 0;
  });
  if (crossed) return false;
  const own = rectangle(frame, spot);
  return [...deck.keepOuts, ...placed].every((other) => apart(own, other, CLUTTER_GAP));
}

export function apart(a: readonly Vec2[], b: readonly Vec2[], gap: number): boolean {
  return [a, b].some((hull) =>
    hull.some((p, k) => {
      const q = hull[(k + 1) % hull.length]!;
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (length < 1e-9) return false;
      const axis: Vec2 = [(p[1] - q[1]) / length, (q[0] - p[0]) / length];
      const project = (list: readonly Vec2[]) => list.map(([x, y]) => x * axis[0] + y * axis[1]);
      const [pa, pb] = [project(a), project(b)];
      return Math.max(Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb)) >= gap;
    }),
  );
}

export function unitQuads({ kind, at, angle, base }: RoofUnit, start: number): Quad[] {
  if (kind === "aerial") return aerialQuads(at, angle, base);
  const size = UNIT_SIZE[kind];
  const ring = boxRing(at, angle, size);
  const high = base + size[1];
  const feet = ring.map(() => base);
  if (kind === "hut") {
    const { sides, top } = boxQuads(ring, feet, high, start, HUT_WALL, WALL_SURFACE.stucco);
    const louvre = louvreFace({ a: ring[0]!, b: ring[1]!, base, top: high, color: HUT_WALL });
    return [louvre ?? sides[0]!, ...sides.slice(1), { ...top, color: HUT_ROOF }];
  }
  const [side, cap] = kind === "ac" ? [AC_SIDE, AC_FAN] : [VENT_SIDE, VENT_CAP];
  const { sides, top } = boxQuads(ring, feet, high, start, side, WALL_SURFACE.plain);
  return [...sides, { ...top, color: cap }];
}

function aerialQuads(at: Vec2, angle: number, base: number): Quad[] {
  const [width, height] = UNIT_SIZE.aerial;
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const bar = base + height - BAR_DROP;
  const end = (side: number): Point => [
    at[0] + (side * ux * width) / 2,
    at[1] + (side * uy * width) / 2,
    bar,
  ];
  return [
    ...strut([at[0], at[1], base], [at[0], at[1], base + height], MAST),
    ...strut(end(-1), end(1), BAR),
  ];
}

type Point = [x: number, y: number, h: number];

function strut(from: Point, to: Point, radius: number): Quad[] {
  const axis = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(...axis);
  const d = axis.map((c) => c / length);
  const helper = Math.abs(d[2]!) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const e1 = normalize(cross(d, helper));
  const e2 = cross(d, e1);
  const ring = [0, 1, 2].map((k) => {
    const turn = (k * 2 * Math.PI) / 3;
    return [0, 1, 2].map((c) => radius * (Math.cos(turn) * e1[c]! + Math.sin(turn) * e2[c]!));
  });
  const point = (end: readonly number[], k: number): [number, number, number] => {
    const [x, y, h] = [0, 1, 2].map((c) => end[c]! + ring[k]![c]!);
    return [x!, h!, -y!];
  };
  return ring.map((_, k) => {
    const j = (k + 1) % ring.length;
    return {
      corners: [point(from, k), point(from, j), point(to, j), point(to, k)],
      uv: FLAT_UV,
      color: AERIAL,
      facade: PLAIN,
    };
  });
}

function cross(a: readonly number[], b: readonly number[]): number[] {
  return [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
}

function normalize(v: readonly number[]): number[] {
  const length = Math.hypot(...v);
  return v.map((c) => c / length);
}
