import {
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import type { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UNTIMED, type PassName, type PassTiming } from "../passTimer.ts";
import { BloomPass } from "./bloomPass.ts";
import type { PostSettings } from "./postSettings.ts";
import { foldSpeedBlur } from "./speedBlur.ts";

export class PostChain {
  timing: PassTiming = UNTIMED;
  private readonly composer: EffectComposer;
  private readonly bloom: BloomPass;
  private readonly output = new OutputPass();

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera, settings: PostSettings) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      samples: settings.samples,
    });
    this.composer = new EffectComposer(renderer, target);
    this.add("scene", new RenderPass(scene, camera));
    this.bloom = new BloomPass(size.clone(), settings.bloom);
    this.add("bloom", this.bloom);
    foldSpeedBlur(this.output);
    this.add("output", this.output);
  }

  setBloom(strength: number, threshold: number): void {
    this.bloom.strength = strength;
    this.bloom.threshold = threshold;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  setSpeedBlur(strength: number): void {
    this.output.uniforms.speedBlur!.value = strength;
  }

  setBoostGrade(grade: number): void {
    this.output.uniforms.boostGrade!.value = grade;
  }

  setTime(seconds: number): void {
    this.output.uniforms.speedTime!.value = seconds;
  }

  render(): void {
    this.composer.render();
  }

  private add(name: PassName, pass: Pass): void {
    const render = pass.render.bind(pass);
    pass.render = (...args) => this.timing.time(name, () => render(...args));
    this.composer.addPass(pass);
  }

  dispose(): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
