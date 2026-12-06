import { readFileSync } from "node:fs";
import type { Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CarId } from "@taxiworld/shared";

export async function carModel(id: CarId): Promise<Object3D> {
  const bytes = readFileSync(new URL(`../../../public/models/${id}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  return gltf.scene.getObjectByName(id)!;
}
