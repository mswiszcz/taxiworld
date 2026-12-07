import type { Vec2 } from "./city.ts";
import type { Lesson, LessonGate, LessonId } from "./school.ts";

const SLALOM_LINE_Y = -110;
const SLALOM_FIRST_GATE_X = -110;
const SLALOM_GATE_SPACING = 22;
const SLALOM_GATE_OFFSET = 3.5;
const SLALOM_GATE_WIDTH = 9;

export const JUMP_COURSE = {
  ramp: { length: 9, width: 8, height: 2.2 },
  channel: { near: 3, far: 17, halfWidth: 18 },
  carLength: 5,
} as const;

export const FARE_STREETS = { xs: [-140, -40, 60], ys: [-50, 50] } as const;

const [WEST, MIDDLE, EAST] = FARE_STREETS.xs;
const [SOUTH, NORTH] = FARE_STREETS.ys;

function slalomGate(index: number): LessonGate {
  const x = SLALOM_FIRST_GATE_X + index * SLALOM_GATE_SPACING;
  const centre = SLALOM_LINE_Y + (index % 2 === 0 ? SLALOM_GATE_OFFSET : -SLALOM_GATE_OFFSET);
  return {
    left: [x, centre + SLALOM_GATE_WIDTH / 2],
    right: [x, centre - SLALOM_GATE_WIDTH / 2],
  };
}

const JUMP_LIP: Vec2 = [-126, 110];

export const LESSONS = {
  "drift-slalom": {
    id: "drift-slalom",
    kind: "slalom",
    name: "Drift Slalom",
    instruction: "Drift through every gate",
    start: { position: [-175, SLALOM_LINE_Y], heading: 0 },
    timeLimit: 40,
    thresholds: [4, 7, 10],
    gates: Array.from({ length: 10 }, (_, index) => slalomGate(index)),
  },
  "bridge-jump": {
    id: "bridge-jump",
    kind: "jump",
    name: "Bridge Jump",
    instruction: "Clear the channel",
    start: { position: [-175, JUMP_LIP[1]], heading: 0 },
    timeLimit: 30,
    thresholds: [JUMP_COURSE.channel.far + JUMP_COURSE.carLength, 24, 34.85],
    lip: JUMP_LIP,
    direction: 0,
  },
  "three-fares": {
    id: "three-fares",
    kind: "fares",
    name: "Three Fares",
    instruction: "Three passengers in 60 seconds",
    start: { position: [WEST, SOUTH], heading: Math.PI / 2 },
    timeLimit: 60,
    thresholds: [0, 27, 36.75],
    fares: [
      { pickup: [WEST, 30], dropoff: [-60, NORTH] },
      { pickup: [MIDDLE, -10], dropoff: [40, SOUTH] },
      { pickup: [EAST, 30], dropoff: [-20, NORTH] },
    ],
  },
} satisfies Record<LessonId, Lesson>;

export const LESSON_ORDER: readonly Lesson[] = Object.values(LESSONS);
