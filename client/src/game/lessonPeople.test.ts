import { describe, expect, it } from "vitest";
import { LESSONS, startLessonRun, type LessonRun } from "@taxiworld/shared";
import { lessonPeople } from "./lessonPeople.ts";

const fares = LESSONS["three-fares"];

function atStep(step: number, done = false): LessonRun {
  return { ...startLessonRun(fares), step, done };
}

describe("lessonPeople", () => {
  describe("before the first pickup", () => {
    it("has the first customer waiting", () => {
      const { waiting, riding } = lessonPeople(atStep(0));
      expect([waiting?.x, waiting?.y]).toEqual(fares.fares[0]!.pickup);
      expect(riding).toBeUndefined();
    });
  });

  describe("when carrying a fare", () => {
    it("has that customer riding", () => {
      const { waiting, riding } = lessonPeople(atStep(3));
      expect(waiting).toBeUndefined();
      expect(riding).toEqual(lessonPeople(atStep(2)).waiting);
    });
  });

  describe("when between fares", () => {
    it("has the next customer waiting", () => {
      const { waiting, riding } = lessonPeople(atStep(2));
      expect([waiting?.x, waiting?.y]).toEqual(fares.fares[1]!.pickup);
      expect(riding).toBeUndefined();
    });
  });

  describe("after the last drop-off", () => {
    it("has nobody waiting or riding", () => {
      expect(lessonPeople(atStep(6, true))).toEqual({ waiting: undefined, riding: undefined });
    });
  });

  describe("after a retry mid-fare", () => {
    it("has the first customer waiting again", () => {
      expect(lessonPeople(startLessonRun(fares))).toEqual(lessonPeople(atStep(0)));
    });
  });

  it("gives each fare its own look", () => {
    const customers = [0, 2, 4].map((step) => lessonPeople(atStep(step)).waiting!);
    expect(new Set(customers.map((customer) => customer.id)).size).toBe(3);
    expect(new Set(customers.map((customer) => customer.color)).size).toBe(3);
  });

  it("gives the same customer every run", () => {
    expect(lessonPeople(atStep(4))).toEqual(lessonPeople(atStep(4)));
  });

  describe.each([LESSONS["drift-slalom"], LESSONS["bridge-jump"]])("with $name", (lesson) => {
    it("shows no people", () => {
      expect(lessonPeople(startLessonRun(lesson))).toEqual({
        waiting: undefined,
        riding: undefined,
      });
    });
  });
});
