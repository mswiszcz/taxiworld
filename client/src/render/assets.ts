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
    scene = loader.loadAsync(modelUrl(name)).then((gltf) => {
      gltf.scene.animations = gltf.animations;
      return gltf.scene;
    });
    scene.catch(() => scenes.delete(name));
    scenes.set(name, scene);
  }
  return scene;
}
