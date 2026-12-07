import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  DodecahedronGeometry,
  type InstancedBufferAttribute,
  DynamicDrawUsage,
  Euler,
  IcosahedronGeometry,
  OctahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import type { Chunk } from "./shatter.ts";
import { coverageScale, projectedShare } from "./vfx/fxBudget.ts";

const GRAVITY = 20;
const BOUNCE = 0.35;
const FRICTION = 0.7;
const SHRINK_SECONDS = 0.4;
const SPIN = 12;
const BASE_CAPACITY = 480;
const X = 0;
const Y = 1;
const Z = 2;
const VX = 3;
const VY = 4;
const VZ = 5;
const RX = 6;
const RY = 7;
const SX = 8;
const SY = 9;
const LIFE = 10;
const SIZE = 11;
const FLOOR = 12;
const DX = 13;
const DY = 14;
const DZ = 15;
const TOTAL = 16;
const STRIDE = 17;

const PUFF_BUOYANCY = 2.2;
const PUFF_DRAG = 1.8;
const PUFF_SPIN = 1;
const PUFF_JITTER = 0.07;
const PUFF_SIZE_SPREAD = [0.6, 1.4] as const;
const PUFF_SQUASH = {
  x: [0.9, 1.2],
  y: [0.7, 1],
  z: [0.9, 1.2],
} as const;
const PUFF_BASE_SCALE = 0.45;
const PUFF_PEAK_SCALE = 1.15;
const PUFF_PEAK = 0.3;
const CALM_BASE_SCALE = 0.8;
const CALM_PEAK_SCALE = 0.95;
const CAMERA_HIDES = 2.5;
const CAMERA_SHOWS = 6;
const COVERAGE_CAP = 0.6;
const PUFF_RADIUS = 0.5;
const COVERAGE_RANGE = 25;
const SELF_LIT = 0.8;
const SELF_TONE = "vec3(0.88, 0.87, 0.97)";

export type ChunkShape = "rock" | "slab" | "puff";

export interface EyeView {
  tanHalfFov: number;
  aspect: number;
}

export function puffScale(age: number, calm = false): number {
  if (age >= 1) return 0;
  const base = calm ? CALM_BASE_SCALE : PUFF_BASE_SCALE;
  const peak = calm ? CALM_PEAK_SCALE : PUFF_PEAK_SCALE;
  if (age < PUFF_PEAK) return base + (peak - base) * (age / PUFF_PEAK);
  return peak * (1 - (age - PUFF_PEAK) / (1 - PUFF_PEAK));
}

export function cameraFade(distance: number): number {
  return Math.min(1, Math.max(0, (distance - CAMERA_HIDES) / (CAMERA_SHOWS - CAMERA_HIDES)));
}

function roundedPuff(random: () => number, lean: boolean): BufferGeometry {
  const geometry = lean ? new OctahedronGeometry(0.5, 1) : new IcosahedronGeometry(0.5, 1);
  const position = geometry.getAttribute("position");
  const moved = new Map<string, Vector3>();
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
    let offset = moved.get(key);
    if (!offset) {
      offset = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(
        PUFF_JITTER,
      );
      moved.set(key, offset);
    }
    position.setXYZ(
      i,
      position.getX(i) + offset.x,
      position.getY(i) + offset.y,
      position.getZ(i) + offset.z,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

const OPAQUE_FRAGMENT = "#include <opaque_fragment>";

export function selfLitFragment(source: string): string {
  if (!source.includes(OPAQUE_FRAGMENT)) {
    throw new Error("MeshLambertMaterial no longer matches the anchor the self-lit puff patches");
  }
  return source.replace(
    OPAQUE_FRAGMENT,
    `outgoingLight = mix(outgoingLight, diffuseColor.rgb * ${SELF_TONE}, ${SELF_LIT.toFixed(2)});\n${OPAQUE_FRAGMENT}`,
  );
}

function selfLit(material: MeshLambertMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = selfLitFragment(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => "self-lit-puff";
}

const between = (range: readonly [number, number], t: number): number =>
  range[0] + (range[1] - range[0]) * t;

export class ChunkPool {
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  readonly triangles: number;
  private readonly state: Float32Array;
  private readonly colors: Color[] = [];
  private alive = 0;
  private cursor = 0;
  private readonly geometry: BufferGeometry;
  private readonly material: MeshStandardMaterial | MeshLambertMaterial;
  private readonly puff: boolean;
  private readonly eye = new Vector3();
  private eyeKnown = false;
  private view: EyeView | undefined;
  private covered = 0;
  private crowd = 1;
  private limit: number;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly scale = new Vector3();
  private readonly uploads: InstancedBufferAttribute[];

  constructor(
    vfx: number,
    private readonly random: () => number,
    shape: ChunkShape = "rock",
    capacity = BASE_CAPACITY,
    private readonly calm = false,
    leanPuff = false,
  ) {
    this.puff = shape === "puff";
    this.material = this.puff
      ? new MeshLambertMaterial({ flatShading: true })
      : new MeshStandardMaterial({ roughness: 0.75, flatShading: true });
    if (this.material instanceof MeshLambertMaterial) selfLit(this.material);
    this.geometry = {
      rock: () => new DodecahedronGeometry(0.5, 0),
      slab: () => new BoxGeometry(1, 1, 1),
      puff: () => roundedPuff(random, leanPuff),
    }[shape]();
    this.capacity = Math.ceil(capacity * vfx);
    this.triangles = (this.geometry.index ?? this.geometry.getAttribute("position")).count / 3;
    this.limit = this.capacity;
    this.state = new Float32Array(this.capacity * STRIDE);
    this.mesh = new InstancedMesh(this.geometry, this.material, this.capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.setMatrixAt(0, this.matrix.makeScale(0, 0, 0));
    this.mesh.count = 1;
    for (let i = 0; i < this.capacity; i++) this.colors.push(new Color());
    this.mesh.setColorAt(0, this.colors[0]!);
    this.uploads = [this.mesh.instanceMatrix, this.mesh.instanceColor!.setUsage(DynamicDrawUsage)];
  }

  get count(): number {
    return this.alive;
  }

  setLimit(limit: number): void {
    this.limit = Math.min(this.capacity, Math.max(0, limit));
  }

  allow(extra: number): void {
    if (this.limit === 0) return;
    this.limit = Math.min(this.capacity, Math.max(this.limit, this.alive + extra));
  }

  emit(chunks: readonly Chunk[], floor: number): void {
    if (this.limit === 0) return;
    this.mesh.visible = true;
    for (const chunk of chunks) {
      if (this.alive > this.limit || (this.alive === this.limit && this.limit < this.capacity))
        break;
      const slot = this.alive < this.limit ? this.alive++ : this.recycle();
      const s = this.state;
      const k = slot * STRIDE;
      s[k + X] = chunk.x;
      s[k + Y] = chunk.y;
      s[k + Z] = chunk.z;
      s[k + VX] = chunk.vx;
      s[k + VY] = chunk.vy;
      s[k + VZ] = chunk.vz;
      s[k + RX] = this.random() * Math.PI;
      s[k + RY] = this.random() * Math.PI;
      s[k + SX] = (this.random() - 0.5) * (this.puff ? PUFF_SPIN : SPIN);
      s[k + SY] = (this.random() - 0.5) * (this.puff ? PUFF_SPIN : SPIN);
      s[k + LIFE] = chunk.life;
      s[k + TOTAL] = chunk.life;
      s[k + SIZE] = this.puff ? chunk.size * between(PUFF_SIZE_SPREAD, this.random()) : chunk.size;
      s[k + FLOOR] = floor;
      s[k + DX] = chunk.dims?.[0] ?? (this.puff ? between(PUFF_SQUASH.x, this.random()) : 1);
      s[k + DY] = chunk.dims?.[1] ?? (this.puff ? between(PUFF_SQUASH.y, this.random()) : 1);
      s[k + DZ] = chunk.dims?.[2] ?? (this.puff ? between(PUFF_SQUASH.z, this.random()) : 1);
      this.colors[slot]!.set(chunk.color);
    }
  }

  fadeNearEye(position: Vector3, view?: EyeView): void {
    this.eye.copy(position);
    this.eyeKnown = true;
    this.view = view;
  }

  update(dt: number): void {
    if (this.alive === 0 && this.mesh.count === 0) return;
    const s = this.state;
    this.crowd = coverageScale(this.covered, COVERAGE_CAP);
    this.covered = 0;
    let i = 0;
    while (i < this.alive) {
      const k = i * STRIDE;
      s[k + LIFE]! -= dt;
      if (s[k + LIFE]! <= 0) {
        this.kill(i);
        continue;
      }
      if (this.puff) {
        this.driftPuff(k, dt);
        const distance = this.eyeKnown ? this.distanceToEye(k) : Infinity;
        const wanted =
          puffScale(1 - s[k + LIFE]! / s[k + TOTAL]!, this.calm) *
          (this.eyeKnown ? cameraFade(distance) : 1);
        const near = distance <= COVERAGE_RANGE;
        this.place(i, k, near ? wanted * this.crowd : wanted);
        if (near) this.cover(k, wanted, distance);
        i++;
        continue;
      }
      s[k + VZ]! -= GRAVITY * dt;
      s[k + X]! += s[k + VX]! * dt;
      s[k + Y]! += s[k + VY]! * dt;
      s[k + Z]! += s[k + VZ]! * dt;
      const thinnest = Math.min(s[k + DX]!, s[k + DY]!, s[k + DZ]!);
      const rest = s[k + FLOOR]! + s[k + SIZE]! * 0.4 * thinnest;
      if (s[k + Z]! < rest) {
        s[k + Z] = rest;
        s[k + VZ] = Math.abs(s[k + VZ]!) * BOUNCE;
        s[k + VX]! *= FRICTION;
        s[k + VY]! *= FRICTION;
        s[k + SX]! *= FRICTION;
        s[k + SY]! *= FRICTION;
      }
      s[k + RX]! += s[k + SX]! * dt;
      s[k + RY]! += s[k + SY]! * dt;
      this.place(i, k, Math.min(1, s[k + LIFE]! / SHRINK_SECONDS));
      i++;
    }
    this.mesh.count = this.alive;
    if (this.alive === 0) return;
    for (const attribute of this.uploads) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.alive * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }

  expire(): void {
    for (let i = 0; i < this.alive; i++) this.state[i * STRIDE + LIFE] = 0;
  }

  private driftPuff(k: number, dt: number): void {
    const s = this.state;
    const slow = Math.exp(-PUFF_DRAG * dt);
    s[k + VX]! *= slow;
    s[k + VY]! *= slow;
    s[k + VZ] = s[k + VZ]! * slow + PUFF_BUOYANCY * dt;
    s[k + X]! += s[k + VX]! * dt;
    s[k + Y]! += s[k + VY]! * dt;
    s[k + Z]! += s[k + VZ]! * dt;
    s[k + RX]! += s[k + SX]! * dt;
    s[k + RY]! += s[k + SY]! * dt;
  }

  private distanceToEye(k: number): number {
    const s = this.state;
    const { x, y, z } = this.eye;
    return Math.hypot(s[k + X]! - x, s[k + Z]! - y, -s[k + Y]! - z);
  }

  private cover(k: number, shrink: number, distance: number): void {
    if (!this.view) return;
    const s = this.state;
    const radius =
      PUFF_RADIUS * s[k + SIZE]! * shrink * Math.max(s[k + DX]!, s[k + DY]!, s[k + DZ]!);
    this.covered += projectedShare(radius, distance, this.view.tanHalfFov, this.view.aspect);
  }

  private place(slot: number, k: number, shrink: number): void {
    const s = this.state;
    this.position.set(s[k + X]!, s[k + Z]!, -s[k + Y]!);
    this.rotation.setFromEuler(this.euler.set(s[k + RX]!, s[k + RY]!, 0));
    const scale = s[k + SIZE]! * shrink;
    this.scale.set(scale * s[k + DX]!, scale * s[k + DY]!, scale * s[k + DZ]!);
    this.mesh.setMatrixAt(slot, this.matrix.compose(this.position, this.rotation, this.scale));
    this.mesh.setColorAt(slot, this.colors[slot]!);
  }

  private recycle(): number {
    if (this.puff) return this.shortestLived();
    this.cursor = (this.cursor + 1) % this.capacity;
    return this.cursor;
  }

  private shortestLived(): number {
    let shortest = 0;
    for (let i = 1; i < this.alive; i++) {
      if (this.state[i * STRIDE + LIFE]! < this.state[shortest * STRIDE + LIFE]!) shortest = i;
    }
    return shortest;
  }

  private kill(index: number): void {
    const last = --this.alive;
    if (index === last) return;
    this.state.copyWithin(index * STRIDE, last * STRIDE, (last + 1) * STRIDE);
    this.colors[index]!.copy(this.colors[last]!);
  }
}
