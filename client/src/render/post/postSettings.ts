import type { PostLevel } from "../quality.ts";

export interface BloomSettings {
  strength: number;
  radius: number;
  threshold: number;
  ceiling: number;
}

export interface PostSettings {
  bloom: BloomSettings;
  samples: number;
}

const BLOOM: BloomSettings = { strength: 0.42, radius: 0.34, threshold: 1.28, ceiling: 16 };
const MSAA_SAMPLES = 4;

export function postSettings(level: PostLevel): PostSettings | undefined {
  switch (level) {
    case "full":
      return { bloom: BLOOM, samples: MSAA_SAMPLES };
    case "off":
      return undefined;
  }
}
