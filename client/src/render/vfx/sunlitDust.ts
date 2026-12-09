import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Camera,
  type WebGLRenderer,
} from "three";

const BOX_X = 44;
const BOX_Y = 9;
const BOX_Z = 44;
const FLOOR_MID_HEIGHT = 4.5;

const VERTEX = `
attribute vec3 aSeed;
uniform float uTime;
uniform vec3 uAnchor;
uniform float uFloorY;
uniform float uPixelScale;
varying float vAlpha;

void main() {
  const vec3 boxSize = vec3(${BOX_X.toFixed(1)}, ${BOX_Y.toFixed(1)}, ${BOX_Z.toFixed(1)});
  const vec3 halfBox = boxSize * 0.5;
  float phase = aSeed.x * 6.2831853;
  float speed = aSeed.y;
  float size = aSeed.z;

  vec3 drift = vec3(
    sin(uTime * speed + phase) * 1.4 + uTime * 0.22,
    sin(uTime * (speed * 0.8) + phase * 1.7) * 0.65 + uTime * 0.08,
    cos(uTime * (speed * 0.9) + phase * 1.3) * 1.4 + uTime * 0.14
  );

  vec3 center = vec3(uAnchor.x, uFloorY + ${FLOOR_MID_HEIGHT.toFixed(1)}, uAnchor.z);
  vec3 offset = mod(position * boxSize + drift - center + halfBox, boxSize) - halfBox;
  vec3 worldPos = center + offset;

  vec3 edge = 1.0 - smoothstep(halfBox * 0.75, halfBox, abs(offset));
  float boxFade = edge.x * edge.y * edge.z;

  vec4 view = modelViewMatrix * vec4(worldPos, 1.0);
  float viewDist = length(view.xyz);
  float nearFade = smoothstep(2.0, 5.5, viewDist);
  float farFade = 1.0 - smoothstep(18.0, 22.0, viewDist);
  float shimmer = 0.75 + 0.25 * sin(uTime * 1.4 + phase);

  vAlpha = boxFade * nearFade * farFade * shimmer;
  gl_Position = projectionMatrix * view;
  gl_PointSize = clamp(size * uPixelScale / max(0.5, -view.z), 1.5, 6.5);
}
`;

const FRAGMENT = `
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - 0.5);
  float disc = smoothstep(0.5, 0.08, d);
  float alpha = disc * vAlpha * 0.30;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vec3(1.0, 0.94, 0.78) * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface SunlitDustOptions {
  count: number;
  random?: () => number;
}

/**
 * Desktop-only GPU-wrapped volume of sunlit dust motes floating through street corridors.
 * Zero per-frame CPU iteration or buffer uploads: animates entirely via shader uniforms.
 */
export class SunlitDust {
  readonly points: Points;
  readonly count: number;
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;

  constructor({ count, random = Math.random }: SunlitDustOptions) {
    this.count = Math.max(1, count);
    const positions = new Float32Array(this.count * 3);
    const seeds = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      positions[k] = random();
      positions[k + 1] = random();
      positions[k + 2] = random();
      seeds[k] = random();
      seeds[k + 1] = 0.25 + random() * 0.45;
      seeds[k + 2] = 0.05 + random() * 0.045;
    }

    this.geometry.setAttribute("position", new BufferAttribute(positions, 3));
    this.geometry.setAttribute("aSeed", new BufferAttribute(seeds, 3));

    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uAnchor: { value: new Vector3() },
        uFloorY: { value: 0 },
        uPixelScale: { value: 400 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });

    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.castShadow = false;
    this.points.receiveShadow = false;
    this.points.renderOrder = 3;

    const drawingBuffer = new Vector2();
    this.points.onBeforeRender = (renderer: WebGLRenderer, _scene, camera: Camera) => {
      const target = renderer.getRenderTarget();
      const height = target ? target.height : renderer.getDrawingBufferSize(drawingBuffer).y;
      this.material.uniforms.uPixelScale!.value =
        height * 0.5 * camera.projectionMatrix.elements[5]!;
    };
  }

  update(time: number, anchorX: number, anchorY: number, anchorZ: number, floorY: number): void {
    this.material.uniforms.uTime!.value = time;
    (this.material.uniforms.uAnchor!.value as Vector3).set(anchorX, anchorY, anchorZ);
    this.material.uniforms.uFloorY!.value = floorY;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
