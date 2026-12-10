import { FIGURE_SCALE } from "./crowd.ts";
import { DISMISS_SECONDS, LEAP_SECONDS, RECOVER_SECONDS, type Mood } from "./crowdMood.ts";
import { restRows, type PoseRows } from "./instanceLayer.ts";
import { CROWD_FIGURES } from "./models/library.ts";
import type { ParkPerson } from "./parkCrowd.ts";

export const CLIP_LOOPS = {
  idle_a: true,
  idle_b: true,
  walk_a: true,
  walk_b: true,
  walk_f: true,
  walk_drunk: true,
  jog: true,
  run_a: true,
  run_b: true,
  chat_a: true,
  chat_b: true,
  chat_c: true,
  hail: true,
  cheer_a: true,
  cheer_b: true,
  leap: false,
  recover: false,
  leap_run: false,
  recover_run: false,
  dismiss: false,
  sit: false,
  bench_a: true,
  bench_b: true,
  bench_laugh: true,
  bench_clap: true,
  floor_idle: true,
  floor_pose: false,
  situps: true,
  stretch: true,
  dance_twist: true,
  dance_break: true,
} as const;
export type ClipName = keyof typeof CLIP_LOOPS;
export const CLIP_NAMES = Object.keys(CLIP_LOOPS) as ClipName[];

export type Gait = "stroll" | "walk" | "brisk" | "run";
export const CLIP_STRIDE = {
  walk_a: 1.14 * FIGURE_SCALE,
  walk_b: 1.24 * FIGURE_SCALE,
  walk_f: 1.01 * FIGURE_SCALE,
  walk_drunk: 1.77 * FIGURE_SCALE,
  jog: 3.45 * FIGURE_SCALE,
  run_a: 1.46 * FIGURE_SCALE,
  run_b: 2.26 * FIGURE_SCALE,
} as const satisfies Partial<Record<ClipName, number>>;
export type GaitClip = keyof typeof CLIP_STRIDE;
export const CHAIR_SEAT = 0.42 * FIGURE_SCALE;
export const DRUNK_SHARE = 40;
const IDLES = ["idle_a", "idle_b"] as const;
const CHATS = ["chat_a", "chat_b", "chat_c"] as const;
const CHEERS = ["cheer_a", "cheer_b"] as const;
const BENCHES = ["bench_a", "bench_b", "bench_laugh"] as const;
const LAWNS = ["floor_idle", "floor_pose"] as const;
const EXERCISES = ["situps", "stretch"] as const;
const DANCES = ["dance_twist", "dance_break"] as const;
const MEN_WALKS = ["walk_a", "walk_b"] as const;
const BRISKS = ["jog", "run_a"] as const;
const WOMEN = CROWD_FIGURES.map((name) => name.endsWith("_woman"));

export interface Who {
  variant: number;
  look: number;
}

function pick<T>(clips: readonly T[], look: number): T {
  return clips[look % clips.length]!;
}

export function idleClip(look: number): ClipName {
  return pick(IDLES, look);
}

export function chatClip(look: number): ClipName {
  return pick(CHATS, look);
}

function watchClip(look: number): ClipName {
  const turn = look % 3;
  return turn === 0 ? pick(CHEERS, look) : turn === 1 ? chatClip(look) : idleClip(look);
}

export function gaitClip(gait: Gait, { variant, look }: Who): GaitClip {
  if (gait === "run") return "run_b";
  if (gait === "brisk") return pick(BRISKS, look);
  if (look % DRUNK_SHARE === DRUNK_SHARE - 1) return "walk_drunk";
  return WOMEN[variant % WOMEN.length] ? "walk_f" : pick(MEN_WALKS, look);
}

export function parkGaitClip(person: Pick<ParkPerson, "activity" | "gait"> & Who): GaitClip {
  return person.activity === "jog" ? "jog" : gaitClip(person.gait ?? "walk", person);
}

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
  return { clip: "idle_a", phase: 0, other: "idle_a", otherPhase: 0, share: 0 };
}

function framePosition(name: ClipName, { frames }: ClipRows, phase: number): number {
  if (CLIP_LOOPS[name]) return (phase - Math.floor(phase)) * frames;
  return Math.min(1, Math.max(0, phase)) * (frames - 1);
}

function wrapped(name: ClipName, { frames }: ClipRows, frame: number): number {
  return CLIP_LOOPS[name] ? frame % frames : Math.min(frame, frames - 1);
}

const keys = { a: 0, b: 0, mix: 0 };

function keysAt(table: ClipTable, name: ClipName, phase: number): typeof keys {
  const rows = table.clips[name];
  const position = framePosition(name, rows, phase);
  const frame = wrapped(name, rows, Math.floor(position));
  keys.a = rows.start + frame;
  keys.b = rows.start + wrapped(name, rows, frame + 1);
  keys.mix = position - Math.floor(position);
  return keys;
}

export function motionRows(table: ClipTable, motion: Motion, out: PoseRows = restRows()): PoseRows {
  const blended = motion.share > 0 && motion.share < 1;
  const whole = motion.share >= 1;
  const first = keysAt(
    table,
    whole ? motion.other : motion.clip,
    whole ? motion.otherPhase : motion.phase,
  );
  out.a = first.a;
  out.b = first.b;
  out.mix = first.mix;
  out.share = blended ? motion.share : 0;
  const second = blended ? keysAt(table, motion.other, motion.otherPhase) : first;
  out.otherA = second.a;
  out.otherB = second.b;
  out.otherMix = second.mix;
  return out;
}

export const FADE_SECONDS = 0.25;
const FADE_MEMORY_SECONDS = 1;

interface Fade {
  clip: ClipName;
  phase: number;
  other: ClipName;
  from: ClipName;
  fromPhase: number;
  since: number;
  seen: number;
}

/**
 * Cross-fades each person from the clip they were in to the one they switch to.
 *
 * A person's lead clip is the one with the larger share. When the lead becomes a clip that was
 * not part of the previous frame's pose (a cut: idle to cheer, walk to leap), the old lead is
 * frozen at its last phase and faded out over `FADE_SECONDS`. A lead that changes inside a blend
 * the motion already makes (walking off from a stand) is left alone.
 */
export class ClipFades {
  private readonly people = new Map<number, Fade>();

  apply(id: number, motion: Motion, now: number): Motion {
    const second = motion.share >= 0.5;
    const lead = second ? motion.other : motion.clip;
    const phase = second ? motion.otherPhase : motion.phase;
    const other = second ? motion.clip : motion.other;
    const known = this.people.get(id);
    if (!known) {
      this.people.set(id, {
        clip: lead,
        phase,
        other,
        from: lead,
        fromPhase: phase,
        since: -Infinity,
        seen: now,
      });
      return motion;
    }
    if (lead !== known.clip && lead !== known.other) {
      known.from = known.clip;
      known.fromPhase = known.phase;
      known.since = now;
    }
    known.clip = lead;
    known.phase = phase;
    known.other = other;
    known.seen = now;
    const done = (now - known.since) / FADE_SECONDS;
    if (done >= 1) return motion;
    motion.clip = lead;
    motion.phase = phase;
    motion.other = known.from;
    motion.otherPhase = known.fromPhase;
    motion.share = 1 - done * done * (3 - 2 * done);
    return motion;
  }

  prune(now: number): void {
    for (const [id, { seen }] of this.people) {
      if (now - seen > FADE_MEMORY_SECONDS) this.people.delete(id);
    }
  }
}

export const TURN_RATE = 5;

/**
 * Turns each person towards the way they should face at no more than `TURN_RATE` radians a
 * second, so a walker who turns back or a stander who looks at the cab swings round instead of
 * snapping. A person first seen, or unseen for longer than the fades remember, faces their way at once.
 */
export class Turns {
  private readonly people = new Map<number, { yaw: number; seen: number }>();

  apply(id: number, yaw: number, now: number): number {
    const known = this.people.get(id);
    if (!known) {
      this.people.set(id, { yaw, seen: now });
      return yaw;
    }
    const reach = TURN_RATE * Math.max(0, now - known.seen);
    const off = Math.atan2(Math.sin(yaw - known.yaw), Math.cos(yaw - known.yaw));
    known.yaw += Math.max(-reach, Math.min(reach, off));
    known.seen = now;
    return known.yaw;
  }

  prune(now: number): void {
    for (const [id, { seen }] of this.people) {
      if (now - seen > FADE_MEMORY_SECONDS) this.people.delete(id);
    }
  }
}

function only(out: Motion, clip: ClipName, phase: number): Motion {
  out.clip = clip;
  out.phase = phase;
  out.other = clip;
  out.otherPhase = phase;
  out.share = 0;
  return out;
}

function looped(table: ClipTable, out: Motion, clip: ClipName, time: number): Motion {
  return only(out, clip, time / table.clips[clip].seconds);
}

export function figureMotion(
  table: ClipTable,
  mood: Mood,
  who: Who & { runner?: boolean },
  time: number,
  age: number,
  walked: number,
  out: Motion = idleMotion(),
): Motion {
  const leap = who.runner ? "leap_run" : "leap";
  const recover = who.runner ? "recover_run" : "recover";
  switch (mood) {
    case "scatter":
      return age < LEAP_SECONDS
        ? only(out, leap, age / LEAP_SECONDS)
        : only(out, recover, (age - LEAP_SECONDS) / RECOVER_SECONDS);
    case "leap":
      return only(out, leap, age / LEAP_SECONDS);
    case "dismiss":
      return only(out, "dismiss", (age - LEAP_SECONDS - RECOVER_SECONDS) / DISMISS_SECONDS);
    case "walk": {
      const clip = gaitClip("walk", who);
      only(out, clip, walked / CLIP_STRIDE[clip]);
      out.other = recover;
      out.otherPhase = 1;
      out.share = Math.max(0, 1 - walked / RETURN_BLEND_METRES);
      return out;
    }
    case "idle":
      return looped(table, out, idleClip(who.look), time);
    case "chat":
      return looped(table, out, chatClip(who.look), time);
    case "cheer":
      return looped(table, out, pick(CHEERS, who.look), time);
    case "hail":
      return looped(table, out, "hail", time);
  }
}

export function benchClap(table: ClipTable, time: number, out: Motion = idleMotion()): Motion {
  return looped(table, out, "bench_clap", time);
}

export function strollMotion(
  table: ClipTable,
  standing: ClipName,
  time: number,
  gait: GaitClip,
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
  person: Pick<ParkPerson, "activity" | "gait" | "cycles" | "look" | "variant">,
  time: number,
  out: Motion = idleMotion(),
): Motion {
  const { look } = person;
  switch (person.activity) {
    case "bench":
      return looped(table, out, pick(BENCHES, look), time);
    case "lawn":
      return looped(table, out, pick(LAWNS, look), time);
    case "exercise":
      return looped(table, out, pick(EXERCISES, look), time);
    case "dance":
      return looped(table, out, pick(DANCES, look), time);
    case "stroll":
    case "jog":
      return only(out, parkGaitClip(person), person.cycles);
    case "chat":
      return looped(table, out, chatClip(look), time);
    case "play":
      return looped(table, out, watchClip(look), time);
  }
}

const GOLDEN = 0.618034;
const PROTEST_RATE_MIN = 0.9;
const PROTEST_RATE_SPAN = 0.2;
const PROTEST_RATE_STEPS = 5;

function protestClip(look: number, placard: boolean): ClipName {
  if (placard) return "cheer_a";
  switch (look % 6) {
    case 0:
    case 3:
      return "cheer_a";
    case 1:
      return "cheer_b";
    case 2:
      return "hail";
    default:
      return chatClip(look);
  }
}

export function protestMotion(
  table: ClipTable,
  look: number,
  time: number,
  placard = false,
  out: Motion = idleMotion(),
): Motion {
  const clip = protestClip(look, placard);
  const offset = (look * GOLDEN) % 1;
  const rate =
    PROTEST_RATE_MIN + ((look % PROTEST_RATE_STEPS) / (PROTEST_RATE_STEPS - 1)) * PROTEST_RATE_SPAN;
  return only(out, clip, offset + (time * rate) / table.clips[clip].seconds);
}
