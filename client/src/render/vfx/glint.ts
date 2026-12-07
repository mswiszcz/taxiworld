import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Points,
  ShaderMaterial,
  Vector2,
  type Camera,
  type WebGLRenderer,
} from "three";

const PERIOD = 1.8;
const ON_SHARE = 0.3;
const STILL_SCALE = 0.6;
const CAPACITY = 512;
const MAX_POINT_PIXELS = 96;
const GLINT_SIZE = 0.7;
export const GLINT_SHARE = 1 / 6;

export function glintHash(a: number, b: number): number {
  let h = Math.imul(Math.floor(a) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ Math.floor(b), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

export function glintPhase(a: number, b: number, share: number): number | undefined {
  return glintHash(a, b) < share ? glintHash(b + 101, a + 7) : undefined;
}

export function glintScale(time: number, phase: number, reducedMotion: boolean): number {
  if (reducedMotion) return STILL_SCALE;
  const cycle = (time / PERIOD + phase) % 1;
  return cycle < ON_SHARE ? Math.sin((Math.PI * cycle) / ON_SHARE) : 0;
}

const VERTEX = `
attribute float size;
uniform float pixelScale;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = clamp(size * pixelScale / -view.z, 0.0, ${MAX_POINT_PIXELS.toFixed(1)});
}
`;

const FRAGMENT = `
void main() {
  vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
  float arm = pow(p.x, 0.7) + pow(p.y, 0.7);
  if (arm > 1.0) discard;
  gl_FragColor = vec4(arm < 0.45 ? vec3(3.2, 3.0, 2.6) : vec3(2.4, 1.7, 0.4), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Glints {
  readonly root = new Group();
  private readonly positions = new Float32Array(CAPACITY * 3);
  private readonly sizes = new Float32Array(CAPACITY);
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly points: Points;
  private count = 0;

  constructor(private readonly reducedMotion: boolean) {
    this.geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute("size", new BufferAttribute(this.sizes, 1));
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { pixelScale: { value: 1 } },
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    const drawingBuffer = new Vector2();
    this.points.onBeforeRender = (renderer: WebGLRenderer, _scene, camera: Camera) => {
      const target = renderer.getRenderTarget();
      const height = target ? target.height : renderer.getDrawingBufferSize(drawingBuffer).y;
      this.material.uniforms.pixelScale!.value =
        height * 0.5 * camera.projectionMatrix.elements[5]!;
    };
    this.root.add(this.points);
  }

  begin(): void {
    this.count = 0;
  }

  push(x: number, y: number, z: number, phase: number, time: number): void {
    const scale = glintScale(time, phase, this.reducedMotion);
    if (this.count >= CAPACITY || scale <= 0) return;
    const k = this.count * 3;
    this.positions[k] = x;
    this.positions[k + 1] = y;
    this.positions[k + 2] = z;
    this.sizes[this.count] = GLINT_SIZE * scale;
    this.count++;
  }

  end(): void {
    this.geometry.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("size").needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.root.clear();
  }
}
