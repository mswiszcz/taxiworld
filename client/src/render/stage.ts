import {
  BackSide,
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
import { EXPOSURE } from "./toneCurve.ts";
import { UNTIMED, type PassTiming } from "./passTimer.ts";
import { PostChain } from "./post/postChain.ts";
import { postSettings } from "./post/postSettings.ts";
import { SpeedFeel } from "./post/speedBlur.ts";
import type { QualityProfile } from "./quality.ts";
import { FAR_BEYOND_FOG, FOG_NEAR, horizonFog } from "./sky.ts";
import { hazeWalls } from "./fogTint.ts";
import { SUN_DIRECTION, snapToShadowTexels } from "./shadowSnap.ts";
import { setSkyReflection } from "./models/parts.ts";

const SHADOW_EXTENT: Record<QualityProfile["name"], number> = { desktop: 90, phone: 70, low: 70 };
const SHADOW_LEAD = 25;
const SUN_DISTANCE = 200;
const WARM_TIMEOUT_MS = 5000;
const ENVIRONMENT_INTENSITY = 0.12;
const SKY_RADIUS = 950;
const SKY_INSIDE_FAR = 50;
const SKY_RENDER_ORDER = Number.MAX_SAFE_INTEGER;
const SKY_SEGMENTS = { around: 64, up: 32 } as const;
const SUN = { color: "#FFE0B8", intensity: 3 } as const;
const FILL = { sky: "#DCD6E2", ground: "#BFA07F", intensity: 2.75 } as const;

function skySphere(panorama: Texture): Mesh<SphereGeometry, MeshBasicMaterial> {
  const sphere = new Mesh(
    new SphereGeometry(SKY_RADIUS, SKY_SEGMENTS.around, SKY_SEGMENTS.up),
    new MeshBasicMaterial({
      map: panorama,
      side: BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  sphere.material.customProgramCacheKey = () => "sky-sphere";
  sphere.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\ngl_Position.z = gl_Position.w;",
    );
  };
  sphere.scale.z = -1;
  sphere.frustumCulled = false;
  sphere.renderOrder = SKY_RENDER_ORDER;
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

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(65, 1, 1);
  private readonly sun = new DirectionalLight(SUN.color, SUN.intensity);
  private readonly post: PostChain | undefined;
  private readonly speedFeel = new SpeedFeel();
  private timing: PassTiming = UNTIMED;
  private readonly ahead = new Vector3();
  private readonly focusPoint = new Vector3();
  private sky: Mesh<SphereGeometry, MeshBasicMaterial> | undefined;
  private environment: WebGLRenderTarget | undefined;
  private size = { width: 1, height: 1 };

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly quality: QualityProfile,
  ) {
    const settings = postSettings(quality.post);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: quality.antialias && !settings,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = quality.shadowMapSize > 0;
    this.renderer.shadowMap.type = PCFShadowMap;

    hazeWalls(quality.post);
    const horizon = horizonFog(quality.post);
    this.scene.background = horizon;
    this.scene.fog = new Fog(horizon, FOG_NEAR, quality.fogFar);
    this.camera.far = quality.fogFar + FAR_BEYOND_FOG;
    this.scene.add(new HemisphereLight(FILL.sky, FILL.ground, FILL.intensity));

    this.sun.castShadow = quality.shadowMapSize > 0;
    this.sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2;
    const shadowCamera = this.sun.shadow.camera;
    const extent = SHADOW_EXTENT[quality.name];
    shadowCamera.left = -extent;
    shadowCamera.right = extent;
    shadowCamera.top = extent;
    shadowCamera.bottom = -extent;
    shadowCamera.near = 1;
    shadowCamera.far = 400;
    this.scene.add(this.sun, this.sun.target);

    this.post = settings && new PostChain(this.renderer, this.scene, this.camera, settings);
    this.resize();
  }

  setSky(panorama: Texture): void {
    this.disposeSky();
    this.sky = skySphere(panorama);
    this.sky.scale.multiplyScalar((this.camera.far - SKY_INSIDE_FAR) / SKY_RADIUS);
    this.scene.add(this.sky);
    const generator = new PMREMGenerator(this.renderer);
    const capture = new Scene().add(this.sky.clone());
    this.environment = generator.fromScene(capture, 0, 1, this.camera.far);
    generator.dispose();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    setSkyReflection(this.environment.texture);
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

  focus(target: Vector3): void {
    this.camera.getWorldDirection(this.ahead).setY(0).normalize();
    this.focusPoint.copy(target).addScaledVector(this.ahead, SHADOW_LEAD);
    snapToShadowTexels(
      this.focusPoint,
      SHADOW_EXTENT[this.quality.name] * 2,
      this.quality.shadowMapSize,
    );
    this.sun.target.position.copy(this.focusPoint);
    this.sun.position.copy(this.focusPoint).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
  }

  driveSpeedFeel(speedShare: number, boost: boolean, dt: number, reducedMotion: boolean): number {
    this.speedFeel.update(speedShare, boost, dt, reducedMotion);
    this.setSpeedBlur(this.speedFeel.blur);
    this.setBoostGrade(this.speedFeel.grade);
    return this.speedFeel.grade;
  }

  setSpeedBlur(strength: number): void {
    this.post?.setSpeedBlur(strength);
  }

  setBoostGrade(grade: number): void {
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

  render(): void {
    this.renderer.info.reset();
    this.sky?.position.copy(this.camera.position);
    if (this.post) this.post.render();
    else this.timing.time("scene", () => this.renderer.render(this.scene, this.camera));
  }

  measurePasses(timing: PassTiming): void {
    this.timing = timing;
    if (this.post) this.post.timing = timing;
  }

  dispose(): void {
    this.post?.dispose();
    this.disposeSky();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  private disposeSky(): void {
    this.environment?.dispose();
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
