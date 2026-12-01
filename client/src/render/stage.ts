import {
  ACESFilmicToneMapping,
  BackSide,
  Camera,
  Color,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type ColorRepresentation,
  type Texture,
} from "three";
import { applyStudioEnvironment } from "./environment.ts";
import { PostChain } from "./post/postChain.ts";
import { postSettings } from "./post/postSettings.ts";
import type { QualityProfile } from "./quality.ts";
import { SUN_DIRECTION, snapToShadowTexels } from "./shadowSnap.ts";

export interface Atmosphere {
  skyTop: ColorRepresentation;
  horizon: ColorRepresentation;
  fogNear: number;
  fogFar: number;
}

const EXPOSURE = 1.0;
const SHADOW_EXTENT = 70;
const SKY_RADIUS = 950;
const FAR_BEYOND_FOG = 150;
const SKY_INSIDE_FAR = 50;
const SHADOW_LEAD = 25;
const SUN_DISTANCE = 200;
const WARM_TIMEOUT_MS = 5000;
const DEFAULT_ATMOSPHERE = { skyTop: "#1F78F2", horizon: "#86C9FA", fogNear: 220 } as const;

function skyDome(top: Color, horizon: Color): Mesh<SphereGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: top }, horizon: { value: horizon } },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      varying vec3 vDirection;
      void main() {
        float t = pow(clamp(vDirection.y, 0.0, 1.0), 0.45);
        gl_FragColor = vec4(mix(horizon, top, t), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new Mesh(new SphereGeometry(SKY_RADIUS, 24, 12), material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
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
  readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly skyTop = new Color(DEFAULT_ATMOSPHERE.skyTop);
  private readonly horizon = new Color(DEFAULT_ATMOSPHERE.horizon);
  private readonly fog: Fog;
  private readonly sun = new DirectionalLight("#FFE4B8", 2.85);
  private readonly post: PostChain | undefined;
  private readonly ahead = new Vector3();
  private readonly focusPoint = new Vector3();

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
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = quality.shadowMapSize > 0;
    this.renderer.shadowMap.type = PCFShadowMap;

    applyStudioEnvironment(this.renderer, this.scene, 0.4);
    this.scene.background = this.horizon;
    this.fog = new Fog(this.horizon, DEFAULT_ATMOSPHERE.fogNear, quality.fogFar);
    this.scene.fog = this.fog;
    this.camera.far = quality.fogFar + FAR_BEYOND_FOG;
    this.sky = skyDome(this.skyTop, this.horizon);
    this.sky.scale.setScalar((this.camera.far - SKY_INSIDE_FAR) / SKY_RADIUS);
    this.scene.add(new HemisphereLight("#B4DAFF", "#C9CDD2", 1.35));

    this.sun.castShadow = quality.shadowMapSize > 0;
    this.sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2;
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -SHADOW_EXTENT;
    shadowCamera.right = SHADOW_EXTENT;
    shadowCamera.top = SHADOW_EXTENT;
    shadowCamera.bottom = -SHADOW_EXTENT;
    shadowCamera.near = 1;
    shadowCamera.far = 400;
    this.scene.add(this.sun, this.sun.target, this.sky);

    this.post = settings && new PostChain(this.renderer, this.scene, this.camera, settings);
    this.resize();
  }

  setAtmosphere(next: Partial<Atmosphere>): void {
    if (next.skyTop !== undefined) this.skyTop.set(next.skyTop);
    if (next.horizon !== undefined) this.horizon.set(next.horizon);
    if (next.fogNear !== undefined) this.fog.near = next.fogNear;
    if (next.fogFar !== undefined) this.fog.far = Math.min(next.fogFar, this.quality.fogFar);
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.post?.setSize(width, height, this.renderer.getPixelRatio());
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  focus(target: Vector3): void {
    this.camera.getWorldDirection(this.ahead).setY(0).normalize();
    this.focusPoint.copy(target).addScaledVector(this.ahead, SHADOW_LEAD);
    snapToShadowTexels(this.focusPoint, SHADOW_EXTENT * 2, this.quality.shadowMapSize);
    this.sun.target.position.copy(this.focusPoint);
    this.sun.position.copy(this.focusPoint).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
    this.sky.position.copy(this.camera.position);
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
    if (this.post) this.post.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.post?.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
