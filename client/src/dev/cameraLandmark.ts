import type { CityData } from "@taxiworld/shared";
import { Group, type Object3D } from "three";
import { LONDON_LANDMARKS, planLandmarks } from "../render/landmarks.ts";
import { maskOnly } from "./cameraLook.ts";

export function landmarkMask(
  city: Pick<CityData, "origin" | "landmarks" | "buildings">,
  models: ReadonlyMap<string, Object3D>,
  groundAt: (x: number, y: number) => number,
  landmark: string,
): Group {
  const names = new Set(
    LONDON_LANDMARKS.flatMap((spec) =>
      spec.landmark === landmark && spec.model ? [spec.model] : [],
    ),
  );
  const root = new Group();
  for (const placement of planLandmarks(city, LONDON_LANDMARKS, groundAt).models) {
    const model = names.has(placement.model) ? models.get(placement.model) : undefined;
    if (!model) continue;
    const holder = new Group();
    holder.position.set(placement.position[0], placement.base, -placement.position[1]);
    holder.rotation.y = placement.heading;
    root.add(holder.add(model.clone()));
  }
  if (root.children.length === 0) throw new Error(`No landmark model for "${landmark}"`);
  maskOnly(root);
  return root;
}
