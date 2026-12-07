import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  ShaderMaterial,
  type Blending,
  type ColorRepresentation,
  type Texture,
} from "three";
import { nearFade, type Eye } from "../nearFade.ts";

export interface SoftPointsOptions {
  map: Texture;
  capacity: number;
  blending?: Blending;
  gravity?: number;
  drag?: number;
}

export interface SoftPoint {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: ColorRepresentation;
  life: number;
  size: number;
  grow: number;
  opacity?: number;
}

const scratch = new Color();
const EXPIRING = 1e-6;

export class SoftPoints {
  readonly points: Points;
  private readonly capacity: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly velocities: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly startSize: Float32Array;
  private readonly growth: Float32Array;
  private readonly peak: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly gravity: number;
  private readonly drag: number;
  private readonly attributes: BufferAttribute[];
  private cursor = 0;
  private alive = 0;
  private spanFirst = 0;
  private spanLast = -1;
  private pending = false;

  constructor(options: SoftPointsOptions) {
    const capacity = options.capacity;
    this.capacity = capacity;
    this.gravity = options.gravity ?? 0;
    this.drag = options.drag ?? 0;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity).fill(1);
    this.startSize = new Float32Array(capacity);
    this.growth = new Float32Array(capacity);
    this.peak = new Float32Array(capacity);
    const attribute = (array: Float32Array, size: number) =>
      new BufferAttribute(array, size).setUsage(DynamicDrawUsage);
    const named = {
      position: attribute(this.positions, 3),
      color: attribute(this.colors, 3),
      size: attribute(this.sizes, 1),
      alpha: attribute(this.alphas, 1),
    };
    for (const [name, value] of Object.entries(named)) this.geometry.setAttribute(name, value);
    this.attributes = Object.values(named);
    this.material = new ShaderMaterial({
      uniforms: { map: { value: options.map }, scale: { value: 400 } },
      vertexShader: `
        attribute float size;
        attribute float alpha;
        attribute vec3 color;
        uniform float scale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = alpha > 0.0 ? size * scale / max(0.1, -view.z) : 0.0;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform sampler2D map;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 texel = texture2D(map, gl_PointCoord);
          gl_FragColor = vec4(vColor * texel.rgb, texel.a * vAlpha);
          if (gl_FragColor.a < 0.01) discard;
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: options.blending ?? NormalBlending,
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.visible = false;
  }

  get count(): number {
    return this.alive;
  }

  setViewport(heightPixels: number, fovDegrees: number): void {
    this.material.uniforms.scale!.value =
      heightPixels / (2 * Math.tan((fovDegrees * Math.PI) / 360));
  }

  emit(point: SoftPoint): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const k = i * 3;
    this.positions[k] = point.x;
    this.positions[k + 1] = point.y;
    this.positions[k + 2] = point.z;
    this.velocities[k] = point.vx;
    this.velocities[k + 1] = point.vy;
    this.velocities[k + 2] = point.vz;
    scratch.set(point.color).toArray(this.colors, k);
    this.life[i] = point.life;
    this.maxLife[i] = point.life;
    this.startSize[i] = point.size;
    this.growth[i] = point.grow;
    this.peak[i] = point.opacity ?? 1;
    this.sizes[i] = point.size;
    this.alphas[i] = this.peak[i]!;
    this.pending = true;
    this.points.visible = true;
    this.widenSpan(i, i);
    return i;
  }

  follow(index: number, x: number, z: number): void {
    this.positions[index * 3] = x;
    this.positions[index * 3 + 2] = z;
    this.pending = true;
  }

  update(dt: number, eye?: Eye): void {
    if (this.alive === 0 && !this.pending) return;
    this.pending = false;
    let alive = 0;
    let first = this.capacity;
    let last = -1;
    let liveFirst = this.capacity;
    let liveLast = -1;
    const damping = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      first = Math.min(first, i);
      last = i;
      const remaining = this.life[i]! - dt;
      this.life[i] = remaining;
      if (remaining <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      alive++;
      liveFirst = Math.min(liveFirst, i);
      liveLast = i;
      const k = i * 3;
      this.velocities[k]! *= damping;
      this.velocities[k + 1] = this.velocities[k + 1]! * damping - this.gravity * dt;
      this.velocities[k + 2]! *= damping;
      this.positions[k]! += this.velocities[k]! * dt;
      this.positions[k + 1]! += this.velocities[k + 1]! * dt;
      this.positions[k + 2]! += this.velocities[k + 2]! * dt;
      const age = 1 - remaining / this.maxLife[i]!;
      this.sizes[i] = this.startSize[i]! + this.growth[i]! * age;
      this.alphas[i] =
        this.peak[i]! *
        Math.min(1, age * 8) *
        (1 - age) *
        nearFade(eye, this.positions[k]!, this.positions[k + 1]!, this.positions[k + 2]!);
    }
    this.alive = alive;
    this.points.visible = alive > 0;
    this.spanFirst = liveFirst;
    this.spanLast = liveLast;
    if (alive > 0) this.geometry.setDrawRange(liveFirst, liveLast - liveFirst + 1);
    if (last < 0) return;
    for (const attribute of this.attributes) {
      const size = attribute.itemSize;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(first * size, (last - first + 1) * size);
      attribute.needsUpdate = true;
    }
  }

  private widenSpan(first: number, last: number): void {
    this.spanFirst = this.spanLast < 0 ? first : Math.min(this.spanFirst, first);
    this.spanLast = Math.max(this.spanLast, last);
    this.geometry.setDrawRange(this.spanFirst, this.spanLast - this.spanFirst + 1);
  }

  expire(): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! > 0) this.life[i] = EXPIRING;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
