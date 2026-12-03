import type { PostLevel } from "../quality.ts";

export interface BloomSettings {
  strength: number;
  radius: number;
  threshold: number;
  ceiling: number;
}

export interface GradeSettings {
  saturation: number;
  contrast: number;
  vignette: number;
}

export interface OcclusionSettings {
  resolution: number;
  radius: number;
  thickness: number;
  distanceFallOff: number;
  samples: number;
  intensity: number;
}

export interface PostSettings {
  bloom: BloomSettings | undefined;
  occlusion: OcclusionSettings | undefined;
  grade: GradeSettings;
  samples: number;
}

const GRADE: GradeSettings = { saturation: 1.1, contrast: 1.1, vignette: 0.18 };
const BLOOM: BloomSettings = { strength: 0.45, radius: 0.4, threshold: 1.8, ceiling: 16 };
const OCCLUSION: OcclusionSettings = {
  resolution: 0.5,
  radius: 1.6,
  thickness: 1.5,
  distanceFallOff: 1,
  samples: 12,
  intensity: 0.85,
};
const MSAA_SAMPLES = 4;

export function postSettings(level: PostLevel): PostSettings | undefined {
  switch (level) {
    case "full":
      return { bloom: BLOOM, occlusion: OCCLUSION, grade: GRADE, samples: MSAA_SAMPLES };
    case "light":
      return { bloom: undefined, occlusion: undefined, grade: GRADE, samples: MSAA_SAMPLES };
    case "off":
      return undefined;
  }
}
