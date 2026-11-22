import type { Camera, Scene, WebGLRenderer, WebGLRenderTarget } from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import type { OcclusionSettings } from "./postSettings.ts";

export class OcclusionPass extends GTAOPass {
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
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}
