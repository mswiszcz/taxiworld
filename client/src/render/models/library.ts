import type { AnimationClip, Object3D } from "three";
import { loadModel } from "../assets.ts";
import type { QualityProfile } from "../quality.ts";
import { loadFigureAtlas } from "./crowdMaterial.ts";

export const CROWD_FIGURES = [
  "ped_casual_man",
  "ped_office_man",
  "ped_old_man",
  "ped_jacket_man",
  "ped_suit_man",
  "ped_street_man",
  "ped_casual_woman",
  "ped_office_woman",
  "ped_gym_woman",
  "ped_jacket_woman",
  "ped_old_woman",
  "ped_skirt_woman",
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
  "traffic_pack",
  ...CROWD_FIGURES.flatMap((name) => [name, `${name}_far`] as const),
  CROWD_ANIMS,
] as const;
export type ModelFile = (typeof MODEL_FILES)[number];

const scenes = new Map<ModelFile, Object3D>();
const fileLoads = new Map<ModelFile, Promise<void>>();
let loading: Promise<void> | undefined;

export function loadModelFile(file: ModelFile): Promise<void> {
  let pending = fileLoads.get(file);
  if (!pending) {
    pending = loadModel(file).then(
      (scene) => void scenes.set(file, scene),
      (error: unknown) => console.warn(`Model "${file}" failed to load; using a stand-in`, error),
    );
    fileLoads.set(file, pending);
  }
  return pending;
}

export function loadLibrary(
  quality: Pick<QualityProfile, "packAtlas" | "anisotropy">,
): Promise<void> {
  loading ??= Promise.all([
    loadFigureAtlas(quality),
    ...MODEL_FILES.map((file) => loadModelFile(file)),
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
