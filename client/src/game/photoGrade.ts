import {
  TrailerPostProcessor,
  trailerPresetConfig,
  type TrailerPostConfig,
  type TrailerPresetId,
} from "../render/post/trailerPost.ts";
import type { QualityProfile } from "../render/quality.ts";

export type { TrailerPostConfig, TrailerPresetId };

export const DEFAULT_PHOTO_FILTER: TrailerPresetId = "arcade";

export const PHOTO_FILTER_IDS: readonly TrailerPresetId[] = [
  "arcade",
  "golden",
  "diorama",
  "action",
  "raw",
];

export const PHOTO_FILTER_LABELS: Readonly<Record<TrailerPresetId, string>> = {
  arcade: "Arcade",
  golden: "Golden",
  diorama: "Diorama",
  action: "Action",
  raw: "Raw",
};

export interface PhotoGradeEntry {
  key: string;
  source: HTMLCanvasElement;
  preset: TrailerPresetId;
  qualityName?: QualityProfile["name"];
  width?: number;
  height?: number;
}

export function photoPostConfig(
  preset: TrailerPresetId,
  qualityName?: QualityProfile["name"],
): TrailerPostConfig {
  const base = trailerPresetConfig(preset);
  const config: TrailerPostConfig = {
    ...base,
    letterbox: "none",
  };
  if (preset === "raw" || !config.enabled) {
    return config;
  }
  if (qualityName === "desktop") {
    config.bloomIntensity = Number((config.bloomIntensity * 0.65).toFixed(3));
    config.bloomThreshold = Math.min(0.92, Number((config.bloomThreshold + 0.04).toFixed(3)));
  } else if (qualityName === "phone" || qualityName === "low") {
    config.bloomIntensity = Number((config.bloomIntensity * 1.25).toFixed(3));
    config.bloomThreshold = Math.max(0.62, Number((config.bloomThreshold - 0.04).toFixed(3)));
    config.clarity = Math.min(0.75, Number((config.clarity + 0.08).toFixed(3)));
  }
  return config;
}

function hasDrawablePixels(canvas: HTMLCanvasElement): boolean {
  const raw = canvas as { width?: number; height?: number };
  return (
    typeof raw.width === "number" &&
    raw.width > 0 &&
    typeof raw.height === "number" &&
    raw.height > 0
  );
}

export function gradePhotoCanvases(
  entries: readonly PhotoGradeEntry[],
): Map<string, HTMLCanvasElement> {
  const results = new Map<string, HTMLCanvasElement>();
  const active: PhotoGradeEntry[] = [];

  for (const entry of entries) {
    if (entry.preset === "raw") {
      results.set(entry.key, entry.source);
      continue;
    }
    if (hasDrawablePixels(entry.source)) {
      active.push(entry);
    }
  }

  if (active.length === 0 || typeof document === "undefined") {
    return results;
  }

  let processor: TrailerPostProcessor | undefined;
  try {
    processor = new TrailerPostProcessor();
    for (const entry of active) {
      const outW = Math.max(1, Math.round(entry.width ?? entry.source.width));
      const outH = Math.max(1, Math.round(entry.height ?? entry.source.height));
      const config = photoPostConfig(entry.preset, entry.qualityName);
      const gradedSource = processor.process(entry.source, config, 0, outW, outH);

      const copy = document.createElement("canvas");
      copy.width = outW;
      copy.height = outH;
      const ctx = typeof copy.getContext === "function" ? copy.getContext("2d") : null;
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(gradedSource, 0, 0, outW, outH);
      results.set(entry.key, copy);
    }
  } catch {
    // Graceful fallback: callers retain the ungraded source canvas if WebGL2 fails.
  } finally {
    processor?.dispose();
  }

  return results;
}

export function gradePhotoCanvas(
  source: HTMLCanvasElement,
  preset: TrailerPresetId,
  options: { qualityName?: QualityProfile["name"]; width?: number; height?: number } = {},
): HTMLCanvasElement {
  if (preset === "raw") return source;
  const map = gradePhotoCanvases([
    {
      key: "single",
      source,
      preset,
      qualityName: options.qualityName,
      width: options.width,
      height: options.height,
    },
  ]);
  return map.get("single") ?? source;
}
