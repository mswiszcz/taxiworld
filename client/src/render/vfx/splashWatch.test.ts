import { describe, expect, it } from "vitest";
import { SplashWatch } from "./splashWatch.ts";

describe("SplashWatch", () => {
  describe("when the cab enters water", () => {
    it("fires once while it stays submerged", () => {
      const watch = new SplashWatch();
      expect([false, true, true, true].map((now) => watch.update(now))).toEqual([
        false,
        true,
        false,
        false,
      ]);
    });
  });

  describe("when the cab leaves and enters again", () => {
    it("fires for each entry", () => {
      const watch = new SplashWatch();
      const fired = [true, false, true].filter((now) => watch.update(now));
      expect(fired).toHaveLength(2);
    });
  });
});
