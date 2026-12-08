import { FIGURE_SCALE } from "./crowd.ts";
import { LEAP_SECONDS, RECOVER_SECONDS, type Mood } from "./crowdMood.ts";
import type { PoseRows } from "./instanceLayer.ts";
import type { ParkPerson } from "./parkCrowd.ts";

export const CLIP_LOOPS = {
  idle: true,
  walk: true,
  stroll: true,
  brisk: true,
  run: true,
  chat: true,
  hail: true,
  cheer: true,
  leap: false,
  recover: false,
  sit: false,
} as const;
export type ClipName = keyof typeof CLIP_LOOPS;
export const CLIP_NAMES = Object.keys(CLIP_LOOPS) as ClipName[];

export type Gait = "stroll" | "walk" | "brisk" | "run";
export const GAIT_STRIDE: Readonly<Record<Gait, number>> = {
  stroll: 0.8 * FIGURE_SCALE,
  walk: FIGURE_SCALE,
  brisk: 1.15 * FIGURE_SCALE,
  run: 2.1 * FIGURE_SCALE,
};
const GAIT_TOP_SPEED: readonly (readonly [Gait, number])[] = [
  ["stroll", 1],
  ["walk", 1.55],
  ["brisk", 2.6],
];

const GAIT_ORDER: readonly Gait[] = ["stroll", "walk", "brisk", "run"];
export const GAIT_HYSTERESIS = 0.15;
export const GAIT_HOLD = 0.5;

export function gaitFor(speed: number): Gait {
  for (const [gait, top] of GAIT_TOP_SPEED) if (speed < top) return gait;
  return "run";
}

export function nextGait(current: Gait, held: number, speed: number): Gait {
  if (held < GAIT_HOLD) return current;
  const rank = GAIT_ORDER.indexOf(current);
  const up = gaitFor(speed);
  if (GAIT_ORDER.indexOf(up) >= rank) return up;
  const down = gaitFor(speed + GAIT_HYSTERESIS);
  return GAIT_ORDER.indexOf(down) < rank ? down : current;
}
const RETURN_BLEND_METRES = 0.4;

export interface ClipRows {
  start: number;
  frames: number;
  seconds: number;
}

export interface ClipTable {
  clips: Record<ClipName, ClipRows>;
  rows: number;
}

export interface SampledClip {
  name: ClipName;
  frames: number;
  seconds: number;
}

export interface Motion {
  clip: ClipName;
  phase: number;
  other: ClipName;
  otherPhase: number;
  share: number;
}

export function clipFrames(name: ClipName, keys: number): number {
  return CLIP_LOOPS[name] ? keys - 1 : keys;
}

export function layoutClips(sampled: readonly SampledClip[]): ClipTable {
  const clips = {} as Record<ClipName, ClipRows>;
  let rows = 0;
  for (const { name, frames, seconds } of sampled) {
    clips[name] = { start: rows, frames, seconds };
    rows += frames;
  }
  const missing = CLIP_NAMES.filter((name) => !clips[name]);
  for (const name of missing) clips[name] = { start: rows, frames: 1, seconds: 1 };
  return { clips, rows: rows + (missing.length > 0 ? 1 : 0) };
}

export function idleMotion(): Motion {
  return { clip: "idle", phase: 0, other: "idle", otherPhase: 0, share: 0 };
}

function framePosition(name: ClipName, { frames }: ClipRows, phase: number): number {
  if (CLIP_LOOPS[name]) return (phase - Math.floor(phase)) * frames;
  return Math.min(1, Math.max(0, phase)) * (frames - 1);
}

function wrapped(name: ClipName, { frames }: ClipRows, frame: number): number {
  return CLIP_LOOPS[name] ? frame % frames : Math.min(frame, frames - 1);
}

function nearestRow(table: ClipTable, name: ClipName, phase: number): number {
  const rows = table.clips[name];
  return rows.start + wrapped(name, rows, Math.round(framePosition(name, rows, phase)));
}

export function motionRows(
  table: ClipTable,
  motion: Motion,
  out: PoseRows = { a: 0, b: 0, mix: 0 },
): PoseRows {
  if (motion.share > 0 && motion.share < 1) {
    out.a = nearestRow(table, motion.clip, motion.phase);
    out.b = nearestRow(table, motion.other, motion.otherPhase);
    out.mix = motion.share;
    return out;
  }
  const name = motion.share >= 1 ? motion.other : motion.clip;
  const rows = table.clips[name];
  const position = framePosition(name, rows, motion.share >= 1 ? motion.otherPhase : motion.phase);
  const frame = wrapped(name, rows, Math.floor(position));
  out.a = rows.start + frame;
  out.b = rows.start + wrapped(name, rows, frame + 1);
  out.mix = position - Math.floor(position);
  return out;
}

function only(out: Motion, clip: ClipName, phase: number): Motion {
  out.clip = clip;
  out.phase = phase;
  out.other = clip;
  out.otherPhase = phase;
  out.share = 0;
  return out;
}

export function figureMotion(
  table: ClipTable,
  mood: Mood,
  time: number,
  age: number,
  walked: number,
  out: Motion = idleMotion(),
): Motion {
  switch (mood) {
    case "scatter":
      return age < LEAP_SECONDS
        ? only(out, "leap", age / LEAP_SECONDS)
        : only(out, "recover", (age - LEAP_SECONDS) / RECOVER_SECONDS);
    case "leap":
      return only(out, "leap", age / LEAP_SECONDS);
    case "walk":
      only(out, "walk", walked / GAIT_STRIDE.walk);
      out.other = "recover";
      out.otherPhase = 1;
      out.share = Math.max(0, 1 - walked / RETURN_BLEND_METRES);
      return out;
    default:
      return only(out, mood, time / table.clips[mood].seconds);
  }
}

export function strollMotion(
  table: ClipTable,
  standing: "idle" | "chat",
  time: number,
  gait: Gait,
  cycles: number,
  stepping: number,
  out: Motion = idleMotion(),
): Motion {
  const stood = time / table.clips[standing].seconds;
  if (stepping <= 0) return only(out, standing, stood);
  only(out, gait, cycles);
  out.other = standing;
  out.otherPhase = stood;
  out.share = Math.max(0, 1 - stepping);
  return out;
}

export function parkMotion(
  table: ClipTable,
  person: Pick<ParkPerson, "activity" | "gait" | "cycles" | "look">,
  time: number,
  out: Motion = idleMotion(),
): Motion {
  switch (person.activity) {
    case "bench":
    case "lawn":
      return only(out, "sit", 0);
    case "stroll":
    case "jog":
      return only(out, person.gait ?? "walk", person.cycles);
    case "chat":
      return only(out, "chat", time / table.clips.chat.seconds);
    case "play":
      return person.look % 3 === 0
        ? only(out, "cheer", time / table.clips.cheer.seconds)
        : only(out, "idle", time / table.clips.idle.seconds);
    case "idle":
      return only(out, "idle", time / table.clips.idle.seconds);
  }
}

const GOLDEN = 0.618034;

export function protestMotion(look: number): Motion {
  return only(idleMotion(), look % 3 === 0 ? "cheer" : "chat", (look * GOLDEN) % 1);
}
