import { describe, expect, it } from "vitest";
import type { LessonStars } from "@taxiworld/shared";
import { formatLessonClock, nextLessonId, saveLine, totalStars } from "./school.ts";

describe("when totalling stars", () => {
  it("sums zero stars across lessons", () => {
    const stars: LessonStars = { "drift-slalom": 0, "bridge-jump": 0, "three-fares": 0 };
    expect(totalStars(stars)).toBe(0);
  });

  it("sums mixed lesson stars", () => {
    const stars: LessonStars = { "drift-slalom": 2, "bridge-jump": 3, "three-fares": 0 };
    expect(totalStars(stars)).toBe(5);
  });
});

describe("when finding the next lesson", () => {
  it("returns the lesson after the first", () => {
    expect(nextLessonId("drift-slalom")).toBe("bridge-jump");
  });

  it("returns null after the last lesson", () => {
    expect(nextLessonId("three-fares")).toBeNull();
  });
});

describe("when formatting the lesson clock", () => {
  it("rounds fractions up to the next second", () => {
    expect(formatLessonClock(26.2)).toBe("0:27");
  });

  it("formats whole minutes", () => {
    expect(formatLessonClock(60)).toBe("1:00");
  });

  it("shows zero at the limit", () => {
    expect(formatLessonClock(0)).toBe("0:00");
  });

  it("clamps negative time to zero", () => {
    expect(formatLessonClock(-1)).toBe("0:00");
  });

  it("rounds 59.01 up to a full minute", () => {
    expect(formatLessonClock(59.01)).toBe("1:00");
  });
});

describe("when building the save line", () => {
  it("is empty when nothing was saved", () => {
    expect(saveLine({ status: "none" })).toBe("");
  });

  it("reports a save in progress", () => {
    expect(saveLine({ status: "saving" })).toBe("Saving…");
  });

  it("shows the coins paid", () => {
    expect(saveLine({ status: "saved", paid: 10 })).toBe("+10 Cab Coins");
  });

  it("stays empty when nothing was paid", () => {
    expect(saveLine({ status: "saved", paid: 0 })).toBe("");
  });

  it("reports a failed save", () => {
    expect(saveLine({ status: "failed" })).toBe("Couldn't save your stars");
  });
});
