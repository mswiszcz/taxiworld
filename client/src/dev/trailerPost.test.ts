import { describe, expect, it } from "vitest";
import {
  TRAILER_PRESET_IDS,
  computeCoverUv,
  letterboxBarFraction,
  trailerPresetConfig,
} from "./trailerPost.ts";

describe("trailerPost math and presets", () => {
  it("computes centered cover-crop UVs without stretching across aspect ratios", () => {
    // Matching 16:9 -> identity
    expect(computeCoverUv(1920, 1080, 1920, 1080)).toEqual({
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
    });

    // Taller 16:10 laptop viewport -> 16:9 1080p crops top & bottom symmetrically
    const taller = computeCoverUv(1440, 900, 1920, 1080);
    expect(taller.scaleX).toBe(1);
    expect(taller.offsetX).toBe(0);
    expect(taller.scaleY).toBeCloseTo(1440 / 900 / (1920 / 1080), 5);
    expect(taller.offsetY).toBeCloseTo((1 - taller.scaleY) / 2, 5);

    // Wider 21:9 ultrawide -> 16:9 1080p crops left & right symmetrically
    const wider = computeCoverUv(2560, 1080, 1920, 1080);
    expect(wider.scaleY).toBe(1);
    expect(wider.offsetY).toBe(0);
    expect(wider.scaleX).toBeCloseTo(1920 / 1080 / (2560 / 1080), 5);
    expect(wider.offsetX).toBeCloseTo((1 - wider.scaleX) / 2, 5);
  });

  it("computes letterbox bar fractions for cinema aspect ratios", () => {
    expect(letterboxBarFraction(1920, 1080, "none")).toBe(0);
    expect(letterboxBarFraction(1920, 1080, "2.0")).toBeCloseTo((1 - 16 / 9 / 2.0) / 2, 5);
    expect(letterboxBarFraction(1920, 1080, "2.39")).toBeCloseTo((1 - 16 / 9 / 2.39) / 2, 5);
    // Already wider than 2.39:1 needs no bars
    expect(letterboxBarFraction(3000, 1000, "2.39")).toBe(0);
  });

  it("defines valid bounded presets with raw disabled and trailer presets enabled", () => {
    for (const id of TRAILER_PRESET_IDS) {
      const cfg = trailerPresetConfig(id);
      expect(cfg.preset).toBe(id);
      expect(cfg.enabled).toBe(id !== "raw");
      expect(cfg.contrast).toBeGreaterThanOrEqual(0.8);
      expect(cfg.saturation).toBeGreaterThan(0);
      expect(cfg.bloomIntensity).toBeGreaterThanOrEqual(0);
      expect(cfg.clarity).toBeGreaterThanOrEqual(0);
      expect(cfg.vignette).toBeGreaterThanOrEqual(0);
    }
  });
});
