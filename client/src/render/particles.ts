import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Points,
  PointsMaterial,
  type ColorRepresentation,
} from "three";
import { nearFade, type Eye } from "./nearFade.ts";
import { radialTexture } from "./textures.ts";

const GRAVITY = 14;
const EXPIRING = 1e-6;
const scratch = new Color();

export interface Carry {
  vx: number;
  vz: number;
  drag: number;
}

export const MOMENTUM_GAIN = 2;

const STILL: Carry = { vx: 0, vz: 0, drag: 0 };

export class Particles {
  readonly points: Points;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly base: Float32Array;
  private readonly velocities: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly weight: Float32Array;
  private readonly drag: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly material: PointsMaterial;
  private cursor = 0;
  private alive = 0;
  private drawn = 0;
  private pending = false;

  constructor(
    private readonly capacity = 4096,
    private readonly random: () => number = Math.random,
  ) {
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.base = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity).fill(1);
    this.weight = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    const position = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage);
    const color = new BufferAttribute(this.colors, 3).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute("position", position);
    this.geometry.setAttribute("color", color);
    this.material = new PointsMaterial({
      size: 0.9,
      map: radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.visible = false;
  }

  get count(): number {
    return this.alive;
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: ColorRepresentation,
    life: number,
    weight = 0,
    drag = 0,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const k = i * 3;
    this.positions[k] = x;
    this.positions[k + 1] = y;
    this.positions[k + 2] = z;
    this.velocities[k] = vx;
    this.velocities[k + 1] = vy;
    this.velocities[k + 2] = vz;
    this.drag[i] = drag;
    scratch.set(color).toArray(this.base, i * 3);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.weight[i] = weight;
    this.pending = true;
    this.points.visible = true;
    this.drawn = Math.max(this.drawn, i + 1);
    this.geometry.setDrawRange(0, this.drawn);
  }

  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: readonly ColorRepresentation[],
    speed: number,
    life: number,
    weight = 1,
    carry: Carry = STILL,
  ): void {
    for (let n = 0; n < count; n++) {
      const angle = this.random() * Math.PI * 2;
      const lift = 0.4 + this.random() * 0.8;
      const pace = speed * (0.4 + this.random() * 0.6);
      this.emit(
        x,
        y,
        z,
        carry.vx + Math.cos(angle) * pace,
        lift * speed,
        carry.vz + Math.sin(angle) * pace,
        colors[n % colors.length]!,
        life * (0.6 + this.random() * 0.4),
        weight,
        carry.drag,
      );
    }
  }

  update(dt: number, eye?: Eye): void {
    if (this.alive === 0 && !this.pending) return;
    this.pending = false;
    let alive = 0;
    let last = -1;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      const remaining = this.life[i]! - dt;
      this.life[i] = remaining;
      const k = i * 3;
      if (remaining <= 0) {
        this.colors[k] = this.colors[k + 1] = this.colors[k + 2] = 0;
        continue;
      }
      alive++;
      last = i;
      const slow = Math.exp(-this.drag[i]! * dt);
      this.velocities[k]! *= slow;
      this.velocities[k + 1]! *= slow;
      this.velocities[k + 2]! *= slow;
      this.velocities[k + 1]! -= GRAVITY * this.weight[i]! * dt;
      this.positions[k]! += this.velocities[k]! * dt;
      this.positions[k + 1]! += this.velocities[k + 1]! * dt;
      this.positions[k + 2]! += this.velocities[k + 2]! * dt;
      const fade =
        (remaining / this.maxLife[i]!) *
        nearFade(eye, this.positions[k]!, this.positions[k + 1]!, this.positions[k + 2]!);
      this.colors[k] = this.base[k]! * fade;
      this.colors[k + 1] = this.base[k + 1]! * fade;
      this.colors[k + 2] = this.base[k + 2]! * fade;
    }
    this.alive = alive;
    this.drawn = last + 1;
    this.geometry.setDrawRange(0, this.drawn);
    this.points.visible = alive > 0;
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
  }

  expire(): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! > 0) this.life[i] = EXPIRING;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }
}
