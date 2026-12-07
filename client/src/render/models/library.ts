import type { AnimationClip, Object3D } from "three";
import { loadModel } from "../assets.ts";
import type { PropAtlasSize } from "../quality.ts";
import { loadCrowdAtlas } from "./crowdMaterial.ts";

export const CROWD_FIGURES = [
  "ped_cap_man",
  "ped_casual_man",
  "ped_casual_woman",
  "ped_glasses_man",
  "ped_purple_hair_woman",
  "ped_yellow_woman",
] as const;
export type CrowdFigure = (typeof CROWD_FIGURES)[number];

export const CROWD_ANIMS = "crowd_anims";

export const MODEL_FILES = [
  "cabbie",
  "roadster",
  "hatch",
  "float",
  "tuktuk",
  "icecream",
  "ecar",
  "cabrio",
  "limo",
  "pickup",
  "traffic",
  ...CROWD_FIGURES.flatMap((name) => [name, `${name}_far`] as const),
  CROWD_ANIMS,
] as const;
export type ModelFile = (typeof MODEL_FILES)[number];

const scenes = new Map<ModelFile, Object3D>();
let loading: Promise<void> | undefined;

export function loadLibrary(crowdAtlas: PropAtlasSize): Promise<void> {
  loading ??= Promise.all([
    loadCrowdAtlas(crowdAtlas),
    ...MODEL_FILES.map((file) =>
      loadModel(file).then(
        (scene) => void scenes.set(file, scene),
        (error: unknown) => console.warn(`Model "${file}" failed to load; using a stand-in`, error),
      ),
    ),
  ]).then(() => undefined);
  return loading;
}

export function modelExtras(file: ModelFile): Record<string, unknown> | undefined {
  return scenes.get(file)?.userData.extras as Record<string, unknown> | undefined;
}

export function modelClips(file: ModelFile): AnimationClip[] {
  return scenes.get(file)?.animations ?? [];
}

export function modelNode(file: ModelFile, name: string): Object3D | undefined {
  return scenes.get(file)?.getObjectByName(name);
}
