import { AD_FACES, type SmashableKind } from "@taxiworld/shared";
import type { ColorRepresentation } from "three";
import type { CrunchKind } from "../audio/sound.ts";
import type { Mover } from "./crowdMood.ts";
import { PROP_BODIES } from "./propHits.ts";
import type { SolidKind } from "./vegetation.ts";

export const REGROW_SECONDS = 45;
export const GROW_SECONDS = 0.6;

export type ChunkDims = readonly [x: number, y: number, z: number];
export type DebrisShape = "clump" | "splinter" | "shard" | "bar" | "leaf";

interface ChunkPart {
  color: string;
  share: number;
  from: number;
  to: number;
  size: number;
  dims?: ChunkDims;
  shape?: DebrisShape;
}

interface BreakRecipe {
  count: number;
  sound: CrunchKind;
  parts: readonly ChunkPart[];
}

const LEAF = "#4CBB4A";
const LEAF_DARK = "#2E9E45";
const LEAF_LIGHT = "#9BE04F";
const AUTUMN = "#F2A21D";
const AUTUMN_DARK = "#D4601C";
const AUTUMN_LIGHT = "#FFD84A";
const TRUNK = "#7A5233";
const IRON = "#1E2124";
const GOLD = "#E8B84A";
const GLOW = "#FFE7A0";
const RED = "#D21F1A";
const GLASS = "#BFE6FF";
const WOOD = "#A8703F";
const STONE = "#CFC8BC";
const PINK = "#F29BB4";
const WHITE = "#FFFFFF";
const CHROME = "#C9CED6";
const BANNER = "#1FB8B0";
const SIGNAL_GREEN = "#3CFF7A";
const SIGNAL_AMBER = "#FFB020";
const ORANGE = "#FF8A00";
const YELLOW = "#FFC21A";
const CRATE = "#C99A5B";
const CRATE_DARK = "#8A5E34";
const TOMATO = "#E8412B";
const CHALK = "#2B3036";
const BENCH_WOOD = "#C8742A";
const SHARD: ChunkDims = [1, 0.67, 0.04];
const BAR: ChunkDims = [1, 0.1, 0.1];
const PLAY_BLUE = "#2F4E7A";
const HOARDING = "#24493F";

const TREE: readonly ChunkPart[] = [
  { color: LEAF, share: 0.35, from: 0.55, to: 1, size: 0.8, shape: "leaf" },
  { color: LEAF_DARK, share: 0.3, from: 0.5, to: 0.95, size: 0.7, shape: "leaf" },
  { color: LEAF_LIGHT, share: 0.15, from: 0.7, to: 1, size: 0.55, shape: "leaf" },
  { color: TRUNK, share: 0.2, from: 0, to: 0.55, size: 0.45, shape: "splinter" },
];

const AUTUMN_TREE: readonly ChunkPart[] = [
  { color: AUTUMN, share: 0.35, from: 0.55, to: 1, size: 0.8, shape: "leaf" },
  { color: AUTUMN_DARK, share: 0.3, from: 0.5, to: 0.95, size: 0.7, shape: "leaf" },
  { color: AUTUMN_LIGHT, share: 0.15, from: 0.7, to: 1, size: 0.55, shape: "leaf" },
  { color: TRUNK, share: 0.2, from: 0, to: 0.55, size: 0.45, shape: "splinter" },
];

const ROCK: readonly ChunkPart[] = [
  { color: STONE, share: 0.6, from: 0, to: 1, size: 0.22, shape: "clump" },
  { color: CHALK, share: 0.4, from: 0, to: 0.8, size: 0.18, shape: "clump" },
];

const FOLIAGE: readonly ChunkPart[] = [
  { color: LEAF, share: 0.45, from: 0.2, to: 1, size: 0.3, shape: "leaf" },
  { color: LEAF_DARK, share: 0.35, from: 0, to: 0.8, size: 0.28, shape: "leaf" },
  { color: LEAF_LIGHT, share: 0.2, from: 0.5, to: 1, size: 0.22, shape: "leaf" },
];

export const BREAK_RECIPES: Record<SolidKind, BreakRecipe> = {
  tree_round: { count: 26, sound: "wood", parts: TREE },
  tree_tall: { count: 28, sound: "wood", parts: TREE },
  tree_small: { count: 18, sound: "wood", parts: TREE },
  tree_autumn: { count: 26, sound: "wood", parts: AUTUMN_TREE },
  bush: { count: 14, sound: "foliage", parts: FOLIAGE },
  hedge: { count: 16, sound: "foliage", parts: FOLIAGE },
  flower_planter: {
    count: 14,
    sound: "foliage",
    parts: [
      { color: STONE, share: 0.45, from: 0, to: 0.6, size: 0.3, shape: "clump" },
      { color: LEAF, share: 0.3, from: 0.6, to: 1, size: 0.28, shape: "leaf" },
      { color: PINK, share: 0.15, from: 0.7, to: 1, size: 0.18, shape: "leaf" },
      { color: RED, share: 0.1, from: 0.7, to: 1, size: 0.18, shape: "leaf" },
    ],
  },
  lamp_post: {
    count: 16,
    sound: "glass",
    parts: [
      { color: GLOW, share: 0.4, from: 0.75, to: 0.9, size: 0.18, shape: "shard" },
      { color: IRON, share: 0.45, from: 0, to: 1, size: 0.22, shape: "bar" },
      { color: GOLD, share: 0.15, from: 0.2, to: 0.95, size: 0.12, shape: "clump" },
    ],
  },
  phone_box: {
    count: 20,
    sound: "glass",
    parts: [
      { color: RED, share: 0.6, from: 0, to: 1, size: 0.32, shape: "shard" },
      { color: GLASS, share: 0.3, from: 0.3, to: 0.85, size: 0.18, shape: "shard" },
      { color: IRON, share: 0.1, from: 0, to: 0.2, size: 0.2, shape: "bar" },
    ],
  },
  post_box: {
    count: 12,
    sound: "metal",
    parts: [
      { color: RED, share: 0.8, from: 0.1, to: 1, size: 0.25, shape: "shard" },
      { color: IRON, share: 0.2, from: 0, to: 0.2, size: 0.2, shape: "clump" },
    ],
  },
  bench: {
    count: 12,
    sound: "wood",
    parts: [
      { color: WOOD, share: 0.7, from: 0.4, to: 1, size: 0.3, shape: "splinter" },
      { color: IRON, share: 0.3, from: 0, to: 0.7, size: 0.18, shape: "bar" },
    ],
  },
  bus_stop: {
    count: 20,
    sound: "glass",
    parts: [
      { color: GLASS, share: 0.5, from: 0.2, to: 0.9, size: 0.25, shape: "shard" },
      { color: RED, share: 0.2, from: 0.85, to: 1, size: 0.3, shape: "shard" },
      { color: IRON, share: 0.3, from: 0, to: 1, size: 0.2, shape: "bar" },
    ],
  },
  planter: {
    count: 14,
    sound: "foliage",
    parts: [
      { color: STONE, share: 0.45, from: 0, to: 0.6, size: 0.3, shape: "clump" },
      { color: LEAF, share: 0.35, from: 0.6, to: 1, size: 0.3, shape: "leaf" },
      { color: PINK, share: 0.2, from: 0.7, to: 1, size: 0.18, shape: "leaf" },
    ],
  },
  traffic_light: {
    count: 18,
    sound: "metal",
    parts: [
      { color: IRON, share: 0.45, from: 0, to: 1, size: 0.2, shape: "bar" },
      { color: WHITE, share: 0.3, from: 0.1, to: 0.9, size: 0.18, shape: "shard" },
      { color: RED, share: 0.1, from: 0.82, to: 0.95, size: 0.14, shape: "shard" },
      { color: SIGNAL_AMBER, share: 0.08, from: 0.78, to: 0.9, size: 0.14, shape: "shard" },
      { color: SIGNAL_GREEN, share: 0.07, from: 0.72, to: 0.85, size: 0.14, shape: "shard" },
    ],
  },
  guard_rail: {
    count: 12,
    sound: "metal",
    parts: [
      { color: IRON, share: 0.6, from: 0, to: 1, size: 0.18, shape: "bar" },
      { color: WHITE, share: 0.4, from: 0.8, to: 1, size: 0.2, shape: "bar" },
    ],
  },
  street_sign: {
    count: 10,
    sound: "metal",
    parts: [
      { color: WHITE, share: 0.5, from: 0.88, to: 1, size: 0.24, shape: "shard" },
      { color: IRON, share: 0.5, from: 0, to: 1, size: 0.16, shape: "bar" },
    ],
  },
  banner_pole: {
    count: 16,
    sound: "metal",
    parts: [
      { color: BANNER, share: 0.45, from: 0.5, to: 0.95, size: 0.3, shape: "shard" },
      { color: IRON, share: 0.4, from: 0, to: 1, size: 0.2, shape: "bar" },
      { color: GOLD, share: 0.15, from: 0.5, to: 0.6, size: 0.14, shape: "clump" },
    ],
  },
  bike_rack: {
    count: 8,
    sound: "metal",
    parts: [
      { color: CHROME, share: 0.8, from: 0, to: 1, size: 0.14, shape: "bar" },
      { color: IRON, share: 0.2, from: 0, to: 0.2, size: 0.12, shape: "bar" },
    ],
  },
  cafe_set: {
    count: 14,
    sound: "wood",
    parts: [
      { color: BENCH_WOOD, share: 0.45, from: 0.3, to: 0.85, size: 0.22, shape: "splinter" },
      { color: WHITE, share: 0.3, from: 0.6, to: 0.8, size: 0.22, shape: "shard" },
      { color: IRON, share: 0.25, from: 0, to: 0.6, size: 0.14, shape: "bar" },
    ],
  },
  parasol: {
    count: 14,
    sound: "metal",
    parts: [
      { color: ORANGE, share: 0.4, from: 0.75, to: 1, size: 0.34, shape: "shard" },
      { color: WHITE, share: 0.3, from: 0.75, to: 1, size: 0.3, shape: "shard" },
      { color: CHROME, share: 0.3, from: 0, to: 0.9, size: 0.14, shape: "bar" },
    ],
  },
  a_board: {
    count: 8,
    sound: "wood",
    parts: [
      { color: WOOD, share: 0.55, from: 0, to: 1, size: 0.2, shape: "splinter" },
      { color: CHALK, share: 0.3, from: 0.2, to: 0.85, size: 0.2, shape: "shard" },
      { color: WHITE, share: 0.15, from: 0.3, to: 0.7, size: 0.12, shape: "shard" },
    ],
  },
  crate_stack: {
    count: 14,
    sound: "wood",
    parts: [
      { color: CRATE, share: 0.5, from: 0, to: 1, size: 0.22, shape: "splinter" },
      { color: CRATE_DARK, share: 0.2, from: 0, to: 0.8, size: 0.16, shape: "splinter" },
      { color: TOMATO, share: 0.15, from: 0.5, to: 0.9, size: 0.14, shape: "clump" },
      { color: ORANGE, share: 0.15, from: 0.5, to: 0.9, size: 0.14, shape: "clump" },
    ],
  },
  barrel: {
    count: 12,
    sound: "wood",
    parts: [
      { color: WOOD, share: 0.6, from: 0, to: 1, size: 0.2, shape: "splinter" },
      { color: IRON, share: 0.25, from: 0.1, to: 0.8, size: 0.14, shape: "bar" },
      { color: CRATE_DARK, share: 0.15, from: 0.8, to: 1, size: 0.18, shape: "splinter" },
    ],
  },
  flower_cart: {
    count: 18,
    sound: "wood",
    parts: [
      { color: YELLOW, share: 0.3, from: 0.2, to: 0.7, size: 0.24, shape: "splinter" },
      { color: PINK, share: 0.15, from: 0.6, to: 1, size: 0.18, shape: "leaf" },
      { color: RED, share: 0.15, from: 0.6, to: 1, size: 0.18, shape: "leaf" },
      { color: LEAF, share: 0.15, from: 0.5, to: 0.9, size: 0.2, shape: "leaf" },
      { color: ORANGE, share: 0.15, from: 0.8, to: 1, size: 0.3, shape: "shard" },
      { color: IRON, share: 0.1, from: 0, to: 0.4, size: 0.14, shape: "bar" },
    ],
  },
  rock: { count: 10, sound: "metal", parts: ROCK },
  rock_flat: { count: 8, sound: "metal", parts: ROCK },
  play_slide: {
    count: 22,
    sound: "metal",
    parts: [
      { color: PLAY_BLUE, share: 0.35, from: 0, to: 1, size: 0.22, shape: "bar" },
      { color: RED, share: 0.2, from: 0.75, to: 1, size: 0.3, shape: "shard" },
      { color: LEAF_DARK, share: 0.25, from: 0, to: 0.5, size: 0.3, shape: "clump" },
      { color: GOLD, share: 0.2, from: 0.3, to: 0.7, size: 0.14, shape: "bar" },
    ],
  },
  play_swing: {
    count: 14,
    sound: "metal",
    parts: [
      { color: PLAY_BLUE, share: 0.7, from: 0, to: 1, size: 0.22, shape: "bar" },
      { color: CHALK, share: 0.3, from: 0.1, to: 0.3, size: 0.18, shape: "clump" },
    ],
  },
  play_seesaw: {
    count: 10,
    sound: "metal",
    parts: [
      { color: PLAY_BLUE, share: 0.5, from: 0, to: 1, size: 0.2, shape: "splinter" },
      { color: GOLD, share: 0.5, from: 0.5, to: 1, size: 0.18, shape: "bar" },
    ],
  },
  scaffold: {
    count: 24,
    sound: "metal",
    parts: [
      { color: CHROME, share: 0.45, from: 0, to: 1, size: 0.18, dims: BAR, shape: "bar" },
      { color: HOARDING, share: 0.35, from: 0.5, to: 0.8, size: 0.4, dims: SHARD, shape: "shard" },
      { color: CRATE_DARK, share: 0.2, from: 0.8, to: 1, size: 0.3, shape: "splinter" },
    ],
  },
};

const FRAME = "#2B2F3A";
const PAPER = "#F2E8CF";
const INK = "#1F4FA8";

export type AdBreakKind = "billboard" | "post";

export const AD_BREAK_RECIPES: Record<AdBreakKind, BreakRecipe> = {
  billboard: {
    count: 48,
    sound: "metal",
    parts: [
      { color: PAPER, share: 0.35, from: 0.62, to: 1, size: 1.2, dims: SHARD },
      { color: RED, share: 0.15, from: 0.62, to: 1, size: 1.2, dims: SHARD },
      { color: INK, share: 0.15, from: 0.62, to: 1, size: 1.2, dims: SHARD },
      { color: FRAME, share: 0.35, from: 0, to: 1, size: 2.4, dims: BAR },
    ],
  },
  post: {
    count: 14,
    sound: "metal",
    parts: [
      { color: PAPER, share: 0.4, from: 0.25, to: 1, size: 0.5, dims: SHARD },
      { color: INK, share: 0.2, from: 0.25, to: 1, size: 0.5, dims: SHARD },
      { color: FRAME, share: 0.4, from: 0, to: 1, size: 0.8, dims: BAR },
    ],
  },
};

interface SmashableRecipe {
  count: number;
  height: number;
  sound: CrunchKind;
  parts: readonly ChunkPart[];
}

export const SMASHABLE_BREAKS: Record<SmashableKind, SmashableRecipe> = {
  stall: {
    count: 20,
    height: 2.4,
    sound: "wood",
    parts: [
      { color: WOOD, share: 0.3, from: 0, to: 0.6, size: 0.3, shape: "splinter" },
      { color: WHITE, share: 0.2, from: 0.8, to: 1, size: 0.45, dims: SHARD, shape: "shard" },
      { color: RED, share: 0.2, from: 0.8, to: 1, size: 0.45, dims: SHARD, shape: "shard" },
      { color: TOMATO, share: 0.1, from: 0.35, to: 0.55, size: 0.16, shape: "clump" },
      { color: LEAF, share: 0.1, from: 0.35, to: 0.55, size: 0.16, shape: "leaf" },
      { color: YELLOW, share: 0.1, from: 0.35, to: 0.55, size: 0.16, shape: "clump" },
    ],
  },
  bin: {
    count: 10,
    height: 1,
    sound: "metal",
    parts: [
      { color: CHROME, share: 0.5, from: 0, to: 1, size: 0.22, shape: "shard" },
      { color: IRON, share: 0.3, from: 0, to: 0.4, size: 0.2, shape: "clump" },
      { color: WHITE, share: 0.2, from: 0.6, to: 1, size: 0.14, shape: "shard" },
    ],
  },
  bollard: {
    count: 6,
    height: 1,
    sound: "metal",
    parts: [
      { color: CHROME, share: 0.4, from: 0.3, to: 1, size: 0.18, shape: "bar" },
      { color: IRON, share: 0.4, from: 0, to: 0.6, size: 0.2, shape: "bar" },
      { color: GOLD, share: 0.2, from: 0.8, to: 1, size: 0.12, shape: "clump" },
    ],
  },
  cone: {
    count: 6,
    height: 0.7,
    sound: "wood",
    parts: [
      { color: ORANGE, share: 0.6, from: 0, to: 1, size: 0.2, shape: "shard" },
      { color: WHITE, share: 0.3, from: 0.4, to: 0.8, size: 0.15, shape: "shard" },
      { color: CHALK, share: 0.1, from: 0, to: 0.1, size: 0.3, dims: SHARD, shape: "shard" },
    ],
  },
  barrier: {
    count: 10,
    height: 1.1,
    sound: "wood",
    parts: [
      { color: RED, share: 0.45, from: 0.4, to: 1, size: 0.35, dims: SHARD, shape: "splinter" },
      { color: WHITE, share: 0.4, from: 0.4, to: 1, size: 0.35, dims: SHARD, shape: "splinter" },
      { color: IRON, share: 0.15, from: 0, to: 0.5, size: 0.3, dims: BAR, shape: "bar" },
    ],
  },
  bump_sign: {
    count: 12,
    height: 3,
    sound: "metal",
    parts: [
      { color: IRON, share: 0.4, from: 0, to: 1, size: 0.3, dims: BAR, shape: "bar" },
      { color: WHITE, share: 0.35, from: 0.6, to: 1, size: 0.35, dims: SHARD, shape: "shard" },
      { color: RED, share: 0.25, from: 0.75, to: 1, size: 0.3, dims: SHARD, shape: "shard" },
    ],
  },
  road_end_sign: {
    count: 12,
    height: 3,
    sound: "metal",
    parts: [
      { color: IRON, share: 0.4, from: 0, to: 1, size: 0.3, dims: BAR, shape: "bar" },
      {
        color: AUTUMN_LIGHT,
        share: 0.35,
        from: 0.55,
        to: 1,
        size: 0.35,
        dims: SHARD,
        shape: "shard",
      },
      { color: RED, share: 0.25, from: 0.75, to: 1, size: 0.3, dims: SHARD, shape: "shard" },
    ],
  },
};

export const MIN_CHUNKS = 4;
export const DEBRIS_LEAD = 5;
export const DEBRIS_LIFE = [15, 7] as const;

export interface Chunk {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: ColorRepresentation;
  size: number;
  life: number;
  dims?: ChunkDims;
  shape?: DebrisShape;
  gravity?: number;
}

export interface Impact {
  x: number;
  y: number;
  base: number;
  culprit?: Mover;
}

export interface AdImpact extends Impact {
  heading: number;
}

interface Spread {
  height: number;
  halfSpan: number;
  heading: number;
}

const budgeted = (count: number, budget: number): number =>
  Math.max(MIN_CHUNKS, Math.round(count * budget));

export function chunkCount(kind: SolidKind, budget: number): number {
  return budgeted(BREAK_RECIPES[kind].count, budget);
}

export function shatterChunks(
  kind: SolidKind,
  impact: Impact,
  budget: number,
  random: () => number,
  size: number,
): Chunk[] {
  const spread = { height: PROP_BODIES[kind].height * size, halfSpan: 0, heading: 0 };
  return spray(BREAK_RECIPES[kind].parts, chunkCount(kind, budget), spread, impact, random, size);
}

export function adChunkCount(kind: AdBreakKind, budget: number): number {
  return budgeted(AD_BREAK_RECIPES[kind].count, budget);
}

export function shatterAdChunks(
  kind: AdBreakKind,
  impact: AdImpact,
  budget: number,
  random: () => number,
): Chunk[] {
  const face = AD_FACES[kind];
  const spread = {
    height: face.elevation + face.height,
    halfSpan: face.width / 2,
    heading: impact.heading,
  };
  return spray(AD_BREAK_RECIPES[kind].parts, adChunkCount(kind, budget), spread, impact, random, 1);
}

export function shatterSmashableChunks(
  kind: SmashableKind,
  impact: Impact,
  budget: number,
  random: () => number,
): Chunk[] {
  const { count, height, parts } = SMASHABLE_BREAKS[kind];
  const spread = { height, halfSpan: 0, heading: 0 };
  return spray(parts, budgeted(count, budget), spread, impact, random, 1);
}

export function debrisCarry({ x, y, culprit }: Impact): { vx: number; vy: number } {
  if (!culprit) return { vx: 0, vy: 0 };
  const speed = Math.hypot(culprit.vx, culprit.vy);
  const dx = speed > 0 ? culprit.vx : x - culprit.x;
  const dy = speed > 0 ? culprit.vy : y - culprit.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { vx: 0, vy: 0 };
  const carried = (speed + DEBRIS_LEAD) / length;
  return { vx: dx * carried, vy: dy * carried };
}

function spray(
  parts: readonly ChunkPart[],
  count: number,
  { height, halfSpan, heading }: Spread,
  impact: Impact,
  random: () => number,
  size: number,
): Chunk[] {
  const alongX = -Math.sin(heading);
  const alongY = Math.cos(heading);
  const carry = debrisCarry(impact);
  const chunks: Chunk[] = [];
  let cursor = 0;
  for (const part of parts) {
    cursor += part.share;
    const until = Math.round(cursor * count);
    while (chunks.length < until) {
      const angle = random() * Math.PI * 2;
      const outward = 2 + random() * 4;
      const band = part.from + (part.to - part.from) * random();
      const along = halfSpan > 0 ? (random() * 2 - 1) * halfSpan : 0;
      chunks.push({
        x: impact.x + Math.cos(angle) * 0.4 + alongX * along,
        y: impact.y + Math.sin(angle) * 0.4 + alongY * along,
        z: impact.base + height * band,
        vx: carry.vx + Math.cos(angle) * outward,
        vy: carry.vy + Math.sin(angle) * outward,
        vz: 3 + random() * 5,
        color: part.color,
        size: part.size * size * (0.7 + random() * 0.6),
        life: DEBRIS_LIFE[0] + random() * DEBRIS_LIFE[1],
        dims: part.dims,
        shape: part.shape,
      });
    }
  }
  return chunks;
}

export function growScale(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const overshoot = 1.70158;
  const u = t - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}

export interface ShatterTick {
  growing: { index: number; scale: number }[];
  restored: number[];
}

export class ShatterClock {
  private readonly brokenAt = new Map<number, number>();

  break(index: number, now: number): boolean {
    if (this.brokenAt.has(index)) return false;
    this.brokenAt.set(index, now);
    return true;
  }

  has(index: number): boolean {
    return this.brokenAt.has(index);
  }

  get count(): number {
    return this.brokenAt.size;
  }

  clear(): number[] {
    const broken = [...this.brokenAt.keys()];
    this.brokenAt.clear();
    return broken;
  }

  tick(now: number): ShatterTick {
    const tick: ShatterTick = { growing: [], restored: [] };
    for (const [index, at] of this.brokenAt) {
      const grown = (now - at - REGROW_SECONDS) / GROW_SECONDS;
      if (grown < 0) continue;
      if (grown >= 1) {
        this.brokenAt.delete(index);
        tick.restored.push(index);
      } else {
        tick.growing.push({ index, scale: growScale(grown) });
      }
    }
    return tick;
  }
}
