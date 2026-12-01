import { describe, expect, it } from "vitest";
import { GUEST_NAME_PATTERN } from "./constants.ts";
import { nameFromSeed, randomCabName, randomName } from "./names.ts";

const DRAWS = 1000;

describe("randomCabName", () => {
  it("when drawn repeatedly matches the guest name pattern", () => {
    for (let draw = 0; draw < DRAWS; draw++) {
      expect(randomCabName()).toMatch(GUEST_NAME_PATTERN);
    }
  });

  it("when drawn repeatedly stays within 16 characters", () => {
    for (let draw = 0; draw < DRAWS; draw++) {
      expect(randomCabName().length).toBeLessThanOrEqual(16);
    }
  });
});

describe("randomName", () => {
  it("when drawn repeatedly is a first and last name within 20 characters", () => {
    for (let draw = 0; draw < DRAWS; draw++) {
      expect(randomName()).toMatch(/^[A-Za-z]+ [A-Za-z]+$/);
      expect(randomName().length).toBeLessThanOrEqual(20);
    }
  });
});

describe("nameFromSeed", () => {
  it("when given the same seed returns the same name", () => {
    expect(nameFromSeed(42)).toBe(nameFromSeed(42));
  });

  it("when given many seeds returns at least 200 distinct names", () => {
    const names = new Set<string>();
    for (let seed = 0; seed < DRAWS; seed++) names.add(nameFromSeed(seed));
    expect(names.size).toBeGreaterThanOrEqual(200);
  });
});
