import { USERNAME_PATTERN } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { sanitizeUsername, withSuffix } from "./usernames.ts";

describe("sanitizeUsername", () => {
  it("keeps a valid name", () => {
    expect(sanitizeUsername("Rusty_Cake9")).toBe("Rusty_Cake9");
  });

  it("turns periods into underscores", () => {
    expect(sanitizeUsername("RustyCake.ZU9H")).toBe("RustyCake_ZU9H");
  });

  it("drops other characters", () => {
    expect(sanitizeUsername("Rüsty Cake-9!")).toBe("RstyCake9");
  });

  it("clamps to 20 characters", () => {
    expect(sanitizeUsername("a".repeat(25))).toBe("a".repeat(20));
  });

  describe("when too little is left", () => {
    it("falls back to a valid name", () => {
      expect(sanitizeUsername("ü-!")).toMatch(USERNAME_PATTERN);
      expect(sanitizeUsername("")).toMatch(USERNAME_PATTERN);
    });
  });
});

describe("withSuffix", () => {
  it("appends an underscore and digits", () => {
    expect(withSuffix("Rusty", 4821)).toBe("Rusty_4821");
  });

  it("stays within 20 characters", () => {
    expect(withSuffix("a".repeat(20), 4821)).toBe(`${"a".repeat(15)}_4821`);
  });
});
