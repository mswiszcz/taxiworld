import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  DodecahedronGeometry,
  type InstancedBufferAttribute,
  DynamicDrawUsage,
  Euler,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import type { Chunk } from "./shatter.ts";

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

const PUFF_BUOYANCY = 0.6;
const PUFF_DRAG = 1.8;
const PUFF_SPIN = 1.5;
const PUFF_JITTER = 0.12;
const PUFF_BASE_SCALE = 0.3;
const PUFF_PEAK = 0.3;
const CAMERA_HIDES = 1.5;
const CAMERA_SHOWS = 4;

export type ChunkShape = "rock" | "slab" | "puff";

export function puffScale(age: number): number {
  if (age >= 1) return 0;
  if (age < PUFF_PEAK) return PUFF_BASE_SCALE + (1 - PUFF_BASE_SCALE) * (age / PUFF_PEAK);
  return 1 - (age - PUFF_PEAK) / (1 - PUFF_PEAK);
}

export function cameraFade(distance: number): number {
  return Math.min(1, Math.max(0, (distance - CAMERA_HIDES) / (CAMERA_SHOWS - CAMERA_HIDES)));
}

function jitteredIcosahedron(random: () => number): BufferGeometry {
  const geometry = new IcosahedronGeometry(0.5, 0);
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

export class ChunkPool {
  readonly mesh: InstancedMesh;
  private readonly capacity: number;
  private readonly state: Float32Array;
  private readonly colors: Color[] = [];
  private alive = 0;
  private cursor = 0;
  private readonly geometry: BufferGeometry;
  private readonly material: MeshStandardMaterial | MeshLambertMaterial;
  private readonly puff: boolean;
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
  ) {
    this.puff = shape === "puff";
    this.material = this.puff
      ? new MeshLambertMaterial({ flatShading: true })
      : new MeshStandardMaterial({ roughness: 0.75, flatShading: true });
    this.geometry = {
      rock: () => new DodecahedronGeometry(0.5, 0),
      slab: () => new BoxGeometry(1, 1, 1),
      puff: () => jitteredIcosahedron(random),
    }[shape]();
    this.capacity = Math.ceil(capacity * vfx);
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

  emit(chunks: readonly Chunk[], floor: number): void {
    for (const chunk of chunks) {
      const slot = this.alive < this.capacity ? this.alive++ : this.recycle();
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
      s[k + SIZE] = chunk.size;
      s[k + FLOOR] = floor;
      s[k + DX] = chunk.dims?.[0] ?? (this.puff ? 0.85 + this.random() * 0.3 : 1);
      s[k + DY] = chunk.dims?.[1] ?? (this.puff ? 0.7 + this.random() * 0.3 : 1);
      s[k + DZ] = chunk.dims?.[2] ?? (this.puff ? 0.85 + this.random() * 0.3 : 1);
      this.colors[slot]!.set(chunk.color);
    }
  }

  update(dt: number, eye?: Vector3): void {
    if (this.alive === 0 && this.mesh.count === 0) return;
    const s = this.state;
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
        this.place(i, k, puffScale(1 - s[k + LIFE]! / s[k + TOTAL]!) * this.nearEye(k, eye));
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

  private nearEye(k: number, eye: Vector3 | undefined): number {
    if (!eye) return 1;
    const s = this.state;
    return cameraFade(Math.hypot(s[k + X]! - eye.x, s[k + Z]! - eye.y, -s[k + Y]! - eye.z));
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
    this.cursor = (this.cursor + 1) % this.capacity;
    return this.cursor;
  }

  private kill(index: number): void {
    const last = --this.alive;
    if (index === last) return;
    this.state.copyWithin(index * STRIDE, last * STRIDE, (last + 1) * STRIDE);
    this.colors[index]!.copy(this.colors[last]!);
  }
}
