import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "three";

const BOX_X = 38;
const BOX_Y = 18;
const BOX_Z = 38;
const FLOOR_MID_HEIGHT = 9;
const STREAK_LENGTH = 2.35;
const STREAK_HALF_WIDTH = 0.022;
const FALL_SPEED = 34;
const WIND_X = 4.6;
const WIND_Z = 2.8;

const VERTEX = `
attribute vec3 aSeed;
attribute vec2 aCorner;
uniform float uTime;
uniform vec3 uAnchor;
uniform float uFloorY;
varying vec2 vCorner;
varying float vAlpha;

void main() {
  const vec3 boxSize = vec3(${BOX_X.toFixed(1)}, ${BOX_Y.toFixed(1)}, ${BOX_Z.toFixed(1)});
  const vec3 halfBox = boxSize * 0.5;
  float speedScale = 0.8 + aSeed.x * 0.45;
  float lenScale = (0.75 + aSeed.y * 0.55) * ${STREAK_LENGTH.toFixed(2)};

  vec3 fall = vec3(
    uTime * ${WIND_X.toFixed(2)} * speedScale,
    -uTime * ${FALL_SPEED.toFixed(1)} * speedScale,
    uTime * ${WIND_Z.toFixed(2)} * speedScale
  );

  vec3 center = vec3(uAnchor.x, uFloorY + ${FLOOR_MID_HEIGHT.toFixed(1)}, uAnchor.z);
  vec3 offset = mod(position * boxSize + fall - center + halfBox, boxSize) - halfBox;
  vec3 headPos = center + offset;
  vec3 streakDir = normalize(vec3(${WIND_X.toFixed(2)}, -${FALL_SPEED.toFixed(1)}, ${WIND_Z.toFixed(2)}));
  vec3 toEye = normalize(cameraPosition - headPos);
  vec3 rawSide = cross(streakDir, toEye);
  vec3 side = length(rawSide) > 1e-4 ? normalize(rawSide) : vec3(1.0, 0.0, 0.0);
  vec3 worldPos = headPos - streakDir * (aCorner.y * lenScale) + side * (aCorner.x * ${STREAK_HALF_WIDTH.toFixed(4)});

  vec3 edge = 1.0 - smoothstep(halfBox * 0.72, halfBox, abs(offset));
  float boxFade = edge.x * edge.y * edge.z;

  vec4 view = modelViewMatrix * vec4(worldPos, 1.0);
  float viewDist = length(view.xyz);
  float nearFade = smoothstep(2.0, 5.0, viewDist);
  float farFade = 1.0 - smoothstep(18.0, 28.0, viewDist);

  vCorner = aCorner;
  vAlpha = boxFade * nearFade * farFade * (0.6 + 0.4 * aSeed.z);
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT = `
uniform float uIntensity;
varying vec2 vCorner;
varying float vAlpha;

void main() {
  float across = 1.0 - smoothstep(0.25, 1.0, abs(vCorner.x));
  float along = (1.0 - vCorner.y) * smoothstep(0.0, 0.15, vCorner.y);
  float alpha = vAlpha * across * along * uIntensity * 0.68;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vec3(0.84, 0.94, 1.0) * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface RainStreaksOptions {
  count: number;
  random?: () => number;
}

/**
 * GPU-wrapped volume of camera-facing slanted rain streaks anchored around the active cab.
 * Single draw call, zero per-frame CPU uploads; hidden when rainIntensity is 0.
 */
export class RainStreaks {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly count: number;
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;
  private intensity = 0;

  constructor({ count, random = Math.random }: RainStreaksOptions) {
    this.count = Math.max(1, count);
    const verts = this.count * 4;
    const positions = new Float32Array(verts * 3);
    const seeds = new Float32Array(verts * 3);
    const corners = new Float32Array(verts * 2);
    const indices = new Uint16Array(this.count * 6);
    const quadCorners: readonly (readonly [number, number])[] = [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ];
    for (let i = 0; i < this.count; i++) {
      const px = random();
      const py = random();
      const pz = random();
      const sx = random();
      const sy = random();
      const sz = random();
      const baseV = i * 4;
      for (let c = 0; c < 4; c++) {
        const v = baseV + c;
        const k = v * 3;
        positions[k] = px;
        positions[k + 1] = py;
        positions[k + 2] = pz;
        seeds[k] = sx;
        seeds[k + 1] = sy;
        seeds[k + 2] = sz;
        corners[v * 2] = quadCorners[c]![0];
        corners[v * 2 + 1] = quadCorners[c]![1];
      }
      const idx = i * 6;
      indices[idx] = baseV;
      indices[idx + 1] = baseV + 1;
      indices[idx + 2] = baseV + 2;
      indices[idx + 3] = baseV;
      indices[idx + 4] = baseV + 2;
      indices[idx + 5] = baseV + 3;
    }

    this.geometry.setAttribute("position", new BufferAttribute(positions, 3));
    this.geometry.setAttribute("aSeed", new BufferAttribute(seeds, 3));
    this.geometry.setAttribute("aCorner", new BufferAttribute(corners, 2));
    this.geometry.setIndex(new BufferAttribute(indices, 1));

    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uAnchor: { value: new Vector3() },
        uFloorY: { value: 0 },
        uIntensity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });

    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  get active(): boolean {
    return this.intensity > 0.01;
  }

  setIntensity(intensity: number): void {
    this.intensity = Math.max(0, Math.min(1, intensity));
    this.material.uniforms.uIntensity!.value = this.intensity;
    this.mesh.visible = this.intensity > 0.01;
  }

  update(time: number, anchorX: number, anchorY: number, anchorZ: number, floorY: number): void {
    if (!this.mesh.visible) return;
    this.material.uniforms.uTime!.value = time;
    (this.material.uniforms.uAnchor!.value as Vector3).set(anchorX, anchorY, anchorZ);
    this.material.uniforms.uFloorY!.value = floorY;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
