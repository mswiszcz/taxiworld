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
import { WARM_HIDDEN } from "../warmHidden.ts";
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
  COSMETIC_GRADIENTS.set(color, stops);
  return stops;
}

function sample(gradient: Gradient, t: number, out: Color): Color {
  const scaled = Math.min(1, Math.max(0, t)) * (gradient.length - 1);
  const lower = Math.min(gradient.length - 2, Math.floor(scaled));
  return out.lerpColors(gradient[lower]!, gradient[lower + 1]!, scaled - lower);
}

class Ribbon {
  readonly history = Array.from({ length: POINTS }, () => new Vector3());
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
    this.mesh.userData[WARM_HIDDEN] = true;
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
    const ribbon = this.ribbons[slot]!;
    ribbon.target = 0;
    ribbon.length = 0;
    ribbon.placed = false;
  }

  update(camera: Vector3, dt: number): void {
    this.clock += dt;
    this.sinceSample += dt;
    const shift = this.sinceSample >= SAMPLE_SECONDS;
    if (shift) this.sinceSample = 0;
    let dirty = false;
    let visible = false;
    this.ribbons.forEach((ribbon, slot) => {
      if (!ribbon.fed) ribbon.target = 0;
      this.advance(ribbon, shift, dt);
      ribbon.fed = false;
      if (ribbon.length < MIN_LENGTH || ribbon.span < MIN_LENGTH) {
        if (ribbon.drawn) dirty = this.clear(slot, ribbon) || dirty;
        return;
      }
      visible = true;
      dirty = true;
      ribbon.drawn = true;
      this.write(slot, ribbon, camera);
    });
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
    const points = ribbon.history;
    if (!ribbon.placed) {
      for (const point of points) point.copy(this.head);
      ribbon.placed = true;
    }
    if (shift) points.unshift(points.pop()!);
    points[0]!.copy(this.head);
    ribbon.span = this.clamp(points, ribbon.length);
  }

  private clamp(points: Vector3[], reach: number): number {
    let length = 0;
    for (let i = 1; i < POINTS; i++) {
      const step = points[i]!.distanceTo(points[i - 1]!);
      if (length + step > reach) {
        for (let j = i; j < POINTS; j++) points[j]!.copy(points[i - 1]!);
        return length;
      }
      length += step;
    }
    return length;
  }

  private clear(slot: number, ribbon: Ribbon): boolean {
    const from = slot * POINTS * 2 * 3;
    this.positions.fill(0, from, from + POINTS * 2 * 3);
    ribbon.drawn = false;
    return true;
  }

  private write(slot: number, ribbon: Ribbon, camera: Vector3): void {
    const points = ribbon.history;
    let total = 0;
    for (let i = 1; i < POINTS; i++) total += points[i]!.distanceTo(points[i - 1]!);
    let travelled = 0;
    for (let i = 0; i < POINTS; i++) {
      const point = points[i]!;
      if (i > 0) travelled += point.distanceTo(points[i - 1]!);
      const next = points[Math.min(POINTS - 1, i + 1)]!;
      const previous = points[Math.max(0, i - 1)]!;
      this.along.subVectors(previous, next);
      this.toCamera.subVectors(camera, point);
      this.side.crossVectors(this.along, this.toCamera);
      if (this.side.lengthSq() < 1e-6) this.side.set(0, 1, 0);
      const along = total > 0 ? travelled / total : 1;
      const ripple = this.reducedMotion
        ? 1
        : 1 + RIPPLE.amount * Math.sin(this.clock * RIPPLE.speed - i * RIPPLE.spread);
      this.side.normalize().multiplyScalar(HALF_WIDTH * (1 - along) * ripple);
      sample(ribbon.gradient, along, this.color);
      const v = (slot * POINTS + i) * 2 * 3;
      this.positions[v] = point.x + this.side.x;
      this.positions[v + 1] = point.y + this.side.y;
      this.positions[v + 2] = point.z + this.side.z;
      this.positions[v + 3] = point.x - this.side.x;
      this.positions[v + 4] = point.y - this.side.y;
      this.positions[v + 5] = point.z - this.side.z;
      for (const offset of [0, 3]) {
        this.colors[v + offset] = this.color.r;
        this.colors[v + offset + 1] = this.color.g;
        this.colors[v + offset + 2] = this.color.b;
      }
    }
  }
}
