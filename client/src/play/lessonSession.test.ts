import { describe, expect, it, vi } from "vitest";
import schoolLevel from "@taxiworld/shared/data/school.json" with { type: "json" };
import {
  CARS,
  CollisionWorld,
  IDLE_INPUT,
  LESSONS,
  SCHOOL,
  TICK_DT,
  type CityData,
  type DriveInput,
} from "@taxiworld/shared";
import {
  GO_SECONDS,
  LessonSession,
  MAX_STEPS_PER_FRAME,
  type LessonListener,
} from "./lessonSession.ts";

const world = new CollisionWorld(schoolLevel as unknown as CityData);
const FULL: DriveInput = { ...IDLE_INPUT, throttle: 1 };
const full = () => FULL;
const jump = LESSONS["bridge-jump"];

function session(listener?: LessonListener): LessonSession {
  return new LessonSession(jump, CARS.cabbie, world, listener);
}

function drive(target: LessonSession, seconds: number, sample = full): void {
  for (let left = seconds; left > 1e-9; left -= TICK_DT) target.frame(TICK_DT, sample);
}

function pastCountdown(target: LessonSession): void {
  drive(target, SCHOOL.countdownSeconds + TICK_DT);
}

describe("LessonSession", () => {
  describe("when counting down", () => {
    it("keeps the car at the start", () => {
      const run = session();
      drive(run, SCHOOL.countdownSeconds - TICK_DT);
      expect([run.car.x, run.car.y]).toEqual(jump.start.position);
      expect(run.car.heading).toBe(jump.start.heading);
    });

    it("keeps the lesson clock at zero", () => {
      const run = session();
      drive(run, SCHOOL.countdownSeconds - TICK_DT);
      expect(run.run.elapsed).toBe(0);
    });

    it("counts 3, 2, 1 then GO, then hides", () => {
      const run = session();
      const seen: (number | null)[] = [run.countdown];
      for (let i = 0; i < 4 * 60; i++) {
        run.frame(1 / 60, full);
        if (seen.at(-1) !== run.countdown) seen.push(run.countdown);
      }
      expect(seen).toEqual([3, 2, 1, 0, null]);
    });

    it("hides GO after its short beat", () => {
      const run = session();
      drive(run, SCHOOL.countdownSeconds + GO_SECONDS - 2 * TICK_DT);
      expect(run.countdown).toBe(0);
      drive(run, 3 * TICK_DT);
      expect(run.countdown).toBeNull();
    });
  });

  describe("when the countdown is over", () => {
    it("moves the car with input", () => {
      const run = session();
      pastCountdown(run);
      drive(run, 1);
      expect(run.car.x).toBeGreaterThan(jump.start.position[0] + 1);
    });

    it("runs the lesson clock", () => {
      const run = session();
      pastCountdown(run);
      drive(run, 1);
      expect(run.run.elapsed).toBeGreaterThan(0.9);
    });

    it("reports each step to the listener", () => {
      const step = vi.fn();
      const run = session({ step });
      pastCountdown(run);
      drive(run, 0.5);
      expect(step).toHaveBeenCalled();
    });
  });

  describe("with a long frame", () => {
    it("advances no more than the clamp", () => {
      const run = session();
      pastCountdown(run);
      const before = run.run.elapsed;
      run.frame(5, full);
      const ticks = Math.round((run.run.elapsed - before) / TICK_DT);
      expect(ticks).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME);
    });

    it("does not skip the countdown", () => {
      const run = session();
      run.frame(5, full);
      expect(run.started).toBe(false);
    });
  });

  describe("when retrying", () => {
    it("puts the car back on the start pose", () => {
      const run = session();
      pastCountdown(run);
      drive(run, 2);
      run.retry();
      expect([run.car.x, run.car.y]).toEqual(jump.start.position);
      expect(Math.hypot(run.car.vx, run.car.vy)).toBe(0);
    });

    it("resets the lesson run", () => {
      const run = session();
      pastCountdown(run);
      drive(run, 2);
      run.retry();
      expect(run.run).toMatchObject({ elapsed: 0, done: false, score: null, step: 0, hits: 0 });
    });

    it("restarts the countdown", () => {
      const run = session();
      pastCountdown(run);
      run.retry();
      expect(run.countdown).toBe(SCHOOL.countdownSeconds);
    });

    it("works during the countdown", () => {
      const run = session();
      drive(run, 1.5);
      run.retry();
      expect(run.countdown).toBe(SCHOOL.countdownSeconds);
    });
  });

  describe("when the run finishes", () => {
    it("tells the listener exactly once", () => {
      const done = vi.fn();
      const run = session({ done });
      pastCountdown(run);
      drive(run, jump.timeLimit + 1);
      drive(run, 2);
      expect(done).toHaveBeenCalledTimes(1);
      expect(run.run.done).toBe(true);
    });

    it("ignores further frames", () => {
      const run = session();
      pastCountdown(run);
      drive(run, jump.timeLimit + 1);
      const car = { ...run.car };
      const elapsed = run.run.elapsed;
      drive(run, 2);
      expect(run.car).toEqual(car);
      expect(run.run.elapsed).toBe(elapsed);
    });

    it("passes lesson events on", () => {
      const event = vi.fn();
      const run = session({ event });
      pastCountdown(run);
      drive(run, jump.timeLimit + 1);
      expect(event).toHaveBeenCalledWith("launch");
      expect(event).toHaveBeenCalledWith("landed");
    });
  });

  describe("without any input", () => {
    it("ends by timeout with no score", () => {
      const run = session();
      pastCountdown(run);
      drive(run, jump.timeLimit + 1, () => IDLE_INPUT);
      expect(run.run).toMatchObject({ done: true, score: null });
    });
  });
});
