import {
  Color,
  MeshBasicMaterial,
  Vector2,
  WebGLRenderTarget,
  type Mesh,
  type Object3D,
  type WebGLRenderer,
} from "three";
import type { Stage } from "../render/stage.ts";
import { topDown, type Frame } from "./lookMetrics.ts";

const MASK_LAYER = 31;
const MASK_MATERIAL = new MeshBasicMaterial();
const FRONT_MASK_MATERIAL = new MeshBasicMaterial({
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -8,
});
const DEPTH_MATERIAL = new MeshBasicMaterial({ colorWrite: false });

function bufferSize(renderer: WebGLRenderer): Vector2 {
  return renderer.getDrawingBufferSize(new Vector2());
}

export function readFrame(renderer: WebGLRenderer): Frame {
  const { x: width, y: height } = bufferSize(renderer);
  const data = new Uint8Array(width * height * 4);
  const gl = renderer.getContext();
  renderer.setRenderTarget(null);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return topDown({ data, width, height });
}

export function maskLayer(subject: Object3D): void {
  subject.traverse((node) => {
    if ((node as Mesh).isMesh) node.layers.enable(MASK_LAYER);
  });
}

export function maskOnly(subject: Object3D): void {
  subject.traverse((node) => node.layers.set(MASK_LAYER));
}

export function readMask({ renderer, scene, camera }: Stage, occluded = false): Frame {
  const { x: width, y: height } = bufferSize(renderer);
  const target = new WebGLRenderTarget(width, height);
  const clearColor = renderer.getClearColor(new Color());
  const clearAlpha = renderer.getClearAlpha();
  const { background, overrideMaterial } = scene;
  const layers = camera.layers.mask;
  const shadows = renderer.shadowMap.autoUpdate;
  const autoClear = renderer.autoClear;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  scene.background = null;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  if (occluded) {
    scene.overrideMaterial = DEPTH_MATERIAL;
    renderer.render(scene, camera);
  }
  scene.overrideMaterial = occluded ? FRONT_MASK_MATERIAL : MASK_MATERIAL;
  camera.layers.set(MASK_LAYER);
  renderer.render(scene, camera);
  const data = new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, data);
  camera.layers.mask = layers;
  renderer.shadowMap.autoUpdate = shadows;
  renderer.autoClear = autoClear;
  scene.background = background;
  scene.overrideMaterial = overrideMaterial;
  renderer.setClearColor(clearColor, clearAlpha);
  renderer.setRenderTarget(null);
  target.dispose();
  return topDown({ data, width, height });
}
