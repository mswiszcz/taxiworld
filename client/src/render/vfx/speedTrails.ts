import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  MathUtils,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "three";
import { MAX_REACH } from "./trailReach.ts";

const POINTS = 24;
const HALF_WIDTH = 0.35;
const HOVER = 0.15;
const SAMPLE_SECONDS = 0.02;
const RETRACT_PER_SECOND = 25;
const SETTLE_PER_SECOND = 6;
const BOOST_SMOOTH_PER_SECOND = 8;
const GROUND_HUG = 0.6;
const FADE_SPAN = 1.5;
const RIPPLE = { amount: 0.2, speed: 30, spread: 0.9 } as const;
const MIN_LENGTH = 0.01;
const HEX = /^#[0-9a-f]{6}$/i;
const BOOST_STOPS = ["#fff9d6", "#ffbe2e", "#ff5e1a"].map((hex) => new Color(hex));
const FAST_STOPS = ["#ffffff", "#9ef0ff"].map((hex) => new Color(hex));
export const GOLD_TRAIL_STOPS: readonly Color[] = ["#ffffff", "#ffe866", "#ffb000"].map(
  (hex) => new Color(hex),
);
export const CYAN_TRAIL_STOPS: readonly Color[] = ["#ffffff", "#66f2ff", "#00b8ff"].map(
  (hex) => new Color(hex),
);
const WHITE = new Color(1, 1, 1);
const UP = new Vector3(0, 1, 0);
const HEAD_LIGHTEN = 0.65;
const TAIL_DARKEN = 0.55;

const TRAIL_VERTEX_SHADER = /* glsl */ `
attribute vec3 color;
attribute vec2 aEffect;
varying vec3 vColor;
varying vec2 vUv;
varying vec2 vEffect;

void main() {
  vColor = color;
  vUv = uv;
  vEffect = aEffect;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const TRAIL_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uMotion;
varying vec3 vColor;
varying vec2 vUv;
varying vec2 vEffect;

void main() {
  float across = abs(vUv.y - 0.5) * 2.0;
  float aura = pow(clamp(1.0 - across, 0.0, 1.0), 1.6);
  float core = pow(clamp(1.0 - across * 2.2, 0.0, 1.0), 2.2) * (1.0 - vUv.x * 0.65);
  float scroll = vUv.x * 10.0 - uTime * (16.0 + 10.0 * vEffect.y);
  float streak = 1.0 + uMotion * (0.14 * sin(scroll) + 0.08 * sin(scroll * 2.3 + vUv.y * 6.28318));
  float headFade = smoothstep(0.0, 0.045, vUv.x);
  float tailFade = pow(clamp(1.0 - vUv.x, 0.0, 1.0), 1.35);
  float envelope = headFade * tailFade * vEffect.x;
  float boostGlow = mix(1.2, 1.95, vEffect.y);
  vec3 coreColor = mix(vColor, vec3(1.0), 0.72) * boostGlow;
  vec3 rgb = mix(vColor * 1.15, coreColor, clamp(core * 1.15, 0.0, 1.0)) * streak;
  float alpha = clamp((aura * 0.64 + core * 0.58) * envelope * mix(0.75, 1.0, vEffect.y), 0.0, 0.96);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(rgb, alpha);
}
`;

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
  count = 0;
  tailFrac = 1;
  boostTarget = false;
  boost = 0;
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
    this.count = 0;
    this.tailFrac = 1;
    this.grounded = 1;
    this.boostTarget = false;
    this.boost = 0;
    this.placed = false;
  }
}

export class SpeedTrails {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly uvs: Float32Array;
  private readonly effects: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly ribbons: Ribbon[];
  private readonly head = new Vector3();
  private readonly tailEnd = new Vector3();
  private readonly color = new Color();
  private readonly toCamera = new Vector3();
  private readonly along = new Vector3();
  private readonly side = new Vector3();
  private readonly groundSide = new Vector3();
  private readonly current = new Vector3();
  private readonly previous = new Vector3();
  private readonly next = new Vector3();
  private sinceSample = 0;
  private clock = 0;

  constructor(
    count: number,
    private readonly reducedMotion: boolean,
  ) {
    const vertices = count * POINTS * 2;
    this.positions = new Float32Array(vertices * 3);
    this.colors = new Float32Array(vertices * 3);
    this.uvs = new Float32Array(vertices * 2);
    this.effects = new Float32Array(vertices * 2);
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
    this.geometry.setAttribute("uv", new BufferAttribute(this.uvs, 2).setUsage(DynamicDrawUsage));
    this.geometry.setAttribute(
      "aEffect",
      new BufferAttribute(this.effects, 2).setUsage(DynamicDrawUsage),
    );
    this.geometry.setIndex(index);
    this.ribbons = Array.from({ length: count }, () => new Ribbon());
    this.material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMotion: { value: reducedMotion ? 0 : 1 },
      },
      vertexShader: TRAIL_VERTEX_SHADER,
      fragmentShader: TRAIL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.renderOrder = 3;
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
    boost = false,
  ): void {
    const ribbon = this.ribbons[slot]!;
    ribbon.base.copy(base);
    ribbon.tailHeight = tailHeight;
    ribbon.airborne = airborne;
    ribbon.target = Math.min(MAX_REACH, reach);
    ribbon.gradient = gradient;
    ribbon.boostTarget = boost;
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
    this.material.uniforms.uTime!.value = this.clock;
    this.sinceSample += dt;
    const shift = this.sinceSample >= SAMPLE_SECONDS;
    if (shift) this.sinceSample = 0;
    let dirty = false;
    let visible = false;
    for (let slot = 0; slot < this.ribbons.length; slot++) {
      const ribbon = this.ribbons[slot]!;
      if (!ribbon.fed) {
        ribbon.target = 0;
        ribbon.boostTarget = false;
      }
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
    this.geometry.getAttribute("uv").needsUpdate = true;
    this.geometry.getAttribute("aEffect").needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private advance(ribbon: Ribbon, shift: boolean, dt: number): void {
    ribbon.length =
      ribbon.target > ribbon.length
        ? ribbon.target
        : Math.max(ribbon.target, ribbon.length - RETRACT_PER_SECOND * dt);
    if (ribbon.length < MIN_LENGTH) {
      ribbon.forget();
      return;
    }
    const settle = SETTLE_PER_SECOND * dt;
    ribbon.grounded = ribbon.airborne
      ? Math.max(0, ribbon.grounded - settle)
      : Math.min(1, ribbon.grounded + settle);
    const boostTarget = ribbon.boostTarget ? 1 : 0;
    const boostStep = BOOST_SMOOTH_PER_SECOND * dt;
    ribbon.boost =
      boostTarget > ribbon.boost
        ? Math.min(1, ribbon.boost + boostStep)
        : Math.max(0, ribbon.boost - boostStep);
    this.head.copy(ribbon.base);
    this.head.y += trailHeight(ribbon.tailHeight, ribbon.grounded);
    if (!ribbon.placed) {
      ribbon.fill(this.head);
      ribbon.placed = true;
    }
    ribbon.push(this.head, shift);
    this.measure(ribbon);
  }

  private measure(ribbon: Ribbon): void {
    let length = 0;
    ribbon.at(0, this.previous);
    ribbon.count = POINTS;
    ribbon.tailFrac = 1;
    for (let i = 1; i < POINTS; i++) {
      ribbon.at(i, this.current);
      const step = this.current.distanceTo(this.previous);
      if (length + step >= ribbon.length) {
        ribbon.count = i + 1;
        ribbon.tailFrac =
          step > 1e-6 ? Math.max(0, Math.min(1, (ribbon.length - length) / step)) : 1;
        length = ribbon.length;
        break;
      }
      length += step;
      this.previous.copy(this.current);
    }
    ribbon.span = length;
  }

  private clear(slot: number, ribbon: Ribbon): void {
    const from = slot * POINTS * 2 * 3;
    this.positions.fill(0, from, from + POINTS * 2 * 3);
    ribbon.drawn = false;
  }

  private samplePoint(ribbon: Ribbon, index: number, out: Vector3): Vector3 {
    const last = ribbon.count - 1;
    if (index < last) return ribbon.at(index, out);
    if (last <= 0) return ribbon.at(0, out);
    return out.copy(this.tailEnd);
  }

  private write(slot: number, ribbon: Ribbon, camera: Vector3): void {
    const { count, span: total } = ribbon;
    const last = count - 1;
    if (last > 0) {
      ribbon.at(last - 1, this.previous);
      ribbon.at(last, this.next);
      this.tailEnd.lerpVectors(this.previous, this.next, ribbon.tailFrac);
    } else {
      ribbon.at(0, this.tailEnd);
    }
    const fade = Math.min(1, ribbon.length / FADE_SPAN);
    let travelled = 0;
    ribbon.at(0, this.previous);
    for (let i = 0; i < POINTS; i++) {
      const at = Math.min(i, last);
      this.samplePoint(ribbon, at, this.current);
      if (i > 0 && i < count) travelled += this.current.distanceTo(this.previous);
      this.samplePoint(ribbon, Math.max(0, at - 1), this.previous);
      this.samplePoint(ribbon, Math.min(last, at + 1), this.next);
      this.along.subVectors(this.previous, this.next);
      this.toCamera.subVectors(camera, this.current);
      this.side.crossVectors(this.along, this.toCamera);
      if (this.side.lengthSq() < 1e-6) this.side.set(0, 1, 0);
      this.side.normalize();
      if (ribbon.grounded > 0) {
        this.groundSide.crossVectors(this.along, UP);
        if (this.groundSide.lengthSq() >= 1e-6) {
          this.groundSide.normalize();
          if (this.groundSide.dot(this.side) < 0) this.groundSide.negate();
          this.side.lerp(this.groundSide, GROUND_HUG * ribbon.grounded).normalize();
        }
      }
      const along = total > 0 ? Math.min(1, travelled / total) : 1;
      const ripple = this.reducedMotion
        ? 1
        : 1 + RIPPLE.amount * Math.sin(this.clock * RIPPLE.speed - i * RIPPLE.spread);
      const taper = Math.pow(Math.max(0, 1 - along), 0.72);
      this.side.multiplyScalar(HALF_WIDTH * taper * ripple);
      sample(ribbon.gradient, along, this.color);
      const v = (slot * POINTS + i) * 2 * 3;
      const u = (slot * POINTS + i) * 2 * 2;
      const { positions, colors, uvs, effects, current, side, color } = this;
      positions[v] = current.x + side.x;
      positions[v + 1] = current.y + side.y;
      positions[v + 2] = current.z + side.z;
      positions[v + 3] = current.x - side.x;
      positions[v + 4] = current.y - side.y;
      positions[v + 5] = current.z - side.z;
      colors[v] = colors[v + 3] = color.r;
      colors[v + 1] = colors[v + 4] = color.g;
      colors[v + 2] = colors[v + 5] = color.b;
      uvs[u] = uvs[u + 2] = along;
      uvs[u + 1] = 0;
      uvs[u + 3] = 1;
      effects[u] = effects[u + 2] = fade;
      effects[u + 1] = effects[u + 3] = ribbon.boost;
      this.previous.copy(this.current);
    }
  }
}
