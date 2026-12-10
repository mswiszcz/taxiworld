import { describe, expect, it } from "vitest";
import { selectQuality } from "./quality.ts";

describe("selectQuality", () => {
  describe("with a fine pointer", () => {
    it("picks desktop on a capable GPU/CPU with missing hints too", () => {
      expect(selectQuality({ coarsePointer: false, memoryGb: 16, cores: 8 }).name).toBe("desktop");
      expect(
        selectQuality({ coarsePointer: false, memoryGb: undefined, cores: undefined }).name,
      ).toBe("desktop");
    });

    it("picks low on ChromeOS with <= 2 cores, <= 4 GB RAM, or integrated UHD 600 GPU", () => {
      expect(
        selectQuality({
          coarsePointer: false,
          memoryGb: 4,
          cores: 2,
          userAgent: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)",
        }).name,
      ).toBe("low");
      expect(
        selectQuality({
          coarsePointer: false,
          memoryGb: 8,
          cores: 4,
          userAgent: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)",
          renderer: "ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2))",
        }).name,
      ).toBe("low");
    });

    it("caps capable ChromeOS devices at phone rather than desktop", () => {
      expect(
        selectQuality({
          coarsePointer: false,
          memoryGb: 8,
          cores: 8,
          userAgent: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)",
          renderer: "ANGLE (Intel, Iris Xe Graphics)",
        }).name,
      ).toBe("phone");
    });

    it("steps budget non-CrOS laptops down to phone (4c/8GB) or low (4c/4GB)", () => {
      expect(selectQuality({ coarsePointer: false, memoryGb: 8, cores: 4 }).name).toBe("phone");
      expect(selectQuality({ coarsePointer: false, memoryGb: 4, cores: 4 }).name).toBe("low");
      expect(selectQuality({ coarsePointer: false, memoryGb: 2, cores: 2 }).name).toBe("low");
    });

    it("forces low when a software renderer or low-end integrated GPU is reported", () => {
      expect(
        selectQuality({
          coarsePointer: false,
          memoryGb: 16,
          cores: 8,
          renderer: "Google SwiftShader",
        }).name,
      ).toBe("low");
      expect(
        selectQuality({
          coarsePointer: false,
          memoryGb: 8,
          cores: 8,
          renderer: "Intel(R) UHD Graphics 605",
        }).name,
      ).toBe("low");
    });
  });

  describe("with a coarse pointer", () => {
    it("picks phone on a capable device and disables AA at >= 2x DPR", () => {
      const highDpr = selectQuality({
        coarsePointer: true,
        memoryGb: 8,
        cores: 8,
        devicePixelRatio: 2,
      });
      expect(highDpr.name).toBe("phone");
      expect(highDpr.antialias).toBe(false);

      const lowDpr = selectQuality({
        coarsePointer: true,
        memoryGb: 8,
        cores: 8,
        devicePixelRatio: 1,
      });
      expect(lowDpr.name).toBe("phone");
      expect(lowDpr.antialias).toBe(true);
    });

    it("picks low on little memory or few cores or software renderer", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 }).name).toBe("low");
      expect(selectQuality({ coarsePointer: true, memoryGb: 8, cores: 4 }).name).toBe("low");
      expect(
        selectQuality({
          coarsePointer: true,
          memoryGb: 8,
          cores: 8,
          renderer: "llvmpipe (LLVM 15.0.7, 256 bits)",
        }).name,
      ).toBe("low");
    });
  });

  describe("with each profile", () => {
    const desktop = selectQuality({ coarsePointer: false, memoryGb: undefined, cores: undefined });
    const phone = selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 });
    const low = selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 });

    it("disables antialiasing only on low by default", () => {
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
      expect(desktop.crowd).toEqual({
        limit: 180,
        nearDistance: 45,
        castShadow: true,
        radius: 100,
        focusLead: 25,
      });
      expect(phone.crowd).toEqual({
        limit: 105,
        nearDistance: 30,
        castShadow: false,
        radius: 85,
        focusLead: 22,
      });
      expect(low.crowd).toEqual({
        limit: 60,
        nearDistance: 20,
        castShadow: false,
        radius: 75,
        focusLead: 18,
      });
    });
  });

  describe("without memory or core hints", () => {
    it("assumes a capable phone", () => {
      const traits = { coarsePointer: true, memoryGb: undefined, cores: undefined };
      expect(selectQuality(traits).name).toBe("phone");
    });
  });
});
