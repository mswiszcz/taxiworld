import { describe, expect, it } from "vitest";
import type { Vec2 } from "./city.ts";
import { createCarState, type CarState, type StepResult } from "./physics.ts";
import {
  advanceLessonRun,
  describeScore,
  isPossibleScore,
  lessonReadout,
  lessonTarget,
  type FaresLesson,
  type JumpLesson,
  type LessonEvent,
  type LessonRun,
  type SlalomLesson,
  SCHOOL,
  startLessonRun,
  starsFor,
} from "./school.ts";

function slalomLesson(overrides: Partial<SlalomLesson> = {}): SlalomLesson {
  return {
    id: "drift-slalom",
    kind: "slalom",
    name: "Slalom",
    instruction: "Drift through every gate",
    start: { position: [0, 0], heading: 0 },
    timeLimit: 40,
    thresholds: [2, 3, 4],
    gates: [10, 20, 30, 40].map((x) => ({ left: [x, 6], right: [x, -6] })),
    ...overrides,
  };
}

function jumpLesson(overrides: Partial<JumpLesson> = {}): JumpLesson {
  return {
    id: "bridge-jump",
    kind: "jump",
    name: "Jump",
    instruction: "Clear the channel",
    start: { position: [0, 0], heading: 0 },
    timeLimit: 30,
    thresholds: [20, 30, 40],
    lip: [100, 0],
    direction: 0,
    ...overrides,
  };
}

function faresLesson(overrides: Partial<FaresLesson> = {}): FaresLesson {
  return {
    id: "three-fares",
    kind: "fares",
    name: "Fares",
    instruction: "Three passengers in 60 seconds",
    start: { position: [0, 0], heading: 0 },
    timeLimit: 60,
    thresholds: [0, 8, 15],
    fares: [
      { pickup: [0, 0], dropoff: [50, 0] },
      { pickup: [50, 20], dropoff: [0, 20] },
    ],
    ...overrides,
  };
}

function stepResult(overrides: Partial<StepResult> = {}): StepResult {
  return {
    hitWall: false,
    splashed: false,
    launched: false,
    landed: false,
    airTime: 0,
    smashed: [],
    driftBoost: 0,
    stuntStarted: null,
    stuntCompleted: null,
    stuntLanding: 0,
    stuntSloppy: false,
    stuntsLanded: 0,
    ...overrides,
  };
}

function drive(
  run: LessonRun,
  from: Vec2,
  to: Vec2,
  car: Partial<CarState> = {},
  result: Partial<StepResult> = {},
  dt = 1,
): LessonEvent | null {
  const state = { ...createCarState(to), ...car };
  return advanceLessonRun(run, { x: from[0], y: from[1] }, state, stepResult(result), dt);
}

describe("starsFor", () => {
  const lesson = slalomLesson({ thresholds: [4, 7, 10] });

  it("gives 0 just below the first threshold", () => {
    expect(starsFor(lesson, 3.99)).toBe(0);
  });

  it("gives 1 at the first threshold", () => {
    expect(starsFor(lesson, 4)).toBe(1);
  });

  it("gives 1 just below the second threshold", () => {
    expect(starsFor(lesson, 6.99)).toBe(1);
  });

  it("gives 2 at the second threshold", () => {
    expect(starsFor(lesson, 7)).toBe(2);
  });

  it("gives 2 just below the third threshold", () => {
    expect(starsFor(lesson, 9.99)).toBe(2);
  });

  it("gives 3 at the third threshold", () => {
    expect(starsFor(lesson, 10)).toBe(3);
  });
});

describe("isPossibleScore", () => {
  describe("when the lesson is a slalom", () => {
    const lesson = slalomLesson();

    it("rejects a negative score", () => {
      expect(isPossibleScore(lesson, -1)).toBe(false);
    });

    it("rejects a score above the gate count", () => {
      expect(isPossibleScore(lesson, 5)).toBe(false);
    });

    it("rejects NaN", () => {
      expect(isPossibleScore(lesson, NaN)).toBe(false);
    });

    it("rejects Infinity", () => {
      expect(isPossibleScore(lesson, Infinity)).toBe(false);
    });

    it("rejects a fractional hit count", () => {
      expect(isPossibleScore(lesson, 1.5)).toBe(false);
    });

    it("accepts zero", () => {
      expect(isPossibleScore(lesson, 0)).toBe(true);
    });
  });

  describe("when the lesson is a jump", () => {
    const lesson = jumpLesson();

    it("accepts a fractional distance", () => {
      expect(isPossibleScore(lesson, 42.5)).toBe(true);
    });

    it("rejects a distance above the cap", () => {
      expect(isPossibleScore(lesson, SCHOOL.maxJumpDistance + 1)).toBe(false);
    });
  });
});

describe("advanceLessonRun with a slalom", () => {
  it("scores a hit for a drifting crossing", () => {
    const run = startLessonRun(slalomLesson());
    expect(drive(run, [5, 0], [15, 0], { drifting: true })).toBe("gateHit");
    expect(run.hits).toBe(1);
  });

  it("reports a miss for a non-drift crossing", () => {
    const run = startLessonRun(slalomLesson());
    expect(drive(run, [5, 0], [15, 0])).toBe("gateMiss");
    expect(run.hits).toBe(0);
    expect(run.step).toBe(1);
  });

  it("crosses nothing when standing still", () => {
    const run = startLessonRun(slalomLesson());
    expect(drive(run, [15, 0], [15, 0], { drifting: true })).toBeNull();
    expect(run.step).toBe(0);
  });

  it("crosses nothing beside either gate end", () => {
    const run = startLessonRun(slalomLesson());
    expect(drive(run, [5, 7], [15, 7], { drifting: true })).toBeNull();
    expect(drive(run, [5, -7], [15, -7], { drifting: true })).toBeNull();
    expect(run.step).toBe(0);
  });

  it("skips gates behind a later crossing", () => {
    const run = startLessonRun(slalomLesson());
    expect(drive(run, [25, 0], [35, 0], { drifting: true })).toBe("gateHit");
    expect(run.step).toBe(3);
    expect(run.hits).toBe(1);
  });

  it("finishes with the hits after last gate", () => {
    const run = startLessonRun(slalomLesson());
    drive(run, [5, 0], [15, 0], { drifting: true });
    drive(run, [15, 0], [25, 0], { drifting: true });
    drive(run, [25, 0], [35, 0], { drifting: true });
    expect(drive(run, [35, 0], [45, 0], { drifting: true })).toBe("finished");
    expect(run.done).toBe(true);
    expect(run.score).toBe(4);
  });

  it("times out with the hits so far", () => {
    const run = startLessonRun(slalomLesson());
    drive(run, [5, 0], [15, 0], { drifting: true });
    expect(drive(run, [15, 0], [16, 0], {}, {}, 40)).toBe("timeout");
    expect(run.done).toBe(true);
    expect(run.score).toBe(1);
  });
});

describe("advanceLessonRun with a jump", () => {
  it("starts the jump on launch", () => {
    const run = startLessonRun(jumpLesson());
    expect(drive(run, [90, 0], [95, 0], {}, { launched: true })).toBe("launch");
    expect(run.step).toBe(1);
  });

  it("scores distance past the lip on landing", () => {
    const run = startLessonRun(jumpLesson());
    drive(run, [90, 0], [95, 0], {}, { launched: true });
    expect(drive(run, [120, 0], [130.04, 0], {}, { landed: true })).toBe("landed");
    expect(run.score).toBe(30);
  });

  it("measures along the jump direction", () => {
    const run = startLessonRun(jumpLesson({ direction: Math.PI / 2 }));
    drive(run, [100, 0], [100, 5], {}, { launched: true });
    drive(run, [100, 20], [100, 30.04], {}, { landed: true });
    expect(run.score).toBe(30);
  });

  it("resets to the ramp on an early landing", () => {
    const run = startLessonRun(jumpLesson());
    drive(run, [90, 0], [95, 0], {}, { launched: true });
    expect(drive(run, [99, 0], [100.5, 0], {}, { landed: true })).toBeNull();
    expect(run.step).toBe(0);
    expect(run.done).toBe(false);
  });

  it("times out before a launch with no score", () => {
    const run = startLessonRun(jumpLesson());
    expect(drive(run, [0, 0], [0, 0], {}, {}, 30)).toBe("timeout");
    expect(run.score).toBeNull();
  });

  it("does not time out while airborne", () => {
    const run = startLessonRun(jumpLesson());
    drive(run, [90, 0], [95, 0], {}, { launched: true });
    expect(drive(run, [95, 0], [110, 0], {}, {}, 40)).toBeNull();
    expect(run.done).toBe(false);
  });

  it("scores a landing past the time limit", () => {
    const run = startLessonRun(jumpLesson());
    drive(run, [90, 0], [95, 0], {}, { launched: true });
    drive(run, [110, 0], [120, 0], {}, {}, 40);
    expect(drive(run, [120, 0], [130.04, 0], {}, { landed: true }, 0)).toBe("landed");
    expect(run.score).toBe(30);
  });

  it("caps the distance at the maximum", () => {
    const run = startLessonRun(jumpLesson());
    drive(run, [90, 0], [95, 0], {}, { launched: true });
    drive(run, [300, 0], [400, 0], {}, { landed: true });
    expect(run.score).toBe(SCHOOL.maxJumpDistance);
  });
});

describe("advanceLessonRun with fares", () => {
  it("counts pickup then dropoff in the ring", () => {
    const run = startLessonRun(faresLesson());
    expect(drive(run, [3, 0], [1, 0])).toBe("pickup");
    expect(drive(run, [40, 0], [49, 0])).toBe("dropoff");
    expect(run.step).toBe(2);
  });

  it("ignores a car driving through the ring", () => {
    const run = startLessonRun(faresLesson());
    expect(drive(run, [3, 0], [0, 0], { vx: 5 })).toBeNull();
    expect(run.step).toBe(0);
  });

  it("ignores a car stopped outside the ring", () => {
    const run = startLessonRun(faresLesson());
    expect(drive(run, [20, 0], [10, 0])).toBeNull();
    expect(run.step).toBe(0);
  });

  it("ignores an airborne car", () => {
    const run = startLessonRun(faresLesson());
    expect(drive(run, [1, 0], [0, 0], { airborne: true })).toBeNull();
    expect(run.step).toBe(0);
  });

  it("finishes with the time left", () => {
    const run = startLessonRun(faresLesson());
    drive(run, [1, 0], [0, 0], {}, {}, 10);
    drive(run, [40, 0], [50, 0], {}, {}, 10);
    drive(run, [50, 15], [50, 20], {}, {}, 10);
    expect(drive(run, [5, 20], [0, 20], {}, {}, 10)).toBe("finished");
    expect(run.score).toBe(20);
  });

  it("times out with no score", () => {
    const run = startLessonRun(faresLesson());
    expect(drive(run, [20, 0], [20, 0], {}, {}, 60)).toBe("timeout");
    expect(run.score).toBeNull();
  });
});

describe("advanceLessonRun once the run is done", () => {
  it("ignores further ticks", () => {
    const run = startLessonRun(slalomLesson());
    drive(run, [5, 0], [6, 0], {}, {}, 40);
    expect(drive(run, [5, 0], [15, 0], { drifting: true }, {}, 5)).toBeNull();
    expect(run.elapsed).toBe(40);
    expect(run.score).toBe(0);
    expect(run.step).toBe(0);
  });
});

describe("lessonTarget", () => {
  it("aims at the next gate midpoint", () => {
    expect(lessonTarget(startLessonRun(slalomLesson()))).toEqual([10, 0]);
  });

  it("aims at the lip before launch", () => {
    expect(lessonTarget(startLessonRun(jumpLesson()))).toEqual([100, 0]);
  });

  it("aims at the pickup, then the dropoff", () => {
    const run = startLessonRun(faresLesson());
    expect(lessonTarget(run)).toEqual([0, 0]);
    drive(run, [1, 0], [0, 0]);
    expect(lessonTarget(run)).toEqual([50, 0]);
  });

  it("aims nowhere once the run is done", () => {
    const run = startLessonRun(jumpLesson());
    drive(run, [0, 0], [0, 0], {}, {}, 30);
    expect(lessonTarget(run)).toBeNull();
  });
});

describe("lessonReadout", () => {
  it("counts gates hit", () => {
    const run = startLessonRun(slalomLesson());
    drive(run, [5, 0], [15, 0], { drifting: true });
    expect(lessonReadout(run)).toBe("Gates 1 / 4");
  });

  it("is empty for a jump", () => {
    expect(lessonReadout(startLessonRun(jumpLesson()))).toBe("");
  });

  it("counts the fare in progress", () => {
    const run = startLessonRun(faresLesson());
    expect(lessonReadout(run)).toBe("Fare 1 / 2");
    drive(run, [1, 0], [0, 0]);
    expect(lessonReadout(run)).toBe("Fare 1 / 2");
    drive(run, [40, 0], [50, 0]);
    expect(lessonReadout(run)).toBe("Fare 2 / 2");
  });
});

describe("describeScore", () => {
  it("reports no result for a null score", () => {
    expect(describeScore(slalomLesson(), null)).toBe("No result");
  });

  it("reports gates for a slalom", () => {
    expect(describeScore(slalomLesson(), 3)).toBe("3 of 4 gates");
  });

  it("reports metres for a jump", () => {
    expect(describeScore(jumpLesson(), 42.5)).toBe("42.5 m");
  });

  it("reports seconds left for fares", () => {
    expect(describeScore(faresLesson(), 12.3)).toBe("12.3 s left");
  });
});
