import type { Object3D } from "three";
import type { CarId } from "@taxiworld/shared";
import { loadModel } from "../assets.ts";
import type { QualityProfile } from "../quality.ts";

export const CROWD_BODY = "ped_body" as const;
export const CROWD_FACES = [
  "ped_face_grin",
  "ped_face_smirk",
  "ped_face_excited",
  "ped_face_impatient",
  "ped_face_surprised",
  "ped_face_laugh",
] as const;
export type CrowdFace = (typeof CROWD_FACES)[number];
export const CROWD_TOPS = [
  "ped_top_tee",
  "ped_top_jacket",
  "ped_top_backpack",
  "ped_top_hoodie",
  "ped_top_tank",
] as const;
export const CROWD_BOTTOMS = [
  "ped_bottom_jeans",
  "ped_bottom_shorts",
  "ped_bottom_skirt",
  "ped_bottom_cargos",
] as const;
export const CROWD_HEADWEAR = [
  "ped_head_spiky",
  "ped_head_cap",
  "ped_head_bob",
  "ped_head_beanie",
  "ped_head_parted",
  "ped_head_bun",
  "ped_head_beard",
] as const;
export const CROWD_PARTS = [
  CROWD_BODY,
  ...CROWD_FACES,
  ...CROWD_TOPS,
  ...CROWD_BOTTOMS,
  ...CROWD_HEADWEAR,
] as const;
export type CrowdPart = (typeof CROWD_PARTS)[number];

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
  ...CROWD_PARTS.flatMap((name) => [name, `${name}_far`] as const),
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
  _quality: Pick<QualityProfile, "packAtlas" | "anisotropy">,
  cars?: readonly CarId[],
  options: { traffic?: boolean } = {},
): Promise<void> {
  crowdLoading ??= Promise.all(CROWD_MODEL_FILES.map((file) => loadModelFile(file))).then(
    () => undefined,
  );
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
