import type { Vec2 } from "./city.ts";
import type { CarState, StepResult } from "./physics.ts";

export const SCHOOL_LEVEL_ID = "school";

export const SCHOOL = {
  coinsPerStar: 10,
  maxStars: 3,
  countdownSeconds: 3,
  ringRadius: 6,
  stopSpeed: 1.5,
  maxJumpDistance: 200,
  walletReason: "school",
} as const;

export const LESSON_IDS = ["drift-slalom", "bridge-jump", "three-fares"] as const;
export type LessonId = (typeof LESSON_IDS)[number];

export interface LessonPose {
  position: Vec2;
  heading: number;
}

export interface LessonGate {
  left: Vec2;
  right: Vec2;
}

export interface LessonFare {
  pickup: Vec2;
  dropoff: Vec2;
}

export type StarThresholds = readonly [number, number, number];

interface LessonBase {
  id: LessonId;
  name: string;
  instruction: string;
  start: LessonPose;
  timeLimit: number;
  thresholds: StarThresholds;
}

export interface SlalomLesson extends LessonBase {
  kind: "slalom";
  gates: readonly LessonGate[];
}

export interface JumpLesson extends LessonBase {
  kind: "jump";
  lip: Vec2;
  direction: number;
}

export interface FaresLesson extends LessonBase {
  kind: "fares";
  fares: readonly LessonFare[];
}

export type Lesson = SlalomLesson | JumpLesson | FaresLesson;

export type LessonEvent =
  "gateHit" | "gateMiss" | "pickup" | "dropoff" | "launch" | "landed" | "finished" | "timeout";

export interface LessonRun {
  readonly lesson: Lesson;
  elapsed: number;
  done: boolean;
  score: number | null;
  step: number;
  hits: number;
}

export function isLessonId(value: string): value is LessonId {
  return (LESSON_IDS as readonly string[]).includes(value);
}

export function maxScore(lesson: Lesson): number {
  if (lesson.kind === "slalom") return lesson.gates.length;
  if (lesson.kind === "jump") return SCHOOL.maxJumpDistance;
  return lesson.timeLimit;
}

export function isPossibleScore(lesson: Lesson, score: number): boolean {
  if (!Number.isFinite(score) || score < 0 || score > maxScore(lesson)) return false;
  return lesson.kind !== "slalom" || Number.isInteger(score);
}

export function starsFor(lesson: Lesson, score: number): number {
  return lesson.thresholds.filter((threshold) => score >= threshold).length;
}

export function startLessonRun(lesson: Lesson): LessonRun {
  return { lesson, elapsed: 0, done: false, score: null, step: 0, hits: 0 };
}

export function advanceLessonRun(
  _run: LessonRun,
  _previous: Pick<CarState, "x" | "y">,
  _car: CarState,
  _result: StepResult,
  _dt: number,
): LessonEvent | null {
  throw new Error("advanceLessonRun: not implemented");
}

export function lessonTarget(_run: LessonRun): Vec2 | null {
  throw new Error("lessonTarget: not implemented");
}

export function lessonReadout(_run: LessonRun): string {
  throw new Error("lessonReadout: not implemented");
}

export function describeScore(_lesson: Lesson, _score: number | null): string {
  throw new Error("describeScore: not implemented");
}
