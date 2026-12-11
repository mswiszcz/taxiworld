import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PHOTO_FILTER,
  PHOTO_FILTER_IDS,
  PHOTO_FILTER_LABELS,
  gradePhotoCanvas,
  gradePhotoCanvases,
  photoPostConfig,
} from "./photoGrade.ts";

describe("photoGrade", () => {
  it("exposes all 5 presets without letterboxing and tunes bloom/clarity per quality profile", () => {
    expect(DEFAULT_PHOTO_FILTER).toBe("arcade");
    expect(PHOTO_FILTER_IDS).toEqual(["arcade", "golden", "diorama", "action", "raw"]);

    for (const id of PHOTO_FILTER_IDS) {
      expect(PHOTO_FILTER_LABELS[id]).toBeTruthy();
      const cfg = photoPostConfig(id);
      expect(cfg.letterbox).toBe("none");
    }

    const raw = photoPostConfig("raw", "phone");
    expect(raw.enabled).toBe(false);

    const neutral = photoPostConfig("arcade");
    const desktop = photoPostConfig("arcade", "desktop");
    const phone = photoPostConfig("arcade", "phone");
    const low = photoPostConfig("arcade", "low");

    expect(desktop.enabled).toBe(true);
    expect(desktop.bloomIntensity).toBeLessThan(neutral.bloomIntensity);
    expect(desktop.bloomThreshold).toBeGreaterThan(neutral.bloomThreshold);

    expect(phone.bloomIntensity).toBeGreaterThan(neutral.bloomIntensity);
    expect(phone.bloomThreshold).toBeLessThan(neutral.bloomThreshold);
    expect(phone.clarity).toBeGreaterThan(neutral.clarity);
    expect(low).toEqual(phone);
  });

  it("handles raw mode and empty/non-DOM environments gracefully", () => {
    const mockCanvas = { width: 1920, height: 1080 } as HTMLCanvasElement;
    expect(gradePhotoCanvas(mockCanvas, "raw")).toBe(mockCanvas);

    // Without document defined (Node vitest), gradePhotoCanvases falls back safely
    expect(gradePhotoCanvas(mockCanvas, "arcade", { qualityName: "phone" })).toBe(mockCanvas);

    const zeroCanvas = { width: 0, height: 0 } as HTMLCanvasElement;
    const out = gradePhotoCanvases([
      { key: "raw", source: mockCanvas, preset: "raw" },
      { key: "zero", source: zeroCanvas, preset: "arcade" },
    ]);
    expect(out.get("raw")).toBe(mockCanvas);
    expect(out.has("zero")).toBe(false);
  });

  it("grades non-raw canvases via 2D fallback in mock DOM without leaking contexts", () => {
    const prevDoc = globalThis.document;
    const drawImage = vi.fn();
    const outCanvas = {
      width: 0,
      height: 0,
      getContext: (kind: string) =>
        kind === "2d"
          ? {
              filter: "",
              fillStyle: "",
              imageSmoothingEnabled: false,
              imageSmoothingQuality: "low",
              save: vi.fn(),
              restore: vi.fn(),
              drawImage,
              createRadialGradient: () => ({ addColorStop: vi.fn() }),
              fillRect: vi.fn(),
            }
          : null,
    } as unknown as HTMLCanvasElement;

    globalThis.document = {
      createElement: () => outCanvas,
    } as unknown as Document;

    try {
      const source = { width: 1280, height: 720 } as HTMLCanvasElement;
      const graded = gradePhotoCanvas(source, "golden", {
        qualityName: "low",
        width: 1920,
        height: 1080,
      });
      expect(graded).toBe(outCanvas);
      expect(graded.width).toBe(1920);
      expect(graded.height).toBe(1080);
      expect(drawImage).toHaveBeenCalled();
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
