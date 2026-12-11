import {
  Color,
  DataTexture,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NearestFilter,
  OrthographicCamera,
  RGBADepthPacking,
  RGBAFormat,
  Scene,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Material,
  type Object3D,
  type WebGLRenderer,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { SUN_DIRECTION, snapToShadowTexels } from "./shadowSnap.ts";
import type { QualityProfile } from "./quality.ts";

export const STATIC_SHADOW_SIZE: Record<QualityProfile["name"], number> = {
  desktop: 2048,
  phone: 1024,
  low: 1024,
};
export const STATIC_FAR_SHADOW_SIZE: Record<QualityProfile["name"], number> = {
  desktop: 2048,
  phone: 1024,
  low: 1024,
};
export const LOCAL_STATIC_EXTENT = 56;
export const LOCAL_REBAKE_DISTANCE = 22;
export const STATIC_SHADOW_EXTENT: Record<QualityProfile["name"], number> = {
  desktop: 72,
  phone: 56,
  low: 56,
};
export const STATIC_SHADOW_REBAKE: Record<QualityProfile["name"], number> = {
  desktop: 26,
  phone: 22,
  low: 22,
};
const LOCAL_CAMERA_DISTANCE = 260;

export interface StaticShadowFocus {
  readonly needsBake: boolean;
  updateFocus(point: Vector3): void;
  invalidate?(): void;
}

const RIGHT = new Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
const UP = SUN_DIRECTION.clone().cross(RIGHT).normalize();
const HEIGHT_MIN = -40;
const HEIGHT_MAX = 160;
const FRUSTUM_MARGIN = 50;
const SUN_DIR_GLSL = `vec3(${SUN_DIRECTION.x.toFixed(6)}, ${SUN_DIRECTION.y.toFixed(6)}, ${SUN_DIRECTION.z.toFixed(6)})`;
const RIGHT_GLSL = `vec3(${RIGHT.x.toFixed(6)}, ${RIGHT.y.toFixed(6)}, ${RIGHT.z.toFixed(6)})`;
const UP_GLSL = `vec3(${UP.x.toFixed(6)}, ${UP.y.toFixed(6)}, ${UP.z.toFixed(6)})`;

export interface StaticShadowUniforms {
  uStaticShadowMap: { value: WebGLRenderTarget["texture"] };
  uStaticShadowMatrix: { value: Matrix4 };
  uStaticShadowTexel: { value: Vector2 };
  uStaticShadowCenter: { value: Vector3 };
  uStaticShadowDynamicExtent: { value: number };
  uStaticShadowActive: { value: number };
  uStaticShadowBias: { value: Vector3 };
  uFarStaticShadowMap: { value: WebGLRenderTarget["texture"] };
  uFarStaticShadowMatrix: { value: Matrix4 };
  uFarStaticShadowTexel: { value: Vector2 };
  uFarStaticShadowActive: { value: number };
  uFarStaticShadowBias: { value: Vector3 };
}

const BIAS_MATRIX = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

function requireInclude(source: string, include: string, stage: string): void {
  if (!source.includes(include)) {
    throw new Error(
      `StaticSunShadow: ${stage} shader is missing ${include}; the standard material shader changed`,
    );
  }
}

let activeShadow: StaticSunShadow | undefined;
const PATCHED_MATERIALS = new WeakSet<Material>();

const placeholderTexture = new DataTexture(
  new Uint8Array([255, 255, 255, 255]),
  1,
  1,
  RGBAFormat,
  UnsignedByteType,
);
placeholderTexture.needsUpdate = true;

export const SHARED_UNIFORMS: StaticShadowUniforms = {
  uStaticShadowMap: { value: placeholderTexture },
  uStaticShadowMatrix: { value: new Matrix4() },
  uStaticShadowTexel: { value: new Vector2(1 / 1024, 1 / 1024) },
  uStaticShadowCenter: { value: new Vector3() },
  uStaticShadowDynamicExtent: { value: 0 },
  uStaticShadowActive: { value: 0 },
  uStaticShadowBias: { value: new Vector3(0.16, 0.12, 0.0012) },
  uFarStaticShadowMap: { value: placeholderTexture },
  uFarStaticShadowMatrix: { value: new Matrix4() },
  uFarStaticShadowTexel: { value: new Vector2(1 / 1024, 1 / 1024) },
  uFarStaticShadowActive: { value: 0 },
  uFarStaticShadowBias: { value: new Vector3(0.65, 0.35, 0.0018) },
};

export const STATIC_SHADOW_SAMPLE_GLSL = `
uniform sampler2D uStaticShadowMap;
uniform mat4 uStaticShadowMatrix;
uniform vec2 uStaticShadowTexel;
uniform vec3 uStaticShadowCenter;
uniform float uStaticShadowDynamicExtent;
uniform float uStaticShadowActive;
uniform vec3 uStaticShadowBias;
uniform sampler2D uFarStaticShadowMap;
uniform mat4 uFarStaticShadowMatrix;
uniform vec2 uFarStaticShadowTexel;
uniform float uFarStaticShadowActive;
uniform vec3 uFarStaticShadowBias;
float unpackStaticShadowDepth(const in vec4 v) {
  return dot(v, vec4(255.0 / 256.0, 255.0 / 65536.0, 255.0 / 16777216.0, 1.0 / 16777216.0));
}
float sampleFarStaticShadow(vec3 worldPos, vec3 norm, vec3 sunDir, float angle) {
  vec3 offsetPos = worldPos + norm * uFarStaticShadowBias.x + sunDir * uFarStaticShadowBias.y;
  vec4 coordVec = uFarStaticShadowMatrix * vec4(offsetPos, 1.0);
  vec3 coord = coordVec.xyz / max(coordVec.w, 0.00001);
  if (coord.x <= 0.004 || coord.x >= 0.996 || coord.y <= 0.004 || coord.y >= 0.996 ||
      coord.z <= 0.0 || coord.z >= 1.0) {
    return 1.0;
  }
  float depth = coord.z - uFarStaticShadowBias.z;
  float pcf = 0.0;
  const float radius = 1.25;
  for (int i = 0; i < 4; i++) {
    float r = sqrt((float(i) + 0.5) / 4.0) * radius;
    float theta = float(i) * 2.39996323 + angle;
    vec2 tap = coord.xy + vec2(cos(theta), sin(theta)) * r * uFarStaticShadowTexel;
    pcf += step(depth, unpackStaticShadowDepth(texture2D(uFarStaticShadowMap, tap)));
  }
  pcf *= 0.25;
  float edge = min(min(coord.x, 1.0 - coord.x), min(coord.y, 1.0 - coord.y));
  return mix(1.0, pcf, smoothstep(0.004, 0.04, edge));
}
float sampleStaticShadow(vec3 worldPos, vec3 worldNorm) {
  vec3 sunDir = normalize(${SUN_DIR_GLSL});
  vec3 norm = normalize(worldNorm);
  float angle = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec3 offsetPos = worldPos + norm * uStaticShadowBias.x + sunDir * uStaticShadowBias.y;
  vec4 coordVec = uStaticShadowMatrix * vec4(offsetPos, 1.0);
  vec3 coord = coordVec.xyz / max(coordVec.w, 0.00001);
  float localWeight = 0.0;
  if (coord.x > 0.004 && coord.x < 0.996 && coord.y > 0.004 && coord.y < 0.996 &&
      coord.z > 0.0 && coord.z < 1.0) {
    float edge = min(min(coord.x, 1.0 - coord.x), min(coord.y, 1.0 - coord.y));
    localWeight = smoothstep(0.004, 0.10, edge);
  }
  float localPcf = 1.0;
  if (localWeight > 0.001) {
    float depth = coord.z - uStaticShadowBias.z;
    float pcf = 0.0;
    const float radius = 2.1;
    for (int i = 0; i < 8; i++) {
      float r = sqrt((float(i) + 0.5) / 8.0) * radius;
      float theta = float(i) * 2.39996323 + angle;
      vec2 tap = coord.xy + vec2(cos(theta), sin(theta)) * r * uStaticShadowTexel;
      pcf += step(depth, unpackStaticShadowDepth(texture2D(uStaticShadowMap, tap)));
    }
    pcf *= 0.125;
    localPcf = pcf;
    if (localWeight >= 0.999) {
      return localPcf;
    }
  }
  float farShadow = uFarStaticShadowActive > 0.5
    ? sampleFarStaticShadow(worldPos, norm, sunDir, angle)
    : 1.0;
  return mix(farShadow, localPcf, localWeight);
}`;

export function bindStaticShadowUniforms(
  target: Record<string, { value: unknown }>,
  uniforms: StaticShadowUniforms = SHARED_UNIFORMS,
): void {
  target.uStaticShadowMap = uniforms.uStaticShadowMap;
  target.uStaticShadowMatrix = uniforms.uStaticShadowMatrix;
  target.uStaticShadowTexel = uniforms.uStaticShadowTexel;
  target.uStaticShadowCenter = uniforms.uStaticShadowCenter;
  target.uStaticShadowDynamicExtent = uniforms.uStaticShadowDynamicExtent;
  target.uStaticShadowActive = uniforms.uStaticShadowActive;
  target.uStaticShadowBias = uniforms.uStaticShadowBias;
  target.uFarStaticShadowMap = uniforms.uFarStaticShadowMap;
  target.uFarStaticShadowMatrix = uniforms.uFarStaticShadowMatrix;
  target.uFarStaticShadowTexel = uniforms.uFarStaticShadowTexel;
  target.uFarStaticShadowActive = uniforms.uFarStaticShadowActive;
  target.uFarStaticShadowBias = uniforms.uFarStaticShadowBias;
}

function patchMaterialWithUniforms(
  material: MeshStandardMaterial,
  uniforms: StaticShadowUniforms,
): void {
  if (PATCHED_MATERIALS.has(material)) return;
  PATCHED_MATERIALS.add(material);
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${prevKey ? prevKey.call(material) : ""}|static-shadow`;
  material.onBeforeCompile = (
    shader: WebGLProgramParametersWithUniforms,
    renderer: WebGLRenderer,
  ) => {
    prevCompile.call(material, shader, renderer);
    bindStaticShadowUniforms(shader.uniforms, uniforms);

    requireInclude(shader.vertexShader, "#include <common>", "vertex");
    requireInclude(shader.vertexShader, "#include <project_vertex>", "vertex");
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vStaticWorldPos;\nvarying vec3 vStaticWorldNormal;",
      )
      .replace(
        "#include <project_vertex>",
        `vec4 staticWp = vec4(transformed, 1.0);
vec3 staticWn = objectNormal;
#ifdef USE_BATCHING
  staticWp = batchingMatrix * staticWp;
  staticWn = mat3(batchingMatrix) * staticWn;
#endif
#ifdef USE_INSTANCING
  staticWp = instanceMatrix * staticWp;
  staticWn = mat3(instanceMatrix) * staticWn;
#endif
vStaticWorldPos = (modelMatrix * staticWp).xyz;
vec3 staticNormRaw = mat3(modelMatrix) * staticWn;
vStaticWorldNormal = dot(staticNormRaw, staticNormRaw) > 1e-6 ? normalize(staticNormRaw) : vec3(0.0, 1.0, 0.0);
#include <project_vertex>`,
      );

    requireInclude(shader.fragmentShader, "#include <common>", "fragment");
    requireInclude(shader.fragmentShader, "#include <lights_fragment_end>", "fragment");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${STATIC_SHADOW_SAMPLE_GLSL}
varying vec3 vStaticWorldPos;
varying vec3 vStaticWorldNormal;`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
if (uStaticShadowActive > 0.5) {
  vec3 staticRel = vStaticWorldPos - uStaticShadowCenter;
  float staticSunBox = max(abs(dot(staticRel, ${RIGHT_GLSL})), abs(dot(staticRel, ${UP_GLSL})));
  float outside = uStaticShadowDynamicExtent <= 0.0 ? 1.0 : smoothstep(uStaticShadowDynamicExtent - 14.0, uStaticShadowDynamicExtent - 2.0, staticSunBox);
  float staticShadow = sampleStaticShadow(vStaticWorldPos, vStaticWorldNormal);
  float staticFactor = mix(1.0, staticShadow, outside);
  reflectedLight.directDiffuse *= staticFactor;
  reflectedLight.directSpecular *= staticFactor;
}`,
      );
  };
  material.needsUpdate = true;
}

export function applySharedStaticShadowMaterial(material: MeshStandardMaterial): void {
  patchMaterialWithUniforms(material, SHARED_UNIFORMS);
}

export function applySharedStaticShadow(root: Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as { isMesh?: boolean; material?: Material | Material[] };
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material instanceof MeshStandardMaterial) {
        patchMaterialWithUniforms(material, SHARED_UNIFORMS);
      }
    }
  });
}

function createShadowTarget(size: number): WebGLRenderTarget {
  return new WebGLRenderTarget(size, size, {
    format: RGBAFormat,
    type: UnsignedByteType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: true,
    generateMipmaps: false,
  });
}

function buildBoundsCamera(bounds: { minX: number; maxX: number; minY: number; maxY: number }): {
  camera: OrthographicCamera;
  matrix: Matrix4;
  width: number;
  height: number;
  depthRange: number;
} {
  const corners: Vector3[] = [];
  for (const x of [bounds.minX, bounds.maxX]) {
    for (const y of [HEIGHT_MIN, HEIGHT_MAX]) {
      for (const z of [-bounds.maxY, -bounds.minY]) {
        corners.push(new Vector3(x, y, z));
      }
    }
  }
  const center = new Vector3();
  for (const corner of corners) center.add(corner);
  center.multiplyScalar(1 / corners.length);

  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let top = -Infinity;
  let depthMin = Infinity;
  let depthMax = -Infinity;
  const relative = new Vector3();
  for (const corner of corners) {
    relative.copy(corner).sub(center);
    const u = relative.dot(RIGHT);
    const v = relative.dot(UP);
    const d = relative.dot(SUN_DIRECTION);
    left = Math.min(left, u);
    right = Math.max(right, u);
    bottom = Math.min(bottom, v);
    top = Math.max(top, v);
    depthMin = Math.min(depthMin, d);
    depthMax = Math.max(depthMax, d);
  }
  const depthSpan = depthMax - depthMin;
  const cameraDistance = depthSpan / 2 + FRUSTUM_MARGIN;
  const farPlane = depthSpan + FRUSTUM_MARGIN * 2;
  const camera = new OrthographicCamera(left, right, top, bottom, 1, farPlane);
  camera.up.copy(UP);
  camera.position.copy(center).addScaledVector(SUN_DIRECTION, cameraDistance);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const matrix = BIAS_MATRIX.clone()
    .multiply(camera.projectionMatrix)
    .multiply(camera.matrixWorldInverse);
  return { camera, matrix, width: right - left, height: top - bottom, depthRange: farPlane - 1 };
}

function farShadowBias(width: number, height: number, depthRange: number, size: number): Vector3 {
  const maxTexel = Math.max(width / size, height / size);
  return new Vector3(
    Math.max(0.25, maxTexel * 0.55),
    Math.max(0.2, maxTexel * 0.4),
    Math.max(0.5, maxTexel * 1.35) / Math.max(1, depthRange),
  );
}

export class StaticSunShadow implements StaticShadowFocus {
  readonly target: WebGLRenderTarget;
  readonly camera: OrthographicCamera;
  readonly farTarget: WebGLRenderTarget | undefined;
  readonly farCamera: OrthographicCamera | undefined;
  readonly depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  readonly uniforms: StaticShadowUniforms;
  private readonly localExtent: number;
  private readonly rebakeDistance: number;
  private readonly size: number;
  private readonly pendingCenter = new Vector3();
  private readonly bakedCenter = new Vector3();
  private hasBaked = false;
  private hasBakedFar = false;
  needsBake = false;

  constructor(
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    size: number,
    dynamicExtent: number,
    localExtent = 0,
    rebakeDistance = LOCAL_REBAKE_DISTANCE,
    farSize = localExtent > 0 ? size : 0,
  ) {
    this.localExtent = localExtent;
    this.rebakeDistance = rebakeDistance;
    this.size = size;
    this.target = createShadowTarget(size);

    if (localExtent > 0) {
      this.camera = new OrthographicCamera(
        -localExtent,
        localExtent,
        localExtent,
        -localExtent,
        1,
        LOCAL_CAMERA_DISTANCE * 2,
      );
      this.camera.up.copy(UP);
      this.pendingCenter.set((bounds.minX + bounds.maxX) / 2, 0, -(bounds.minY + bounds.maxY) / 2);
      const far = farSize > 0 ? buildBoundsCamera(bounds) : undefined;
      this.farTarget = far ? createShadowTarget(farSize) : undefined;
      this.farCamera = far?.camera;
      this.uniforms = {
        uStaticShadowMap: { value: this.target.texture },
        uStaticShadowMatrix: { value: new Matrix4() },
        uStaticShadowTexel: { value: new Vector2(1 / size, 1 / size) },
        uStaticShadowCenter: { value: new Vector3() },
        uStaticShadowDynamicExtent: { value: dynamicExtent },
        uStaticShadowActive: { value: 0 },
        uStaticShadowBias: {
          value:
            localExtent >= 70 ? new Vector3(0.1, 0.07, 0.0009) : new Vector3(0.09, 0.06, 0.0008),
        },
        uFarStaticShadowMap: {
          value: this.farTarget ? this.farTarget.texture : placeholderTexture,
        },
        uFarStaticShadowMatrix: { value: far ? far.matrix : new Matrix4() },
        uFarStaticShadowTexel: {
          value: new Vector2(1 / Math.max(1, farSize), 1 / Math.max(1, farSize)),
        },
        uFarStaticShadowActive: { value: 0 },
        uFarStaticShadowBias: {
          value: far
            ? farShadowBias(far.width, far.height, far.depthRange, farSize)
            : new Vector3(0.65, 0.35, 0.0018),
        },
      };
      this.aimLocalCamera(this.pendingCenter);
      return;
    }

    const full = buildBoundsCamera(bounds);
    this.camera = full.camera;
    this.uniforms = {
      uStaticShadowMap: { value: this.target.texture },
      uStaticShadowMatrix: { value: full.matrix },
      uStaticShadowTexel: { value: new Vector2(1 / size, 1 / size) },
      uStaticShadowCenter: { value: new Vector3() },
      uStaticShadowDynamicExtent: { value: dynamicExtent },
      uStaticShadowActive: { value: 0 },
      uStaticShadowBias: { value: new Vector3(0.65, 0.35, 0.0018) },
      uFarStaticShadowMap: { value: placeholderTexture },
      uFarStaticShadowMatrix: { value: new Matrix4() },
      uFarStaticShadowTexel: { value: new Vector2(1 / 1024, 1 / 1024) },
      uFarStaticShadowActive: { value: 0 },
      uFarStaticShadowBias: { value: new Vector3(0.65, 0.35, 0.0018) },
    };
  }

  get needsFarBake(): boolean {
    return Boolean(this.farTarget && !this.hasBakedFar);
  }

  private syncSharedUniforms(): void {
    SHARED_UNIFORMS.uStaticShadowMap.value = this.uniforms.uStaticShadowMap.value;
    SHARED_UNIFORMS.uStaticShadowMatrix.value.copy(this.uniforms.uStaticShadowMatrix.value);
    SHARED_UNIFORMS.uStaticShadowTexel.value.copy(this.uniforms.uStaticShadowTexel.value);
    SHARED_UNIFORMS.uStaticShadowCenter.value.copy(this.uniforms.uStaticShadowCenter.value);
    SHARED_UNIFORMS.uStaticShadowDynamicExtent.value =
      this.uniforms.uStaticShadowDynamicExtent.value;
    SHARED_UNIFORMS.uStaticShadowActive.value = this.uniforms.uStaticShadowActive.value;
    SHARED_UNIFORMS.uStaticShadowBias.value.copy(this.uniforms.uStaticShadowBias.value);
    SHARED_UNIFORMS.uFarStaticShadowMap.value = this.uniforms.uFarStaticShadowMap.value;
    SHARED_UNIFORMS.uFarStaticShadowMatrix.value.copy(this.uniforms.uFarStaticShadowMatrix.value);
    SHARED_UNIFORMS.uFarStaticShadowTexel.value.copy(this.uniforms.uFarStaticShadowTexel.value);
    SHARED_UNIFORMS.uFarStaticShadowActive.value = this.uniforms.uFarStaticShadowActive.value;
    SHARED_UNIFORMS.uFarStaticShadowBias.value.copy(this.uniforms.uFarStaticShadowBias.value);
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- module singleton tracks the active shadow
    activeShadow = this;
  }

  private aimLocalCamera(center: Vector3): void {
    const snapped = snapToShadowTexels(center.clone(), this.localExtent * 2, this.size);
    this.camera.position.copy(snapped).addScaledVector(SUN_DIRECTION, LOCAL_CAMERA_DISTANCE);
    this.camera.lookAt(snapped);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
    this.uniforms.uStaticShadowMatrix.value
      .copy(BIAS_MATRIX)
      .multiply(this.camera.projectionMatrix)
      .multiply(this.camera.matrixWorldInverse);
  }

  private renderDepthTarget(
    renderer: WebGLRenderer,
    scene: Scene,
    target: WebGLRenderTarget,
    camera: OrthographicCamera,
  ): void {
    const savedTarget = renderer.getRenderTarget();
    const savedColor = new Color();
    renderer.getClearColor(savedColor);
    const savedAlpha = renderer.getClearAlpha();
    const savedAutoClear = renderer.autoClear;
    const savedOverride = scene.overrideMaterial;
    const savedBackground = scene.background;
    const hidden: Object3D[] = [];
    scene.traverse((object) => {
      if (!object.visible || !(object instanceof Mesh)) return;
      const materials: Material[] = [object.material].flat();
      if (materials.some((material) => material.transparent)) {
        hidden.push(object);
        object.visible = false;
      }
    });
    try {
      scene.overrideMaterial = this.depthMaterial;
      scene.background = null;
      renderer.autoClear = true;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xffffff, 1.0);
      renderer.render(scene, camera);
    } finally {
      for (const object of hidden) object.visible = true;
      scene.background = savedBackground;
      scene.overrideMaterial = savedOverride;
      renderer.autoClear = savedAutoClear;
      renderer.setRenderTarget(savedTarget);
      renderer.setClearColor(savedColor, savedAlpha);
    }
  }

  bakeFar(renderer: WebGLRenderer, scene: Scene): void {
    if (!this.farTarget || !this.farCamera || renderer.getContext().isContextLost()) return;
    this.renderDepthTarget(renderer, scene, this.farTarget, this.farCamera);
    this.uniforms.uFarStaticShadowActive.value = 1;
    this.hasBakedFar = true;
    this.syncSharedUniforms();
  }

  bake(renderer: WebGLRenderer, scene: Scene): void {
    if (renderer.getContext().isContextLost()) return;
    if (this.needsFarBake) this.bakeFar(renderer, scene);
    if (this.localExtent > 0) this.aimLocalCamera(this.pendingCenter);
    this.renderDepthTarget(renderer, scene, this.target, this.camera);
    this.uniforms.uStaticShadowActive.value = 1;
    if (this.localExtent > 0) this.bakedCenter.copy(this.pendingCenter);
    this.hasBaked = true;
    this.needsBake = false;
    this.syncSharedUniforms();
  }

  apply(material: MeshStandardMaterial): void {
    patchMaterialWithUniforms(material, this.uniforms);
  }

  applyToTree(root: Object3D): void {
    if (!activeShadow || activeShadow === this) this.syncSharedUniforms();
    applySharedStaticShadow(root);
  }

  updateFocus(point: Vector3): void {
    this.uniforms.uStaticShadowCenter.value.copy(point);
    if (this.localExtent > 0) {
      this.pendingCenter.copy(point);
      if (!this.hasBaked || this.pendingCenter.distanceTo(this.bakedCenter) > this.rebakeDistance) {
        this.needsBake = true;
      }
    }
    if (activeShadow === this || !activeShadow) this.syncSharedUniforms();
  }

  invalidate(): void {
    this.hasBaked = false;
    this.hasBakedFar = false;
    this.needsBake = true;
  }

  dispose(): void {
    this.uniforms.uStaticShadowActive.value = 0;
    this.uniforms.uFarStaticShadowActive.value = 0;
    if (activeShadow === this) {
      SHARED_UNIFORMS.uStaticShadowActive.value = 0;
      SHARED_UNIFORMS.uFarStaticShadowActive.value = 0;
      SHARED_UNIFORMS.uStaticShadowMap.value = placeholderTexture;
      SHARED_UNIFORMS.uFarStaticShadowMap.value = placeholderTexture;
      activeShadow = undefined;
    }
    this.target.dispose();
    this.farTarget?.dispose();
    this.depthMaterial.dispose();
  }
}
