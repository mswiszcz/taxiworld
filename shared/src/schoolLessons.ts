import type { Lesson, LessonId } from "./school.ts";

export const LESSONS: Record<LessonId, Lesson> = {
  "drift-slalom": {
    id: "drift-slalom",
    kind: "slalom",
    name: "Drift Slalom",
    instruction: "Drift through every gate",
    start: { position: [0, 0], heading: 0 },
    timeLimit: 40,
    thresholds: [4, 7, 10],
    gates: Array.from({ length: 10 }, (_, index) => ({
      left: [40 + index * 30, 6],
      right: [40 + index * 30, -6],
    })),
  },
  "bridge-jump": {
    id: "bridge-jump",
    kind: "jump",
    name: "Bridge Jump",
    instruction: "Clear the channel",
    start: { position: [0, 100], heading: 0 },
    timeLimit: 30,
    thresholds: [20, 30, 40],
    lip: [120, 100],
    direction: 0,
  },
  "three-fares": {
    id: "three-fares",
    kind: "fares",
    name: "Three Fares",
    instruction: "Three passengers in 60 seconds",
    start: { position: [0, -100], heading: 0 },
    timeLimit: 60,
    thresholds: [0, 8, 15],
    fares: [
      { pickup: [40, -100], dropoff: [120, -100] },
      { pickup: [120, -140], dropoff: [40, -140] },
      { pickup: [40, -180], dropoff: [120, -180] },
    ],
  },
};

export const LESSON_ORDER: readonly Lesson[] = Object.values(LESSONS);
