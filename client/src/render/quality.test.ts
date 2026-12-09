import { describe, expect, it } from "vitest";
import { selectQuality } from "./quality.ts";

describe("selectQuality", () => {
  describe("with a fine pointer", () => {
    it("picks desktop even on few cores", () => {
      expect(selectQuality({ coarsePointer: false, memoryGb: 2, cores: 2 }).name).toBe("desktop");
    });
  });

  describe("with a coarse pointer", () => {
    it("picks phone on a capable device", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 }).name).toBe("phone");
    });

    it("picks low on little memory", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 }).name).toBe("low");
    });

    it("picks low on few cores", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 8, cores: 4 }).name).toBe("low");
    });
  });

  describe("with each profile", () => {
    const desktop = selectQuality({ coarsePointer: false, memoryGb: undefined, cores: undefined });
    const phone = selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 });
    const low = selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 });

    it("disables antialiasing only on low", () => {
      expect(low.antialias).toBe(false);
      expect(phone.antialias).toBe(true);
      expect(desktop.antialias).toBe(true);
    });

    it("sets a minimum pixel ratio per profile", () => {
      expect(desktop.minPixelRatio).toBe(1);
      expect(phone.minPixelRatio).toBe(0.75);
      expect(low.minPixelRatio).toBe(0.75);
    });

    it("sets crowd limits per profile", () => {
      expect(desktop.crowd).toEqual({ limit: 140, nearDistance: 45, castShadow: true });
      expect(phone.crowd).toEqual({ limit: 75, nearDistance: 30, castShadow: false });
      expect(low.crowd).toEqual({ limit: 40, nearDistance: 20, castShadow: false });
    });
  });

  describe("without memory or core hints", () => {
    it("assumes a capable phone", () => {
      const traits = { coarsePointer: true, memoryGb: undefined, cores: undefined };
      expect(selectQuality(traits).name).toBe("phone");
    });
  });
});
