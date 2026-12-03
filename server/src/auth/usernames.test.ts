import { describe, expect, it } from "vitest";
import { isSuffixedName, sanitizeUsername, withSuffix } from "./usernames.ts";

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

  describe("when the name is offensive", () => {
    it("has no name", () => {
      expect(sanitizeUsername("Big.Sh1t")).toBeNull();
    });
  });

  describe("when too little is left", () => {
    it("has no name", () => {
      expect(sanitizeUsername("ü-!")).toBeNull();
      expect(sanitizeUsername("")).toBeNull();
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

describe("isSuffixedName", () => {
  it("recognises the suffixed form", () => {
    expect(isSuffixedName("Rusty_4821", "Rusty")).toBe(true);
    expect(isSuffixedName(`${"a".repeat(15)}_4821`, "a".repeat(20))).toBe(true);
  });

  it("rejects other names", () => {
    expect(isSuffixedName("Rusty", "Rusty")).toBe(false);
    expect(isSuffixedName("Rusty_cake", "Rusty")).toBe(false);
    expect(isSuffixedName("Dusty_4821", "Rusty")).toBe(false);
    expect(isSuffixedName("Rusty_4821", "Rusty_4821")).toBe(false);
  });
});
