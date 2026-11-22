import {
  DepthTexture,
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GradePass } from "./gradePass.ts";
import { OcclusionPass } from "./occlusionPass.ts";
import type { PostSettings } from "./postSettings.ts";

export class PostChain {
  private readonly composer: EffectComposer;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera, settings: PostSettings) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      samples: settings.samples,
      depthTexture: settings.occlusion ? new DepthTexture(size.x, size.y) : null,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    if (settings.occlusion) {
      this.composer.addPass(new OcclusionPass(scene, camera, settings.occlusion, target));
    }
    if (settings.bloom) {
      const { strength, radius, threshold } = settings.bloom;
      this.composer.addPass(new UnrealBloomPass(size.clone(), strength, radius, threshold));
    }
    this.composer.addPass(new GradePass(settings.grade));
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
