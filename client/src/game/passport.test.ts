import { describe, expect, it } from "vitest";
import { Passport } from "./passport.ts";

const PAGE = ["a", "b", "c"];

describe("Passport", () => {
  it("when built from stamps counts both kinds", () => {
    const passport = new Passport(PAGE, [
      { landmark: "a", gold: true },
      { landmark: "b", gold: false },
    ]);
    expect(passport.total).toBe(3);
    expect(passport.stamped).toBe(2);
    expect(passport.gold).toBe(1);
  });

  it("when stamps are off page ignores them", () => {
    const passport = new Passport(PAGE, [{ landmark: "old", gold: true }]);
    expect(passport.stamped).toBe(0);
    expect(passport.gold).toBe(0);
  });

  it("when off the page is not missing", () => {
    const passport = new Passport(PAGE, []);
    expect(passport.isMissing("zzz")).toBe(false);
  });

  it("when missing reports it as missing", () => {
    const passport = new Passport(PAGE, []);
    expect(passport.isMissing("a")).toBe(true);
  });

  it("when stamped is not missing", () => {
    const passport = new Passport(PAGE, [{ landmark: "a", gold: false }]);
    expect(passport.isMissing("a")).toBe(false);
  });

  it("when gold is not missing", () => {
    const passport = new Passport(PAGE, [{ landmark: "a", gold: true }]);
    expect(passport.isMissing("a")).toBe(false);
  });

  it("when stamp hits gold keeps gold", () => {
    const passport = new Passport(PAGE, [{ landmark: "a", gold: true }]);
    passport.apply("a", "stamp");
    expect(passport.gold).toBe(1);
    expect(passport.stamped).toBe(1);
  });

  it("when gold drop hits missing sets gold", () => {
    const passport = new Passport(PAGE, []);
    passport.apply("b", "gold");
    expect(passport.isMissing("b")).toBe(false);
    expect(passport.stamped).toBe(1);
    expect(passport.gold).toBe(1);
  });

  it("when stamp hits missing sets stamp", () => {
    const passport = new Passport(PAGE, []);
    passport.apply("b", "stamp");
    expect(passport.stamped).toBe(1);
    expect(passport.gold).toBe(0);
  });

  it("when applied off page changes nothing", () => {
    const passport = new Passport(PAGE, []);
    passport.apply("zzz", "gold");
    expect(passport.stamped).toBe(0);
    expect(passport.gold).toBe(0);
  });

  describe("state", () => {
    it("when off the page is undefined", () => {
      expect(new Passport(PAGE, []).state("zzz")).toBeUndefined();
    });

    it("when on the page and unstamped is empty", () => {
      expect(new Passport(PAGE, []).state("a")).toBe("empty");
    });

    it("when stamped is stamped", () => {
      const passport = new Passport(PAGE, [{ landmark: "a", gold: false }]);
      expect(passport.state("a")).toBe("stamped");
    });

    it("when gold is gold", () => {
      const passport = new Passport(PAGE, [{ landmark: "a", gold: true }]);
      expect(passport.state("a")).toBe("gold");
    });

    it("when gold is applied to a stamp it is gold", () => {
      const passport = new Passport(PAGE, [{ landmark: "a", gold: false }]);
      passport.apply("a", "gold");
      expect(passport.state("a")).toBe("gold");
    });
  });
});
