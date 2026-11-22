import { describe, expect, it } from "vitest";
import { postSettings } from "./postSettings.ts";

describe("postSettings", () => {
  describe("with full post", () => {
    const settings = postSettings("full");

    it("blooms, occludes and grades", () => {
      expect(settings?.bloom).toBeDefined();
      expect(settings?.occlusion).toBeDefined();
      expect(settings?.grade).toBeDefined();
    });

    it("multisamples the scene", () => {
      expect(settings?.samples).toBeGreaterThan(1);
    });
  });

  describe("with light post", () => {
    const settings = postSettings("light");

    it("grades without bloom or occlusion", () => {
      expect(settings?.bloom).toBeUndefined();
      expect(settings?.occlusion).toBeUndefined();
      expect(settings?.grade).toBeDefined();
    });

    it("keeps MSAA", () => {
      expect(settings?.samples).toBeGreaterThan(1);
    });
  });

  describe("with post off", () => {
    it("renders straight to screen", () => {
      expect(postSettings("off")).toBeUndefined();
    });
  });
});
