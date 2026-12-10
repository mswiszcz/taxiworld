import type { Object3D } from "three";
import type { CarId } from "@taxiworld/shared";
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

export const CROWD_ANIMS = "crowd_anims";

export const CAR_MODEL_FILES = [
  "cabbie",
  "roadster",
  "cruiser",
  "hatch",
  "float",
  "cart",
  "tuktuk",
  "icecream",
  "ecar",
  "cabrio",
  "limo",
  "pickup",
] as const;

export const TRAFFIC_MODEL_FILES = ["traffic", "traffic_pack"] as const;

export const CROWD_MODEL_FILES = [
  ...CROWD_FIGURES.flatMap((name) => [name, `${name}_far`] as const),
  CROWD_ANIMS,
] as const;

export const SHARED_MODEL_FILES = [...TRAFFIC_MODEL_FILES, ...CROWD_MODEL_FILES] as const;

export const MODEL_FILES = [...CAR_MODEL_FILES, ...SHARED_MODEL_FILES] as const;
export type ModelFile = (typeof MODEL_FILES)[number];

const scenes = new Map<ModelFile, Object3D>();
const fileLoads = new Map<ModelFile, Promise<void>>();
let crowdLoading: Promise<void> | undefined;
let trafficLoading: Promise<void> | undefined;

export function isModelLoaded(file: ModelFile): boolean {
  return scenes.has(file);
}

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
  cars?: readonly CarId[],
  options: { traffic?: boolean } = {},
): Promise<void> {
  crowdLoading ??= Promise.all([
    loadFigureAtlas(quality),
    ...CROWD_MODEL_FILES.map((file) => loadModelFile(file)),
  ]).then(() => undefined);
  const wantTraffic = options.traffic ?? true;
  if (wantTraffic) {
    trafficLoading ??= Promise.all(TRAFFIC_MODEL_FILES.map((file) => loadModelFile(file))).then(
      () => undefined,
    );
  }
  return Promise.all([
    crowdLoading,
    ...(wantTraffic && trafficLoading ? [trafficLoading] : []),
    ...(cars ?? CAR_MODEL_FILES).map((car) => loadModelFile(car)),
  ]).then(() => undefined);
}

export function modelData(file: ModelFile): Record<string, unknown> {
  return scenes.get(file)?.userData ?? {};
}

export function modelNode(file: ModelFile, name: string): Object3D | undefined {
  return scenes.get(file)?.getObjectByName(name);
}
