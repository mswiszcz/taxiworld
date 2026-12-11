import { describe, expect, it } from "vitest";
import {
  CITY_MOODS,
  CITY_MOOD_LABELS,
  DEFAULT_CITY_MOOD,
  PUBLIC_MOOD_ROTATION,
  isCityMood,
  pickPublicMood,
} from "./moods.ts";

describe("isCityMood", () => {
  it("accepts valid city moods", () => {
    for (const mood of CITY_MOODS) expect(isCityMood(mood)).toBe(true);
  });

  it("rejects random, empty, or unknown values", () => {
    expect(isCityMood("random")).toBe(false);
    expect(isCityMood("")).toBe(false);
    expect(isCityMood("night")).toBe(false);
    expect(isCityMood(null)).toBe(false);
    expect(isCityMood(42)).toBe(false);
  });
});

describe("pickPublicMood", () => {
  it("starts with sunny and rotates dusk -> sunset -> wet", () => {
    expect(PUBLIC_MOOD_ROTATION).toEqual(["sunny", "dusk", "sunset", "wet"]);
    expect(pickPublicMood(0)).toBe(DEFAULT_CITY_MOOD);
    expect(pickPublicMood(1)).toBe("dusk");
    expect(pickPublicMood(2)).toBe("sunset");
    expect(pickPublicMood(3)).toBe("wet");
    expect(pickPublicMood(4)).toBe("sunny");
  });

  it("handles negative wave indices safely", () => {
    expect(pickPublicMood(-1)).toBe("wet");
    expect(pickPublicMood(-4)).toBe("sunny");
  });
});

describe("CITY_MOOD_LABELS", () => {
  it("provides a non-empty label for every city mood", () => {
    for (const mood of CITY_MOODS) {
      expect(CITY_MOOD_LABELS[mood].trim().length).toBeGreaterThan(0);
    }
  });
});
