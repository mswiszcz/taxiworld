import {
  Box3,
  Vector3,
  type Camera,
  type Scene,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { FOG_NEAR } from "../sky.ts";
import type { OcclusionSettings } from "./postSettings.ts";

const FOG_CLEAR_SIZE = new Vector3().setScalar(FOG_NEAR * 2);

export function fogClearBox(eye: Vector3, target: Box3): Box3 {
  return target.setFromCenterAndSize(eye, FOG_CLEAR_SIZE);
}

export class OcclusionPass extends GTAOPass {
  private readonly fogClear = new Box3();
  private readonly eye = new Vector3();

  constructor(
    scene: Scene,
    camera: Camera,
    private readonly settings: OcclusionSettings,
    readBuffer: WebGLRenderTarget,
  ) {
    super(scene, camera, 1, 1, { depthTexture: readBuffer.depthTexture ?? undefined });
    this.blendIntensity = settings.intensity;
    this.updateGtaoMaterial({
      radius: settings.radius,
      thickness: settings.thickness,
      distanceFallOff: settings.distanceFallOff,
      samples: settings.samples,
      screenSpaceRadius: false,
    });
    this.updatePdMaterial({ samples: 8, rings: 2, radius: 6 });
  }

  override setSize(width: number, height: number): void {
    const scale = this.settings.resolution;
    super.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean,
  ): void {
    const depth = readBuffer.depthTexture;
    this.gtaoMaterial.uniforms.tDepth!.value = depth;
    this.pdMaterial.uniforms.tDepth!.value = depth;
    this.setSceneClipBox(fogClearBox(this.camera.getWorldPosition(this.eye), this.fogClear));
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}
