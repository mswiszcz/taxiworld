import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Mesh,
  type MeshStandardMaterial,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import bodyUrl from "../../../tools/art/intake_fixtures/body_base_male.glb?url";
import { MORPH_KEYS } from "./crowdVat.ts";

const SKIN = new Color("#c68a62");

export interface Figure {
  geometry: BufferGeometry;
  targets: Float32Array[];
  height: number;
}

function paint(mesh: Mesh): BufferGeometry {
  const material = mesh.material as MeshStandardMaterial;
  const colour = material.name === "skin" ? SKIN : material.color;
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", source.getAttribute("position"));
  geometry.setIndex(source.getIndex());
  const vertices = source.getAttribute("position").count;
  const colours = new Float32Array(vertices * 3);
  for (let i = 0; i < vertices; i += 1) colour.toArray(colours, i * 3);
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = MORPH_KEYS.map((key) => {
    const index = mesh.morphTargetDictionary?.[key];
    const target = index === undefined ? undefined : source.morphAttributes.position?.[index];
    if (!target) throw new Error(`Stand-in figure has no "${key}" shape key`);
    return target;
  });
  return geometry;
}

export async function loadFigure(): Promise<Figure> {
  const { scene } = await new GLTFLoader().loadAsync(bodyUrl);
  const parts: BufferGeometry[] = [];
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.isMesh) parts.push(paint(mesh));
  });
  const geometry = mergeGeometries(parts);
  geometry.computeBoundingBox();
  const targets = (geometry.morphAttributes.position as BufferAttribute[]).map(
    (attribute) => attribute.array as Float32Array,
  );
  return { geometry, targets, height: geometry.boundingBox!.max.y };
}
