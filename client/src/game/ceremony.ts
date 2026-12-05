import { CHASE_FRAMINGS } from "../render/chaseCamera.ts";

export type CeremonyKind = "first" | "next";

export interface CeremonyPlan {
  beats: readonly string[];
  beatSeconds: number;
  goHold: number;
  swoopSeconds: number;
  lockInput: boolean;
}

export interface CeremonyBeat {
  index: number;
  label: string;
  go: boolean;
}

export interface CeremonyFrame {
  beat: CeremonyBeat | undefined;
  swoop: number | undefined;
  inputLocked: boolean;
  done: boolean;
}

export interface SwoopPose {
  angle: number;
  height: number;
  distance: number;
  blend: number;
}

export const GO = "GO!";
const COUNTDOWN = ["3", "2", "1", GO];
const BEAT_SECONDS = 0.4;
const GO_HOLD = 0.75;
const FIRST_SWOOP = 1.5;
const NEXT_SWOOP = 0.9;
const START_ANGLE = 1.9;
const END_ANGLE = Math.PI;
const START_HEIGHT = 24;
const END_HEIGHT = CHASE_FRAMINGS.close.height;
const START_DISTANCE = 6;
const END_DISTANCE = CHASE_FRAMINGS.close.distance;
const HANDOVER_START = 0.55;
const HANDOVER_END = 0.8;

export function ceremonyPlan(kind: CeremonyKind, reducedMotion: boolean): CeremonyPlan {
  const first = kind === "first";
  return {
    beats: first ? COUNTDOWN : [GO],
    beatSeconds: BEAT_SECONDS,
    goHold: GO_HOLD,
    swoopSeconds: reducedMotion ? 0 : first ? FIRST_SWOOP : NEXT_SWOOP,
    lockInput: first,
  };
}

export function goAt(plan: CeremonyPlan): number {
  return (plan.beats.length - 1) * plan.beatSeconds;
}

export function ceremonyFrame(plan: CeremonyPlan, elapsed: number): CeremonyFrame {
  const go = goAt(plan);
  const end = Math.max(go + plan.goHold, plan.swoopSeconds);
  const index = Math.min(
    plan.beats.length - 1,
    Math.floor(Math.max(0, elapsed) / plan.beatSeconds),
  );
  const showing = elapsed >= 0 && elapsed < go + plan.goHold;
  return {
    beat: showing
      ? { index, label: plan.beats[index]!, go: index === plan.beats.length - 1 }
      : undefined,
    swoop:
      plan.swoopSeconds > 0 && elapsed < plan.swoopSeconds
        ? Math.max(0, elapsed) / plan.swoopSeconds
        : undefined,
    inputLocked: plan.lockInput && elapsed < go,
    done: elapsed >= end,
  };
}

function smoothstep(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function swoopPose(progress: number): SwoopPose {
  const eased = smoothstep(progress);
  return {
    angle: lerp(START_ANGLE, END_ANGLE, eased),
    height: lerp(START_HEIGHT, END_HEIGHT, eased),
    distance: lerp(START_DISTANCE, END_DISTANCE, eased),
    blend: smoothstep((progress - HANDOVER_START) / (HANDOVER_END - HANDOVER_START)),
  };
}

const PUNCH_IN = 0.12;
const PUNCH_HOLD = 0.25;
const PUNCH_OUT = 0.55;

export function punchEnvelope(elapsed: number): number {
  if (elapsed < 0) return 0;
  if (elapsed < PUNCH_IN) return smoothstep(elapsed / PUNCH_IN);
  if (elapsed < PUNCH_IN + PUNCH_HOLD) return 1;
  return 1 - smoothstep((elapsed - PUNCH_IN - PUNCH_HOLD) / PUNCH_OUT);
}
