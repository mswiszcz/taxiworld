import {
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { nearFade, type Eye } from "../nearFade.ts";
import type { CabPoseFx } from "./cabEffects.ts";

export const AIR_MAX_LIFE = 0.32;

export interface AirEmitState {
  active: boolean;
  airTime: number;
  boost: boolean;
  groundHeight: number;
  reachAlong: number;
  reachAcross: number;
  bodyScale: number;
  doubleDecker: boolean;
}

const AIR_MIN_SECONDS = 0.05;
const AIR_RAMP_SECONDS = 0.2;
const BIG_AIR_SECONDS = 0.5;
const BASE_RATE = 95;
const BOOST_RATE = 60;
const MIN_DENSITY = 0.5;
const CALM_RATE = 0.45;
const CALM_FLOW = 0.55;
const VELOCITY_SMOOTHING = 16;
const TELEPORT_METRES = 12;
const MIN_FLOW_SPEED = 4;
const FALLBACK_SPEED = 22;
const AROUND_SHARE = 0.55;
const HALF_LENGTH = 2.3;
const HALF_WIDTH = 1.05;
const CAB_HEIGHT = 1.65;
const DOUBLE_DECKER_HEIGHT = 2.1;
const GROUND_MARGIN = 0.14;
const MIN_DROP_BAND = 0.35;
const MAX_DROP_BAND = 1.5;
const DROP_CLEARANCE_SHARE = 0.65;
const BILLBOARD_SPIN = 3.2;

const KIND_STRIPE = 0;
const KIND_PUFF = 1;
const KIND_STAR = 2;

const VERTEX_SHADER = /* glsl */ `
attribute vec3 aAxis;
attribute vec2 aSize;
attribute vec4 aMeta;

varying vec2 vUv;
varying vec4 vMeta;
varying float vFlip;

void main() {
  vUv = uv;
  vMeta = aMeta;
  vFlip = aAxis.z;

  vec3 worldCenter = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  if (aMeta.y < 0.5) {
    vec3 axis = normalize(aAxis);
    vec3 toEye = cameraPosition - worldCenter;
    vec3 side = cross(axis, toEye);
    float sideLen = length(side);
    side = sideLen > 1e-4 ? side / sideLen : vec3(0.0, 1.0, 0.0);
    vec3 worldPos = worldCenter + axis * (position.x * aSize.x) + side * (position.y * aSize.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  } else {
    vec2 spun = vec2(
      position.x * aAxis.x - position.y * aAxis.y,
      position.x * aAxis.y + position.y * aAxis.x
    ) * aSize;
    vec4 mvPos = viewMatrix * vec4(worldCenter, 1.0);
    mvPos.xy += spun;
    gl_Position = projectionMatrix * mvPos;
  }
}
`;

const FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec4 vMeta;
varying float vFlip;

const vec3 SOFT_WHITE = vec3(0.92, 0.95, 1.0);
const vec3 PURE_WHITE = vec3(1.0, 1.0, 1.0);

void main() {
  float age = vMeta.x;
  float kind = vMeta.y;
  float seed = vMeta.z;
  float fade = vMeta.w;
  if (fade <= 0.01) discard;

  vec3 rgb = PURE_WHITE;
  float alpha = 0.0;

  if (kind < 0.5) {
    float head = smoothstep(0.0, 0.18, age);
    float tail = smoothstep(0.52, 1.0, age);
    float s = (vUv.x - tail) / max(0.001, head - tail);
    if (s <= 0.0 || s >= 1.0) discard;
    if (seed > 0.65 && s > 0.15 && s < 0.22) discard;
    float profile = pow(s, 0.6) * pow(1.0 - s, 0.38) * 1.72;
    float edge = (abs(vUv.y - 0.5) * 2.0) / max(profile, 0.001);
    if (edge > 1.0) discard;
    float body = pow(clamp(1.0 - edge, 0.0, 1.0), 0.75);
    float core = pow(clamp(1.0 - edge * 1.9, 0.0, 1.0), 1.6) * smoothstep(0.05, 0.45, s);
    rgb = mix(SOFT_WHITE, PURE_WHITE, clamp(core * 0.8 + 0.25, 0.0, 1.0)) * (1.0 + 0.18 * core);
    alpha = (body * 0.68 + core * 0.32) * fade * 0.88;
  } else if (kind < 1.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    p.x *= vFlip;
    float scale = smoothstep(0.0, 0.16, age) * (1.0 - smoothstep(0.68, 1.0, age));
    p /= max(scale, 0.001);
    float c1 = length(p - vec2(-0.18, 0.02)) - 0.44;
    float c2 = length(p - vec2(0.24, -0.06)) - 0.34;
    float c3 = length(p - vec2(0.02, 0.24)) - 0.32;
    float d = min(min(c1, c2), c3);
    if (d > 0.0) discard;
    rgb = mix(SOFT_WHITE, PURE_WHITE, smoothstep(-0.35, 0.35, p.y));
    alpha = smoothstep(0.0, -0.26, d) * fade * 0.62;
  } else {
    vec2 p = (vUv - 0.5) * 2.0;
    float scale = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.60, 1.0, age));
    p /= max(scale, 0.001);
    float star = pow(abs(p.x), 0.58) + pow(abs(p.y), 0.58) - 0.88;
    if (star > 0.0) discard;
    rgb = PURE_WHITE * 1.15;
    alpha = smoothstep(0.0, -0.35, star) * fade * 0.85;
  }

  if (alpha < 0.01) discard;
  gl_FragColor = vec4(rgb, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class AirStripes {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;

  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly floor: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly kinds: Uint8Array;
  private readonly seeds: Float32Array;
  private readonly angles: Float32Array;
  private readonly spins: Float32Array;
  private readonly flips: Float32Array;

  private readonly axisArray: Float32Array;
  private readonly sizeArray: Float32Array;
  private readonly metaArray: Float32Array;

  private readonly axisAttr: InstancedBufferAttribute;
  private readonly sizeAttr: InstancedBufferAttribute;
  private readonly metaAttr: InstancedBufferAttribute;

  private readonly matrix = new Matrix4();
  private readonly velSmooth = new Vector3();
  private readonly flowDir = new Vector3();

  private alive = 0;
  private spawnDebt = 0;
  private airElapsed = 0;
  private hasPrev = false;
  private prevX = 0;
  private prevY = 0;
  private prevZ = 0;

  constructor(
    private readonly capacity: number,
    private readonly vfx: number,
    private readonly random: () => number,
    private readonly reducedMotion: boolean,
  ) {
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.floor = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity).fill(AIR_MAX_LIFE);
    this.kinds = new Uint8Array(capacity);
    this.seeds = new Float32Array(capacity);
    this.angles = new Float32Array(capacity);
    this.spins = new Float32Array(capacity);
    this.flips = new Float32Array(capacity);

    this.axisArray = new Float32Array(capacity * 3);
    this.sizeArray = new Float32Array(capacity * 2);
    this.metaArray = new Float32Array(capacity * 4);

    this.axisAttr = new InstancedBufferAttribute(this.axisArray, 3).setUsage(DynamicDrawUsage);
    this.sizeAttr = new InstancedBufferAttribute(this.sizeArray, 2).setUsage(DynamicDrawUsage);
    this.metaAttr = new InstancedBufferAttribute(this.metaArray, 4).setUsage(DynamicDrawUsage);

    const geometry = new PlaneGeometry(1, 1);
    geometry.setAttribute("aAxis", this.axisAttr);
    geometry.setAttribute("aSize", this.sizeAttr);
    geometry.setAttribute("aMeta", this.metaAttr);

    const material = new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      fog: false,
      toneMapped: true,
    });

    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  get count(): number {
    return this.alive;
  }

  update(pose: CabPoseFx, state: AirEmitState, dt: number, eye?: Eye): void {
    this.trackVelocity(pose, dt);

    if (state.active) {
      this.airElapsed += dt;
      const elapsed = state.airTime >= 0 ? state.airTime : this.airElapsed;
      if (elapsed >= AIR_MIN_SECONDS) {
        const energy = Math.min(1, (elapsed - AIR_MIN_SECONDS) / AIR_RAMP_SECONDS);
        const boosted = state.boost || elapsed >= BIG_AIR_SECONDS;
        const rate =
          (BASE_RATE + (boosted ? BOOST_RATE : 0)) *
          (0.45 + 0.55 * energy) *
          Math.max(this.vfx, MIN_DENSITY) *
          (this.reducedMotion ? CALM_RATE : 1);
        this.spawnDebt += rate * dt;
        while (this.spawnDebt >= 1) {
          this.spawnDebt -= 1;
          this.emit(pose, state, boosted);
        }
      }
    } else {
      this.airElapsed = 0;
      this.spawnDebt = 0;
    }

    let i = 0;
    while (i < this.alive) {
      const remaining = this.life[i]! - dt;
      if (remaining <= 0) {
        this.remove(i);
        continue;
      }
      this.life[i] = remaining;
      this.px[i]! += this.vx[i]! * dt;
      const nextY = this.py[i]! + this.vy[i]! * dt;
      this.py[i] = Math.max(this.floor[i]!, nextY);
      this.pz[i]! += this.vz[i]! * dt;
      if (!this.reducedMotion && this.kinds[i] !== KIND_STRIPE) {
        this.angles[i]! += this.spins[i]! * dt;
      }
      this.writeSlot(i, eye);
      i++;
    }

    this.mesh.count = this.alive;
    this.mesh.visible = this.alive > 0;
    if (this.alive === 0) return;

    this.upload(this.mesh.instanceMatrix, 16);
    this.upload(this.axisAttr, 3);
    this.upload(this.sizeAttr, 2);
    this.upload(this.metaAttr, 4);
  }

  teleported(): void {
    this.alive = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.hasPrev = false;
    this.spawnDebt = 0;
    this.airElapsed = 0;
  }

  expire(): void {
    this.teleported();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }

  private trackVelocity(pose: CabPoseFx, dt: number): void {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    if (!this.hasPrev) {
      this.prevX = pose.x;
      this.prevY = pose.y;
      this.prevZ = pose.z;
      this.hasPrev = true;
      this.velSmooth.set(cos * FALLBACK_SPEED, 0, -sin * FALLBACK_SPEED);
      return;
    }

    const dx = pose.x - this.prevX;
    const dy = pose.y - this.prevY;
    const dz = pose.z - this.prevZ;
    this.prevX = pose.x;
    this.prevY = pose.y;
    this.prevZ = pose.z;

    if (Math.hypot(dx, dy, dz) > TELEPORT_METRES) {
      this.velSmooth.set(cos * FALLBACK_SPEED, 0, -sin * FALLBACK_SPEED);
      return;
    }

    if (dt > 0) {
      const blend = 1 - Math.exp(-VELOCITY_SMOOTHING * dt);
      this.velSmooth.x += (dx / dt - this.velSmooth.x) * blend;
      this.velSmooth.y += (dz / dt - this.velSmooth.y) * blend;
      this.velSmooth.z += (-dy / dt - this.velSmooth.z) * blend;
    }
  }

  private emit(pose: CabPoseFx, state: AirEmitState, boosted: boolean): void {
    const slot = this.alive < this.capacity ? this.alive++ : this.shortestLived();
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);

    // Scene basis: forward = (cos, 0, -sin), right = (sin, 0, cos)
    if (this.velSmooth.lengthSq() >= MIN_FLOW_SPEED * MIN_FLOW_SPEED) {
      this.flowDir.copy(this.velSmooth).negate().normalize();
    } else {
      this.flowDir.set(-cos, 0, sin);
    }

    const halfLen = HALF_LENGTH * state.reachAlong;
    const halfWid = HALF_WIDTH * state.reachAcross;
    const cabH = CAB_HEIGHT * state.bodyScale * (state.doubleDecker ? DOUBLE_DECKER_HEIGHT : 1);
    const clearance = Math.max(0, pose.z - state.groundHeight);
    const floor = state.groundHeight + GROUND_MARGIN;

    const below = this.random() >= AROUND_SHARE;
    let sideOff: number;
    let upOff: number;
    let alongOff: number;
    let kind: number;
    let fromFront = false;

    if (!below) {
      fromFront = this.random() < 0.55;
      if (fromFront) {
        alongOff = (1.05 + this.random() * 1.15) * halfLen;
        sideOff = (this.random() * 2 - 1) * halfWid * 1.35;
        upOff =
          Math.abs(sideOff) < halfWid * 1.05 && alongOff < 1.35 * halfLen
            ? cabH * (0.95 + this.random() * 0.45)
            : 0.25 + this.random() * cabH * 1.05;
      } else {
        const angle = (-0.1 + this.random() * 1.2) * Math.PI;
        sideOff = Math.cos(angle) * halfWid * (1.12 + this.random() * 0.65);
        upOff = 0.3 + Math.sin(angle) * cabH * (0.65 + this.random() * 0.45);
        alongOff = (0.35 + this.random() * 1.15) * halfLen;
      }
      const roll = this.random();
      kind = roll < 0.76 ? KIND_STRIPE : roll < 0.9 ? KIND_PUFF : KIND_STAR;
    } else {
      sideOff = (this.random() * 2 - 1) * halfWid * 1.15;
      const dropBand = Math.min(
        MAX_DROP_BAND,
        Math.max(MIN_DROP_BAND, clearance * DROP_CLEARANCE_SHARE),
      );
      upOff = -(0.06 + this.random() * dropBand);
      alongOff = (0.55 + this.random() * 1.35) * halfLen;
      const roll = this.random();
      kind = roll < 0.72 ? KIND_STRIPE : roll < 0.92 ? KIND_PUFF : KIND_STAR;
    }

    const worldX = pose.x + cos * alongOff + sin * sideOff;
    const worldY = Math.max(floor, pose.z + upOff);
    const worldZ = -pose.y - sin * alongOff + cos * sideOff;

    const flowScale = this.reducedMotion ? CALM_FLOW : 1;
    const extraRush =
      (kind === KIND_STRIPE ? 5 + this.random() * 5 : 2 + this.random() * 2.5) * flowScale;
    const baseVx =
      this.velSmooth.lengthSq() >= MIN_FLOW_SPEED * MIN_FLOW_SPEED
        ? this.velSmooth.x
        : cos * FALLBACK_SPEED;
    const baseVy =
      this.velSmooth.lengthSq() >= MIN_FLOW_SPEED * MIN_FLOW_SPEED ? this.velSmooth.y : 0;
    const baseVz =
      this.velSmooth.lengthSq() >= MIN_FLOW_SPEED * MIN_FLOW_SPEED
        ? this.velSmooth.z
        : -sin * FALLBACK_SPEED;

    let pvX = 0.55 * baseVx + this.flowDir.x * extraRush;
    let pvY = 0.55 * baseVy + this.flowDir.y * extraRush;
    let pvZ = 0.55 * baseVz + this.flowDir.z * extraRush;

    if (fromFront && Math.abs(sideOff) < halfWid * 1.1) {
      const outSign = sideOff === 0 ? (this.random() < 0.5 ? -1 : 1) : Math.sign(sideOff);
      const partOut = (0.8 + this.random() * 1.2) * flowScale;
      pvX += sin * outSign * partOut;
      pvZ += cos * outSign * partOut;
    }

    if (below) {
      const outSign = sideOff === 0 ? (this.random() < 0.5 ? -1 : 1) : Math.sign(sideOff);
      const washOut = (1.2 + this.random() * 2.2) * flowScale;
      const washDown = (1.0 + this.random() * 1.4) * flowScale;
      pvX += sin * outSign * washOut;
      pvY -= washDown;
      pvZ += cos * outSign * washOut;
    }

    this.px[slot] = worldX;
    this.py[slot] = worldY;
    this.pz[slot] = worldZ;
    this.vx[slot] = pvX;
    this.vy[slot] = pvY;
    this.vz[slot] = pvZ;
    this.floor[slot] = floor;
    this.kinds[slot] = kind;
    this.seeds[slot] = this.random();

    const life =
      kind === KIND_STRIPE
        ? 0.18 + this.random() * 0.1
        : kind === KIND_PUFF
          ? 0.22 + this.random() * 0.1
          : 0.18 + this.random() * 0.12;
    this.life[slot] = life;
    this.maxLife[slot] = life;

    let sizeX: number;
    let sizeY: number;
    if (kind === KIND_STRIPE) {
      sizeX = (below ? 1.9 : 1.8) + this.random() * 2.0 + (boosted ? 0.6 : 0);
      sizeY = (below ? 0.08 : 0.06) + this.random() * (below ? 0.09 : 0.08);
      const axIdx = slot * 3;
      this.axisArray[axIdx] = this.flowDir.x;
      this.axisArray[axIdx + 1] = this.flowDir.y;
      this.axisArray[axIdx + 2] = this.flowDir.z;
    } else {
      const dim =
        kind === KIND_PUFF
          ? (below ? 0.48 : 0.42) + this.random() * (below ? 0.37 : 0.33)
          : 0.32 + this.random() * 0.26;
      sizeX = dim;
      sizeY = dim;
      this.angles[slot] = this.random() * Math.PI * 2;
      this.spins[slot] = (this.random() - 0.5) * 2 * BILLBOARD_SPIN;
      this.flips[slot] = this.random() < 0.5 ? -1 : 1;
    }

    const szIdx = slot * 2;
    this.sizeArray[szIdx] = sizeX;
    this.sizeArray[szIdx + 1] = sizeY;
  }

  private writeSlot(slot: number, eye?: Eye): void {
    const x = this.px[slot]!;
    const y = this.py[slot]!;
    const z = this.pz[slot]!;
    const e = this.matrix.elements;
    e[0] = 1;
    e[1] = 0;
    e[2] = 0;
    e[3] = 0;
    e[4] = 0;
    e[5] = 1;
    e[6] = 0;
    e[7] = 0;
    e[8] = 0;
    e[9] = 0;
    e[10] = 1;
    e[11] = 0;
    e[12] = x;
    e[13] = y;
    e[14] = z;
    e[15] = 1;
    this.mesh.setMatrixAt(slot, this.matrix);

    const kind = this.kinds[slot]!;
    if (kind !== KIND_STRIPE) {
      const axIdx = slot * 3;
      const angle = this.angles[slot]!;
      this.axisArray[axIdx] = Math.cos(angle);
      this.axisArray[axIdx + 1] = Math.sin(angle);
      this.axisArray[axIdx + 2] = this.flips[slot]!;
    }

    const age = Math.min(1, Math.max(0, 1 - this.life[slot]! / this.maxLife[slot]!));
    const fade = nearFade(eye, x, y, z);
    const mIdx = slot * 4;
    this.metaArray[mIdx] = age;
    this.metaArray[mIdx + 1] = kind;
    this.metaArray[mIdx + 2] = this.seeds[slot]!;
    this.metaArray[mIdx + 3] = fade;
  }

  private shortestLived(): number {
    let shortest = 0;
    for (let i = 1; i < this.alive; i++) {
      if (this.life[i]! < this.life[shortest]!) shortest = i;
    }
    return shortest;
  }

  private remove(index: number): void {
    const last = --this.alive;
    if (index === last) return;
    this.px[index] = this.px[last]!;
    this.py[index] = this.py[last]!;
    this.pz[index] = this.pz[last]!;
    this.vx[index] = this.vx[last]!;
    this.vy[index] = this.vy[last]!;
    this.vz[index] = this.vz[last]!;
    this.floor[index] = this.floor[last]!;
    this.life[index] = this.life[last]!;
    this.maxLife[index] = this.maxLife[last]!;
    this.kinds[index] = this.kinds[last]!;
    this.seeds[index] = this.seeds[last]!;
    this.angles[index] = this.angles[last]!;
    this.spins[index] = this.spins[last]!;
    this.flips[index] = this.flips[last]!;
    this.axisArray.copyWithin(index * 3, last * 3, last * 3 + 3);
    this.sizeArray.copyWithin(index * 2, last * 2, last * 2 + 2);
    this.metaArray.copyWithin(index * 4, last * 4, last * 4 + 4);
  }

  private upload(attr: InstancedBufferAttribute, itemSize: number): void {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, this.alive * itemSize);
    attr.needsUpdate = true;
  }
}
