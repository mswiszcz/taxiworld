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
  type Texture,
} from "three";
import "./flatNormals.ts";
import "./vertexAo.ts";
import "./stylizedLighting.ts";
import { CHAOS_ORB_CONFIG } from "@taxiworld/shared";
import { AdaptiveDpr } from "./adaptiveDpr.ts";
import { FpsGuardrail, type GuardrailAction } from "./fpsGuardrail.ts";
import { EXPOSURE } from "./toneCurve.ts";
import { UNTIMED, type PassTiming } from "./passTimer.ts";
import { PostChain } from "./post/postChain.ts";
import { postSettings } from "./post/postSettings.ts";
import { SpeedFeel } from "./post/speedBlur.ts";
import type { QualityProfile } from "./quality.ts";
import { FAR_BEYOND_FOG, FOG_NEAR, horizonFog } from "./sky.ts";
import { hazeWalls } from "./fogTint.ts";
import { SUN_DIRECTION, snapToShadowTexels } from "./shadowSnap.ts";
import { applySkyShader, updateSkyTime } from "./skyShader.ts";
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
const SMOKE_FOG_COLOR = new Color("#b8c0c8");
const FOG_LIGHTS_COLOR = new Color("#d3dae2");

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

function configureLighting(scene: Scene, sun: DirectionalLight, quality: QualityProfile): void {
  hazeWalls(quality.post);
  const horizon = horizonFog(quality.post);
  scene.background = horizon;
  scene.fog = new Fog(horizon, FOG_NEAR, quality.fogFar);
  scene.add(new HemisphereLight(FILL.sky, FILL.ground, FILL.intensity));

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

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(65, 1, 1);
  private readonly sun = new DirectionalLight(SUN.color, SUN.intensity);
  private post: PostChain | undefined;
  private readonly speedFeel = new SpeedFeel();
  private readonly dprControl: AdaptiveDpr;
  private readonly fpsGuardrail: FpsGuardrail;
  private readonly pooled: PooledStage | undefined;
  private timing: PassTiming = UNTIMED;
  beforeRender?: () => void;
  afterRender?: () => void;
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
  private londonFogIntensity = 0;
  private londonFogLights = false;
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
    configureLighting(this.scene, this.sun, quality);
    this.baseFogColor.copy(horizonFog(quality.post));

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
    this.post?.setSpeedBlur(strength);
  }

  setBoostGrade(grade: number): void {
    this.post?.setBoostGrade(grade);
  }

  setLondonFog(intensity: number, hasFogLights: boolean): void {
    const clamped = Math.min(1, Math.max(0, intensity));
    if (
      clamped === this.londonFogIntensity &&
      hasFogLights === this.londonFogLights &&
      this.scene.fog instanceof Fog
    ) {
      return;
    }
    this.londonFogIntensity = clamped;
    this.londonFogLights = hasFogLights;
    this.applyFog();
  }

  private applyFog(): void {
    if (!(this.scene.fog instanceof Fog)) return;
    const t = this.londonFogIntensity;
    if (t <= 0) {
      this.scene.fog.color.copy(this.baseFogColor);
      this.scene.fog.near = FOG_NEAR;
      this.scene.fog.far = this.quality.fogFar;
      if (this.scene.background instanceof Color) this.scene.background.copy(this.baseFogColor);
      if (this.sky) {
        this.sky.material.opacity = 1;
        this.sky.visible = true;
      }
      return;
    }
    const targetColor = this.londonFogLights ? FOG_LIGHTS_COLOR : SMOKE_FOG_COLOR;
    const targetNear = this.londonFogLights
      ? CHAOS_ORB_CONFIG.fogLightsNear
      : CHAOS_ORB_CONFIG.fogNear;
    const targetFar = this.londonFogLights
      ? CHAOS_ORB_CONFIG.fogLightsFar
      : CHAOS_ORB_CONFIG.fogFar;
    this.scene.fog.color.copy(this.baseFogColor).lerp(targetColor, t);
    this.scene.fog.near = FOG_NEAR + (targetNear - FOG_NEAR) * t;
    this.scene.fog.far = this.quality.fogFar + (targetFar - this.quality.fogFar) * t;
    if (this.scene.background instanceof Color) {
      this.scene.background.copy(this.baseFogColor).lerp(targetColor, t);
    }
    if (this.sky) {
      this.sky.material.opacity = 1 - t;
      this.sky.visible = t < 0.999;
    }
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
    const guardrail = this.fpsGuardrail.sample(frameMs);
    if (guardrail === "disablePost") {
      this.post?.dispose();
      this.post = undefined;
      hazeWalls("off");
      const horizon = horizonFog("off");
      this.baseFogColor.copy(horizon);
      this.scene.background = horizon;
      this.scene.fog = new Fog(horizon, FOG_NEAR, this.quality.fogFar);
      this.applyFog();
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

  render(): void {
    const nowSeconds = performance.now() / 1000;
    updateSkyTime(nowSeconds);
    this.post?.setTime(nowSeconds);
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
