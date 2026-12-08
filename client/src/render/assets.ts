import type { Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const loader = new GLTFLoader();
const scenes = new Map<string, Promise<Object3D>>();

function modelUrl(name: string): string {
  return `${import.meta.env.BASE_URL}models/${name}.glb`;
}

export function loadModel(name: string): Promise<Object3D> {
  let scene = scenes.get(name);
  if (!scene) {
    scene = loader.loadAsync(modelUrl(name)).then(async (gltf) => {
      const { clips, clipKeys } = gltf.userData;
      if (typeof clipKeys === "number") {
        const keys: unknown = await gltf.parser.getDependency("bufferView", clipKeys);
        Object.assign(gltf.scene.userData, { clips, clipKeys: keys });
      }
      return gltf.scene;
    });
    scene.catch(() => scenes.delete(name));
    scenes.set(name, scene);
  }
  return scene;
}
