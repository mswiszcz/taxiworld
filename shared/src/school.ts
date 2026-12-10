import type { Vec2 } from "./city.ts";
import { CITIES, PUBLIC_CITIES } from "./constants.ts";
import { speedOf, type CarState, type StepResult } from "./physics.ts";

export const SCHOOL_LEVEL_ID = "school";

export const LEVEL_IDS = [...CITIES, SCHOOL_LEVEL_ID] as const;
export type LevelId = (typeof LEVEL_IDS)[number];

export const DATA_LEVEL_IDS = [...PUBLIC_CITIES, SCHOOL_LEVEL_ID] as const;
export type DataLevelId = (typeof DATA_LEVEL_IDS)[number];

export const COMPACT_PACK_DISTRICTS = ["london-westminster"] as const;
export const PACK_LEVEL_IDS = [...DATA_LEVEL_IDS, ...COMPACT_PACK_DISTRICTS] as const;
export type PackLevelId = (typeof PACK_LEVEL_IDS)[number];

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

type Point = Pick<CarState, "x" | "y">;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function withinBounds(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    Math.min(a[0], b[0]) <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] &&
    p[1] <= Math.max(a[1], b[1])
  );
}

function segmentsIntersect(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): boolean {
  const d1 = orientation(q1, q2, p1);
  const d2 = orientation(q1, q2, p2);
  const d3 = orientation(p1, p2, q1);
  const d4 = orientation(p1, p2, q2);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  if (d1 === 0 && withinBounds(q1, q2, p1)) return true;
  if (d2 === 0 && withinBounds(q1, q2, p2)) return true;
  if (d3 === 0 && withinBounds(p1, p2, q1)) return true;
  return d4 === 0 && withinBounds(p1, p2, q2);
}

export function crossesGate(previous: Point, car: Point, gate: LessonGate): boolean {
  if (previous.x === car.x && previous.y === car.y) return false;
  return segmentsIntersect([previous.x, previous.y], [car.x, car.y], gate.left, gate.right);
}

function gateMidpoint(gate: LessonGate): Vec2 {
  return [(gate.left[0] + gate.right[0]) / 2, (gate.left[1] + gate.right[1]) / 2];
}

function fareTarget(run: LessonRun, lesson: FaresLesson): Vec2 | null {
  const fare = lesson.fares[Math.floor(run.step / 2)];
  if (!fare) return null;
  return run.step % 2 === 0 ? fare.pickup : fare.dropoff;
}

function isStopped(car: CarState, target: Vec2): boolean {
  const distance = Math.hypot(car.x - target[0], car.y - target[1]);
  return distance <= SCHOOL.ringRadius && speedOf(car) <= SCHOOL.stopSpeed && !car.airborne;
}

function finish(run: LessonRun, score: number | null): void {
  run.done = true;
  run.score = score;
}

function advanceSlalom(
  run: LessonRun,
  lesson: SlalomLesson,
  previous: Point,
  car: CarState,
): LessonEvent | null {
  const index = lesson.gates.findIndex(
    (gate, gateIndex) => gateIndex >= run.step && crossesGate(previous, car, gate),
  );
  if (index === -1) return null;
  let event: LessonEvent = "gateMiss";
  if (car.drifting) {
    run.hits += 1;
    event = "gateHit";
  }
  run.step = index + 1;
  if (run.step === lesson.gates.length) {
    finish(run, run.hits);
    return "finished";
  }
  return event;
}

function advanceJump(
  run: LessonRun,
  lesson: JumpLesson,
  car: CarState,
  result: StepResult,
): LessonEvent | null {
  if (run.step === 0) {
    if (!result.launched) return null;
    run.step = 1;
    return "launch";
  }
  if (!result.landed) return null;
  const [lipX, lipY] = lesson.lip;
  const distance =
    (car.x - lipX) * Math.cos(lesson.direction) + (car.y - lipY) * Math.sin(lesson.direction);
  if (distance < 1) {
    run.step = 0;
    return null;
  }
  finish(run, Math.min(SCHOOL.maxJumpDistance, round1(distance)));
  return "landed";
}

function advanceFares(run: LessonRun, lesson: FaresLesson, car: CarState): LessonEvent | null {
  const target = fareTarget(run, lesson);
  if (!target || !isStopped(car, target)) return null;
  const event: LessonEvent = run.step % 2 === 0 ? "pickup" : "dropoff";
  run.step += 1;
  if (run.step === lesson.fares.length * 2) {
    finish(run, Math.max(0, round1(lesson.timeLimit - run.elapsed)));
    return "finished";
  }
  return event;
}

function advanceByKind(
  run: LessonRun,
  previous: Point,
  car: CarState,
  result: StepResult,
): LessonEvent | null {
  const { lesson } = run;
  if (lesson.kind === "slalom") return advanceSlalom(run, lesson, previous, car);
  if (lesson.kind === "jump") return advanceJump(run, lesson, car, result);
  return advanceFares(run, lesson, car);
}

function timeoutEvent(run: LessonRun): LessonEvent | null {
  const { lesson } = run;
  if (run.done || run.elapsed < lesson.timeLimit) return null;
  if (lesson.kind === "jump" && run.step !== 0) return null;
  finish(run, lesson.kind === "slalom" ? run.hits : null);
  return "timeout";
}

export function advanceLessonRun(
  run: LessonRun,
  previous: Point,
  car: CarState,
  result: StepResult,
  dt: number,
): LessonEvent | null {
  if (run.done) return null;
  run.elapsed += dt;
  const event = advanceByKind(run, previous, car, result);
  return timeoutEvent(run) ?? event;
}

export function lessonTarget(run: LessonRun): Vec2 | null {
  if (run.done) return null;
  const { lesson } = run;
  if (lesson.kind === "slalom") {
    const gate = lesson.gates[run.step];
    return gate ? gateMidpoint(gate) : null;
  }
  if (lesson.kind === "jump") return run.step === 0 ? lesson.lip : null;
  return fareTarget(run, lesson);
}

export function lessonReadout(run: LessonRun): string {
  const { lesson } = run;
  if (lesson.kind === "slalom") return `Gates ${run.hits} / ${lesson.gates.length}`;
  if (lesson.kind === "jump") return "";
  const fare = Math.min(Math.floor(run.step / 2) + 1, lesson.fares.length);
  return `Fare ${fare} / ${lesson.fares.length}`;
}

export function describeScore(lesson: Lesson, score: number | null): string {
  if (score === null) return "No result";
  if (lesson.kind === "slalom") return `${score} of ${lesson.gates.length} gates`;
  if (lesson.kind === "jump") return `${score.toFixed(1)} m`;
  return `${score.toFixed(1)} s left`;
}
