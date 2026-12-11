import {
  BackSide,
  Color,
  CustomToneMapping,
  Camera,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Object3D,
  type Texture,
} from "three";
import "./flatNormals.ts";
import "./vertexAo.ts";
import "./stylizedLighting.ts";
import { AdaptiveDpr } from "./adaptiveDpr.ts";
import { FpsGuardrail, type GuardrailAction } from "./fpsGuardrail.ts";
import { EXPOSURE } from "./toneCurve.ts";
import { UNTIMED, type PassTiming } from "./passTimer.ts";
import { PostChain } from "./post/postChain.ts";
import { postSettings } from "./post/postSettings.ts";
import { SpeedFeel } from "./post/speedBlur.ts";
import type { PostLevel, QualityProfile } from "./quality.ts";
import { FAR_BEYOND_FOG, FOG_NEAR, horizonFog } from "./sky.ts";
import { gradedToneMapped } from "./toneCurve.ts";
import { hazeWalls } from "./fogTint.ts";
import { MOOD_VISUALS, type MoodVisual } from "./moods.ts";
import { SUN_DIRECTION, snapToShadowTexels } from "./shadowSnap.ts";
import { applySkyShader, setSkyLightning, setSkyMood, updateSkyTime } from "./skyShader.ts";
import { setSkyReflection } from "./models/parts.ts";
import type { StaticShadowFocus } from "./staticShadow.ts";

export const SHADOW_EXTENT: Record<QualityProfile["name"], number> = {
  desktop: 90,
  phone: 70,
  low: 70,
};
const SHADOW_LEAD = 25;
const SUN_DISTANCE = 200;
const WARM_TIMEOUT_MS = 5000;
const ENVIRONMENT_INTENSITY = 0.19;
const SKY_RADIUS = 950;
const SKY_INSIDE_FAR = 50;
export const SKY_RENDER_ORDER = -1000;
const SKY_SEGMENTS = { around: 64, up: 32 } as const;
const SUN = { color: "#FFE4B5", intensity: 4.1 } as const;
const FILL = { sky: "#D4E4FA", ground: "#B8A494", intensity: 2.25 } as const;
const TARGET_FRAME_MS: Record<QualityProfile["name"], number> = {
  desktop: 16.7,
  phone: 33.3,
  low: 33.3,
};

function stormLightning(seconds: number): number {
  const period = 8.7;
  const phase = ((seconds % period) + period) % period;
  if (phase > 0.45) return 0;
  const first = Math.exp(-(((phase - 0.05) / 0.045) ** 2));
  const second = 0.65 * Math.exp(-(((phase - 0.22) / 0.06) ** 2));
  return Math.min(0.48, (first + second) * 0.48);
}

function skySphere(panorama: Texture): Mesh<SphereGeometry, MeshBasicMaterial> {
  const sphere = new Mesh(
    new SphereGeometry(SKY_RADIUS, SKY_SEGMENTS.around, SKY_SEGMENTS.up),
    new MeshBasicMaterial({
      map: panorama,
      side: BackSide,
      fog: false,
      transparent: true,
      depthWrite: false,
    }),
  );
  applySkyShader(sphere.material, SUN_DIRECTION);
  sphere.scale.z = -1;
  sphere.frustumCulled = false;
  sphere.renderOrder = SKY_RENDER_ORDER;
  sphere.userData.devSkipWireframe = true;
  return sphere;
}

export async function warmRenderer(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  textures: readonly Texture[],
  target: WebGLRenderTarget | undefined,
): Promise<void> {
  if (renderer.getContext().isContextLost()) return;
  renderer.setRenderTarget(target ?? null);
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  for (const texture of textures) renderer.initTexture(texture);
  const compileTimedOut = new Promise<void>((resolve) => setTimeout(resolve, WARM_TIMEOUT_MS));
  await Promise.race([compiled, compileTimedOut]);
}

interface PooledStage {
  canvas: HTMLCanvasElement;
  renderer: WebGLRenderer;
  antialias: boolean;
  pmrem: WeakMap<Texture, WebGLRenderTarget>;
}

let pooledStage: PooledStage | undefined;

function disposePooledStage(): void {
  if (!pooledStage) return;
  pooledStage.renderer.dispose();
  pooledStage.renderer.forceContextLoss();
  pooledStage.canvas.remove();
  pooledStage = undefined;
}

function acquirePooledStage(antialias: boolean): PooledStage {
  if (pooledStage) {
    if (pooledStage.antialias === antialias && !pooledStage.renderer.getContext().isContextLost()) {
      return pooledStage;
    }
    disposePooledStage();
  }
  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.setAttribute("aria-label", "Taxiworld game view");
  const renderer = new WebGLRenderer({
    canvas,
    antialias,
    powerPreference: "high-performance",
  });
  pooledStage = {
    canvas,
    renderer,
    antialias,
    pmrem: new WeakMap(),
  };
  return pooledStage;
}

function configureRenderer(renderer: WebGLRenderer, quality: QualityProfile): void {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = CustomToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = quality.shadowMapSize > 0;
  renderer.shadowMap.type = PCFShadowMap;
}

function configureLighting(
  scene: Scene,
  sun: DirectionalLight,
  fill: HemisphereLight,
  quality: QualityProfile,
): void {
  hazeWalls(quality.post);
  const horizon = horizonFog(quality.post);
  scene.background = horizon;
  scene.fog = new Fog(horizon, FOG_NEAR, quality.fogFar);
  scene.add(fill);

  sun.castShadow = quality.shadowMapSize > 0;
  sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  sun.shadow.bias = -0.0001;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 2;
  const shadowCamera = sun.shadow.camera;
  const extent = SHADOW_EXTENT[quality.name];
  shadowCamera.left = -extent;
  shadowCamera.right = extent;
  shadowCamera.top = extent;
  shadowCamera.bottom = -extent;
  shadowCamera.near = 1;
  shadowCamera.far = 400;
  scene.add(sun, sun.target);
}

export const DESKTOP_PHOTO_FOG_FAR = 850;

export interface CleanSnapshotOptions {
  width: number;
  height: number;
  hideObjects?: readonly Object3D[];
  beforeCapture?: () => (() => void) | void;
  clearSpeedFeel?: boolean;
  minFogFar?: number;
  onFrame: (canvas: HTMLCanvasElement) => void;
}

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(65, 1, 1);
  private readonly sun = new DirectionalLight(SUN.color, SUN.intensity);
  private readonly fill = new HemisphereLight(FILL.sky, FILL.ground, FILL.intensity);
  private moodVisual: MoodVisual = MOOD_VISUALS.sunny;
  private reducedMotion = false;
  private post: PostChain | undefined;
  private readonly speedFeel = new SpeedFeel();
  private readonly dprControl: AdaptiveDpr;
  private readonly fpsGuardrail: FpsGuardrail;
  private readonly pooled: PooledStage | undefined;
  private timing: PassTiming = UNTIMED;
  beforeRender?: () => void;
  afterRender?: () => void;
  private readonly afterRenderListeners = new Set<() => void>();
  onShadowBake?: (ms: number) => void;
  onCull?: (ms: number) => void;
  onDprChange?: (from: number, to: number, frameMs: number) => void;
  onGuardrail?: (action: GuardrailAction) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  private readonly ahead = new Vector3();
  private readonly focusPoint = new Vector3();
  private staticShadow: StaticShadowFocus | undefined;
  private bakeStaticShadow: (() => void) | undefined;
  private cullCity: ((camera: PerspectiveCamera) => void) | undefined;
  private sky: Mesh<SphereGeometry, MeshBasicMaterial> | undefined;
  private environment: WebGLRenderTarget | undefined;
  private ownsEnvironment = false;
  private size = { width: 1, height: 1 };
  private baseFogColor = new Color();
  private frozenTime: number | undefined;
  private currentSpeedBlur = 0;
  private currentBoostGrade = 0;
  devLockQuality = false;
  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.onContextLost?.();
  };
  private readonly handleContextRestored = (): void => {
    this.staticShadow?.invalidate?.();
    this.onContextRestored?.();
  };

  constructor(
    canvas: HTMLCanvasElement | undefined,
    readonly quality: QualityProfile,
  ) {
    const settings = postSettings(quality.post);
    const antialias = quality.antialias && !settings;
    if (canvas) {
      this.canvas = canvas;
      this.pooled = undefined;
      this.renderer = new WebGLRenderer({
        canvas,
        antialias,
        powerPreference: "high-performance",
      });
    } else {
      this.pooled = acquirePooledStage(antialias);
      this.canvas = this.pooled.canvas;
      this.renderer = this.pooled.renderer;
    }
    configureRenderer(this.renderer, quality);
    const maxDpr = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    this.dprControl = new AdaptiveDpr({
      maxDpr,
      minDpr: Math.min(maxDpr, quality.minPixelRatio),
      targetMs: TARGET_FRAME_MS[quality.name],
    });
    this.camera.far = quality.fogFar + FAR_BEYOND_FOG;
    configureLighting(this.scene, this.sun, this.fill, quality);
    this.baseFogColor.copy(horizonFog(quality.post));
    setSkyMood(this.moodVisual);

    this.post = settings && new PostChain(this.renderer, this.scene, this.camera, settings);
    this.fpsGuardrail = new FpsGuardrail({
      hasPost: Boolean(this.post),
      hasShadows: quality.shadowMapSize > 0,
    });
    this.canvas.addEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.addEventListener("webglcontextrestored", this.handleContextRestored);
    this.resize();
  }

  setSky(panorama: Texture): void {
    this.disposeSky();
    this.sky = skySphere(panorama);
    this.sky.scale.multiplyScalar((this.camera.far - SKY_INSIDE_FAR) / SKY_RADIUS);
    this.scene.add(this.sky);
    let env = this.pooled?.pmrem.get(panorama);
    if (env) {
      this.ownsEnvironment = false;
    } else {
      const generator = new PMREMGenerator(this.renderer);
      const sunGeo = new SphereGeometry(22, 16, 12);
      const sunMat = new MeshBasicMaterial({ color: new Color(3.8, 3.2, 2.2), fog: false });
      const sunLobe = new Mesh(sunGeo, sunMat);
      sunLobe.position.copy(SUN_DIRECTION).multiplyScalar(420);
      const groundGeo = new SphereGeometry(
        480,
        24,
        12,
        0,
        Math.PI * 2,
        Math.PI * 0.5,
        Math.PI * 0.5,
      );
      const groundMat = new MeshBasicMaterial({
        color: "#2d3348",
        side: BackSide,
        fog: false,
      });
      const groundDome = new Mesh(groundGeo, groundMat);
      const capture = new Scene().add(this.sky.clone(), sunLobe, groundDome);
      env = generator.fromScene(capture, 0, 1, this.camera.far);
      sunGeo.dispose();
      sunMat.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      generator.dispose();
      if (this.pooled) {
        this.pooled.pmrem.set(panorama, env);
        this.ownsEnvironment = false;
      } else {
        this.ownsEnvironment = true;
      }
    }
    this.environment = env;
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    setSkyReflection(env.texture);
  }

  /** The canvas size in CSS pixels as of the last resize. */
  get width(): number {
    return this.size.width;
  }

  get height(): number {
    return this.size.height;
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.size = { width, height };
    this.renderer.setSize(width, height, false);
    this.post?.setSize(width, height, this.renderer.getPixelRatio());
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  attachStaticShadow(
    shadow: StaticShadowFocus,
    bake?: () => void,
    cull?: (camera: PerspectiveCamera) => void,
  ): void {
    this.staticShadow = shadow;
    this.bakeStaticShadow = bake;
    this.cullCity = cull;
    shadow.updateFocus(this.focusPoint);
  }

  focus(target: Vector3, lead = SHADOW_LEAD): void {
    if (lead !== 0) {
      this.camera.getWorldDirection(this.ahead).setY(0).normalize();
      this.focusPoint.copy(target).addScaledVector(this.ahead, lead);
    } else {
      this.focusPoint.copy(target);
    }
    snapToShadowTexels(
      this.focusPoint,
      SHADOW_EXTENT[this.quality.name] * 2,
      this.quality.shadowMapSize,
    );
    this.sun.target.position.copy(this.focusPoint);
    this.sun.position.copy(this.focusPoint).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
    this.staticShadow?.updateFocus(this.focusPoint);
  }

  driveSpeedFeel(speedShare: number, boost: boolean, dt: number, reducedMotion: boolean): number {
    this.speedFeel.update(speedShare, boost, dt, reducedMotion);
    this.setSpeedBlur(this.speedFeel.blur);
    this.setBoostGrade(this.speedFeel.grade);
    return this.speedFeel.grade;
  }

  applyFlightSpeedFeel(blur: number, grade: number, reducedMotion: boolean): void {
    if (reducedMotion) {
      this.resetSpeedFeel();
      return;
    }
    this.speedFeel.blur = blur;
    this.speedFeel.grade = grade;
    this.setSpeedBlur(blur);
    this.setBoostGrade(grade);
  }

  resetSpeedFeel(): void {
    this.speedFeel.reset();
    this.setSpeedBlur(0);
    this.setBoostGrade(0);
  }

  setSpeedBlur(strength: number): void {
    this.currentSpeedBlur = strength;
    this.post?.setSpeedBlur(strength);
  }

  setBoostGrade(grade: number): void {
    this.currentBoostGrade = grade;
    this.post?.setBoostGrade(grade);
  }

  async warm(textures: readonly Texture[]): Promise<void> {
    const target = this.post && new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    try {
      await warmRenderer(this.renderer, this.scene, this.camera, textures, target);
    } finally {
      target?.dispose();
    }
  }

  adaptDpr(frameMs: number): void {
    if (this.devLockQuality) return;
    const guardrail = this.fpsGuardrail.sample(frameMs);
    if (guardrail === "disablePost") {
      this.post?.dispose();
      this.post = undefined;
      hazeWalls("off");
      this.applyMoodFog("off");
      this.onGuardrail?.("disablePost");
    } else if (guardrail === "disableShadows") {
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
      this.onGuardrail?.("disableShadows");
    }
    const next = this.dprControl.sample(frameMs);
    if (next === undefined) return;
    const prev = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(next);
    this.renderer.setSize(this.size.width, this.size.height, false);
    this.post?.setSize(this.size.width, this.size.height, next);
    this.onDprChange?.(prev, next, frameMs);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      setSkyLightning(0);
      this.fill.intensity = this.moodVisual.fillIntensity;
    }
  }

  setMood(visual: MoodVisual): void {
    this.moodVisual = visual;
    this.sun.color.set(visual.sunColor);
    this.sun.intensity = visual.sunIntensity;
    this.fill.color.set(visual.fillSky);
    this.fill.groundColor.set(visual.fillGround);
    this.fill.intensity = visual.fillIntensity;
    this.scene.environmentIntensity = visual.envIntensity;
    this.post?.setBloom(visual.bloomStrength, visual.bloomThreshold);
    setSkyMood(visual);
    if (visual.lightning <= 0 || this.reducedMotion) setSkyLightning(0);
    this.applyMoodFog(this.post ? "full" : "off");
  }

  private applyMoodFog(post: PostLevel): void {
    const base = new Color(this.moodVisual.fogColor);
    const fog = post === "off" ? gradedToneMapped(base) : base;
    this.baseFogColor.copy(fog);
    this.scene.background = fog;
    const fogFar = Math.max(240, this.quality.fogFar * this.moodVisual.fogFarScale);
    const fogNear = Math.min(FOG_NEAR * this.moodVisual.fogNearScale, Math.max(40, fogFar - 70));
    this.scene.fog = new Fog(fog, fogNear, fogFar);
  }

  getVisualTime(): number {
    return this.frozenTime ?? performance.now() / 1000;
  }

  setFrozenTimeAt(seconds: number): void {
    this.frozenTime = seconds;
  }

  setTimeFrozen(frozen: boolean): void {
    if (frozen) {
      if (this.frozenTime === undefined) this.frozenTime = performance.now() / 1000;
    } else {
      this.frozenTime = undefined;
    }
  }

  advanceFrozenTime(dt: number): void {
    if (this.frozenTime !== undefined) this.frozenTime += dt;
  }

  addAfterRender(listener: () => void): () => void {
    this.afterRenderListeners.add(listener);
    return () => this.afterRenderListeners.delete(listener);
  }

  renderAtSize(width: number, height: number, onFrame: (canvas: HTMLCanvasElement) => void): void {
    const maxSize = Math.max(1, this.renderer.capabilities.maxTextureSize || 4096);
    const targetW = Math.max(1, Math.min(Math.round(width), maxSize));
    const targetH = Math.max(1, Math.min(Math.round(height), maxSize));
    const prevWidth = this.size.width;
    const prevHeight = this.size.height;
    const prevDpr = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;
    const nowSeconds = this.frozenTime ?? performance.now() / 1000;
    try {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
      this.post?.setSize(targetW, targetH, 1);
      this.camera.aspect = targetW / targetH;
      this.camera.updateProjectionMatrix();
      updateSkyTime(nowSeconds);
      this.post?.setTime(nowSeconds);
      this.cullCity?.(this.camera);
      this.sky?.position.copy(this.camera.position);
      this.beforeRender?.();
      if (this.post) this.post.render();
      else this.renderer.render(this.scene, this.camera);
      onFrame(this.canvas);
    } finally {
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevWidth, prevHeight, false);
      this.post?.setSize(prevWidth, prevHeight, prevDpr);
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.cullCity?.(this.camera);
      this.sky?.position.copy(this.camera.position);
      if (this.post) this.post.render();
      else this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Renders a clean, UI-free high-resolution snapshot immediately before `stage.render()`,
   * restoring all visibility, post-processing, and viewport state before returning.
   */
  renderCleanSnapshot(options: CleanSnapshotOptions): void {
    if (this.renderer.getContext().isContextLost()) return;
    const maxSize = Math.max(1, this.renderer.capabilities.maxTextureSize || 4096);
    const targetW = Math.max(1, Math.min(Math.round(options.width), maxSize));
    const targetH = Math.max(1, Math.min(Math.round(options.height), maxSize));
    if (this.staticShadow?.needsBake) {
      this.bakeStaticShadow?.();
    }
    const prevWidth = this.size.width;
    const prevHeight = this.size.height;
    const prevDpr = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;
    const prevBlur = this.currentSpeedBlur;
    const prevGrade = this.currentBoostGrade;
    const fog = this.scene.fog instanceof Fog ? this.scene.fog : undefined;
    const prevFogFar = fog?.far;
    const prevCamFar = this.camera.far;
    const prevSkyScale = this.sky ? this.sky.scale.clone() : undefined;
    const targetFogFar = Math.max(
      240,
      (options.minFogFar ?? DESKTOP_PHOTO_FOG_FAR) * this.moodVisual.fogFarScale,
    );
    const hideObjects = options.hideObjects ?? [];
    const savedVis = hideObjects.map((obj) => obj.visible);
    let restoreCustom: (() => void) | undefined;
    try {
      for (const obj of hideObjects) obj.visible = false;
      const cleanup = options.beforeCapture?.();
      if (typeof cleanup === "function") restoreCustom = cleanup;
      if (options.clearSpeedFeel !== false) {
        this.post?.setSpeedBlur(0);
        this.post?.setBoostGrade(0);
      }
      if (fog && targetFogFar > fog.far) {
        fog.far = targetFogFar;
        this.camera.far = targetFogFar + FAR_BEYOND_FOG;
        if (this.sky && prevSkyScale) {
          const ratio =
            (this.camera.far - SKY_INSIDE_FAR) / Math.max(1, prevCamFar - SKY_INSIDE_FAR);
          this.sky.scale.copy(prevSkyScale).multiplyScalar(ratio);
        }
      }
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
      this.post?.setSize(targetW, targetH, 1);
      this.camera.aspect = targetW / targetH;
      this.camera.updateProjectionMatrix();
      const nowSeconds = this.frozenTime ?? performance.now() / 1000;
      updateSkyTime(nowSeconds);
      this.post?.setTime(nowSeconds);
      this.cullCity?.(this.camera);
      this.sky?.position.copy(this.camera.position);
      if (this.post) this.post.render();
      else this.renderer.render(this.scene, this.camera);
      options.onFrame(this.canvas);
    } finally {
      restoreCustom?.();
      for (let i = 0; i < hideObjects.length; i++) {
        hideObjects[i]!.visible = savedVis[i]!;
      }
      if (fog && prevFogFar !== undefined) fog.far = prevFogFar;
      this.camera.far = prevCamFar;
      if (this.sky && prevSkyScale) this.sky.scale.copy(prevSkyScale);
      this.post?.setSpeedBlur(prevBlur);
      this.post?.setBoostGrade(prevGrade);
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevWidth, prevHeight, false);
      this.post?.setSize(prevWidth, prevHeight, prevDpr);
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
    }
  }

  render(): void {
    const nowSeconds = this.frozenTime ?? performance.now() / 1000;
    updateSkyTime(nowSeconds);
    this.post?.setTime(nowSeconds);
    if (this.moodVisual.lightning > 0 && !this.reducedMotion) {
      const flash = stormLightning(nowSeconds) * this.moodVisual.lightning;
      setSkyLightning(flash);
      this.fill.intensity = this.moodVisual.fillIntensity + flash * 0.65;
    } else {
      setSkyLightning(0);
      this.fill.intensity = this.moodVisual.fillIntensity;
    }
    if (this.staticShadow?.needsBake) {
      const bakeStart = performance.now();
      this.bakeStaticShadow?.();
      this.onShadowBake?.(performance.now() - bakeStart);
    }
    if (this.onCull) {
      const cullStart = performance.now();
      this.cullCity?.(this.camera);
      this.onCull(performance.now() - cullStart);
    } else {
      this.cullCity?.(this.camera);
    }
    this.renderer.info.reset();
    this.sky?.position.copy(this.camera.position);
    this.beforeRender?.();
    if (this.post) this.post.render();
    else this.timing.time("scene", () => this.renderer.render(this.scene, this.camera));
    this.afterRender?.();
    for (const listener of this.afterRenderListeners) listener();
  }

  renderScene(scene: Scene, camera: Camera): void {
    this.renderer.info.reset();
    this.renderer.render(scene, camera);
  }

  measurePasses(timing: PassTiming): void {
    this.timing = timing;
    if (this.post) this.post.timing = timing;
  }

  dispose(): void {
    this.afterRenderListeners.clear();
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);
    this.post?.dispose();
    this.disposeSky();
    this.scene.clear();
    if (!this.pooled || this.renderer.getContext().isContextLost()) {
      if (this.pooled && pooledStage === this.pooled) pooledStage = undefined;
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
    this.canvas.remove();
  }

  private disposeSky(): void {
    if (this.ownsEnvironment) this.environment?.dispose();
    this.ownsEnvironment = false;
    this.environment = undefined;
    this.scene.environment = null;
    setSkyReflection(null);
    if (!this.sky) return;
    this.sky.removeFromParent();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.sky = undefined;
  }
}
