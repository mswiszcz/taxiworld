import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";
import { MAX_REACH } from "./trailReach.ts";

const POINTS = 24;
const HALF_WIDTH = 0.35;
const HOVER = 0.15;
const SAMPLE_SECONDS = 0.02;
const RETRACT_PER_SECOND = 25;
const SETTLE_PER_SECOND = 6;
const RIPPLE = { amount: 0.2, speed: 30, spread: 0.9 } as const;
const MIN_LENGTH = 0.01;
const HEX = /^#[0-9a-f]{6}$/i;
const BOOST_STOPS = ["#e8ffff", "#2fd0ff", "#1f6bff"].map((hex) => new Color(hex));
const FAST_STOPS = ["#ffffff", "#9ef0ff"].map((hex) => new Color(hex));
const WHITE = new Color(1, 1, 1);
const HEAD_LIGHTEN = 0.65;
const TAIL_DARKEN = 0.55;

export type Gradient = readonly Color[];

export function trailHeight(tailHeight: number, grounded: number): number {
  return MathUtils.lerp(tailHeight, HOVER, grounded);
}

const COSMETIC_GRADIENT_LIMIT = 32;
const COSMETIC_GRADIENTS = new Map<string, Gradient>();

export function trailGradient(color: string | undefined, boost: boolean): Gradient {
  if (color === undefined || !HEX.test(color)) return boost ? BOOST_STOPS : FAST_STOPS;
  const known = COSMETIC_GRADIENTS.get(color);
  if (known) return known;
  const middle = new Color(color);
  const stops = [
    middle.clone().lerp(WHITE, HEAD_LIGHTEN),
    middle,
    middle.clone().multiplyScalar(TAIL_DARKEN),
  ];
  if (COSMETIC_GRADIENTS.size >= COSMETIC_GRADIENT_LIMIT) {
    COSMETIC_GRADIENTS.delete(COSMETIC_GRADIENTS.keys().next().value!);
  }
  COSMETIC_GRADIENTS.set(color, stops);
  return stops;
}

function sample(gradient: Gradient, t: number, out: Color): Color {
  const scaled = Math.min(1, Math.max(0, t)) * (gradient.length - 1);
  const lower = Math.min(gradient.length - 2, Math.floor(scaled));
  return out.lerpColors(gradient[lower]!, gradient[lower + 1]!, scaled - lower);
}

class Ribbon {
  private readonly points = new Float32Array(POINTS * 3);
  private first = 0;
  readonly base = new Vector3();
  tailHeight = 0;
  airborne = false;
  grounded = 1;
  target = 0;
  length = 0;
  span = 0;
  gradient: Gradient = FAST_STOPS;
  fed = false;
  placed = false;
  drawn = false;

  at(index: number, out: Vector3): Vector3 {
    return out.fromArray(this.points, ((this.first + index) % POINTS) * 3);
  }

  fill(point: Vector3): void {
    for (let i = 0; i < POINTS; i++) point.toArray(this.points, i * 3);
  }

  push(point: Vector3, advance: boolean): void {
    if (advance) this.first = (this.first + POINTS - 1) % POINTS;
    point.toArray(this.points, this.first * 3);
  }

  forget(): void {
    this.target = 0;
    this.length = 0;
    this.span = 0;
    this.grounded = 1;
    this.placed = false;
  }
}

export class SpeedTrails {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly ribbons: Ribbon[];
  private readonly head = new Vector3();
  private readonly color = new Color();
  private readonly toCamera = new Vector3();
  private readonly along = new Vector3();
  private readonly side = new Vector3();
  private readonly current = new Vector3();
  private readonly previous = new Vector3();
  private readonly next = new Vector3();
  private readonly usableSpan = { count: 0, length: 0 };
  private sinceSample = 0;
  private clock = 0;

  constructor(
    count: number,
    private readonly reducedMotion: boolean,
  ) {
    const vertices = count * POINTS * 2;
    this.positions = new Float32Array(vertices * 3);
    this.colors = new Float32Array(vertices * 3);
    const index: number[] = [];
    for (let r = 0; r < count; r++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const v = (r * POINTS + i) * 2;
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
      }
    }
    this.geometry.setAttribute(
      "position",
      new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage),
    );
    this.geometry.setAttribute(
      "color",
      new BufferAttribute(this.colors, 3).setUsage(DynamicDrawUsage),
    );
    this.geometry.setIndex(index);
    this.ribbons = Array.from({ length: count }, () => new Ribbon());
    this.mesh = new Mesh(
      this.geometry,
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.castShadow = false;
  }

  feed(
    slot: number,
    base: Vector3,
    tailHeight: number,
    airborne: boolean,
    reach: number,
    gradient: Gradient,
  ): void {
    const ribbon = this.ribbons[slot]!;
    ribbon.base.copy(base);
    ribbon.tailHeight = tailHeight;
    ribbon.airborne = airborne;
    ribbon.target = Math.min(MAX_REACH, reach);
    ribbon.gradient = gradient;
    ribbon.fed = true;
  }

  isLive(slot: number): boolean {
    return this.ribbons[slot]!.length >= MIN_LENGTH;
  }

  release(slot: number): void {
    this.ribbons[slot]!.forget();
  }

  update(camera: Vector3, dt: number): void {
    this.clock += dt;
    this.sinceSample += dt;
    const shift = this.sinceSample >= SAMPLE_SECONDS;
    if (shift) this.sinceSample = 0;
    let dirty = false;
    let visible = false;
    for (let slot = 0; slot < this.ribbons.length; slot++) {
      const ribbon = this.ribbons[slot]!;
      if (!ribbon.fed) ribbon.target = 0;
      this.advance(ribbon, shift, dt);
      ribbon.fed = false;
      if (ribbon.length < MIN_LENGTH || ribbon.span < MIN_LENGTH) {
        if (ribbon.drawn) {
          this.clear(slot, ribbon);
          dirty = true;
        }
        continue;
      }
      visible = true;
      dirty = true;
      ribbon.drawn = true;
      this.write(slot, ribbon, camera);
    }
    this.mesh.visible = visible;
    if (!dirty) return;
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }

  private advance(ribbon: Ribbon, shift: boolean, dt: number): void {
    ribbon.length =
      ribbon.target > ribbon.length
        ? ribbon.target
        : Math.max(ribbon.target, ribbon.length - RETRACT_PER_SECOND * dt);
    if (ribbon.length < MIN_LENGTH) {
      ribbon.placed = false;
      ribbon.span = 0;
      return;
    }
    const settle = SETTLE_PER_SECOND * dt;
    ribbon.grounded = ribbon.airborne
      ? Math.max(0, ribbon.grounded - settle)
      : Math.min(1, ribbon.grounded + settle);
    this.head.copy(ribbon.base);
    this.head.y += trailHeight(ribbon.tailHeight, ribbon.grounded);
    if (!ribbon.placed) {
      ribbon.fill(this.head);
      ribbon.placed = true;
    }
    ribbon.push(this.head, shift);
    ribbon.span = this.usable(ribbon).length;
  }

  private usable(ribbon: Ribbon): { count: number; length: number } {
    const result = this.usableSpan;
    let length = 0;
    ribbon.at(0, this.previous);
    result.count = POINTS;
    for (let i = 1; i < POINTS; i++) {
      ribbon.at(i, this.current);
      const step = this.current.distanceTo(this.previous);
      if (length + step > ribbon.length) {
        result.count = i;
        break;
      }
      length += step;
      this.previous.copy(this.current);
    }
    result.length = length;
    return result;
  }

  private clear(slot: number, ribbon: Ribbon): void {
    const from = slot * POINTS * 2 * 3;
    this.positions.fill(0, from, from + POINTS * 2 * 3);
    ribbon.drawn = false;
  }

  private write(slot: number, ribbon: Ribbon, camera: Vector3): void {
    const { count, length: total } = this.usable(ribbon);
    let travelled = 0;
    ribbon.at(0, this.previous);
    for (let i = 0; i < POINTS; i++) {
      const at = Math.min(i, count - 1);
      ribbon.at(at, this.current);
      if (i > 0 && i < count) travelled += this.current.distanceTo(this.previous);
      ribbon.at(Math.max(0, at - 1), this.previous);
      ribbon.at(Math.min(count - 1, at + 1), this.next);
      this.along.subVectors(this.previous, this.next);
      this.toCamera.subVectors(camera, this.current);
      this.side.crossVectors(this.along, this.toCamera);
      if (this.side.lengthSq() < 1e-6) this.side.set(0, 1, 0);
      const along = total > 0 ? travelled / total : 1;
      const ripple = this.reducedMotion
        ? 1
        : 1 + RIPPLE.amount * Math.sin(this.clock * RIPPLE.speed - i * RIPPLE.spread);
      this.side.normalize().multiplyScalar(HALF_WIDTH * (1 - along) * ripple);
      sample(ribbon.gradient, along, this.color);
      const v = (slot * POINTS + i) * 2 * 3;
      const { positions, colors, current, side, color } = this;
      positions[v] = current.x + side.x;
      positions[v + 1] = current.y + side.y;
      positions[v + 2] = current.z + side.z;
      positions[v + 3] = current.x - side.x;
      positions[v + 4] = current.y - side.y;
      positions[v + 5] = current.z - side.z;
      colors[v] = colors[v + 3] = color.r;
      colors[v + 1] = colors[v + 4] = color.g;
      colors[v + 2] = colors[v + 5] = color.b;
      ribbon.at(at, this.previous);
    }
  }
}
