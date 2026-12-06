import { describe, expect, it } from "vitest";
import { postSettings } from "./postSettings.ts";

describe("postSettings", () => {
  describe("with full post", () => {
    const settings = postSettings("full");

    it("blooms and occludes", () => {
      expect(settings?.bloom).toBeDefined();
      expect(settings?.occlusion).toBeDefined();
    });

    it("multisamples the scene", () => {
      expect(settings?.samples).toBeGreaterThan(1);
    });
  });

  describe("with post off", () => {
    it("renders straight to screen", () => {
      expect(postSettings("off")).toBeUndefined();
    });
  });
});
