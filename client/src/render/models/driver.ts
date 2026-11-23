import { Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import type { DriverSpec } from "@taxiworld/shared";
import { modelNode } from "./library.ts";
import { box, paint } from "./parts.ts";

const HEADWEAR: Record<DriverSpec["hat"], string> = {
  flatcap: "hat_flatcap",
  beanie: "hat_beanie",
  none: "hair_spiky",
};

const recolored = new Map<string, MeshStandardMaterial>();

function recolor(model: Object3D, spec: DriverSpec, jacket: string): void {
  const colors: Record<string, string> = { skin: spec.skin, hair: spec.hair, jacket };
  model.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const color = colors[object.material.name];
    if (!color) return;
    const key = `${object.material.name}:${color}`;
    let material = recolored.get(key);
    if (!material) {
      material = object.material.clone();
      material.color.set(color);
      recolored.set(key, material);
    }
    object.material = material;
  });
}

function standIn(spec: DriverSpec, jacket: string): Object3D {
  const figure = new Group();
  figure.add(box([0.28, 0.48, 0.44], paint(jacket, 0.8), [0, 0.26, 0]));
  figure.add(box([0.34, 0.34, 0.34], paint(spec.skin, 0.7), [0.02, 0.72, 0]));
  return figure;
}

export function buildDriver(spec: DriverSpec, outfit?: string): Group {
  const jacket = outfit ?? spec.jacket;
  const driver = new Group();
  driver.name = `driver:${spec.id}`;
  const source = modelNode("driver", "driver");
  if (!source) {
    driver.add(standIn(spec, jacket));
    return driver;
  }
  const model = source.clone();
  for (const node of Object.values(HEADWEAR)) {
    if (node !== HEADWEAR[spec.hat]) model.getObjectByName(node)?.removeFromParent();
  }
  recolor(model, spec, jacket);
  model.traverse((object) => (object.castShadow = object instanceof Mesh));
  driver.add(model);
  return driver;
}
