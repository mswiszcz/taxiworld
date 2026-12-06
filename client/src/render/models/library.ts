import type { Object3D } from "three";
import { loadModel } from "../assets.ts";

export const MODEL_FILES = [
  "cabbie",
  "roadster",
  "hatch",
  "float",
  "tuktuk",
  "icecream",
  "ebike",
  "cabrio",
  "limo",
  "pickup",
  "traffic",
  "pedestrians",
] as const;
export type ModelFile = (typeof MODEL_FILES)[number];

const scenes = new Map<ModelFile, Object3D>();
let loading: Promise<void> | undefined;

export function loadLibrary(): Promise<void> {
  loading ??= Promise.all(
    MODEL_FILES.map((file) =>
      loadModel(file).then(
        (scene) => void scenes.set(file, scene),
        (error: unknown) => console.warn(`Model "${file}" failed to load; using a stand-in`, error),
      ),
    ),
  ).then(() => undefined);
  return loading;
}

export function modelNode(file: ModelFile, name: string): Object3D | undefined {
  return scenes.get(file)?.getObjectByName(name);
}
