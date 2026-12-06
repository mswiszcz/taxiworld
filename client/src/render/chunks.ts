import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  DodecahedronGeometry,
  type InstancedBufferAttribute,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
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
const STRIDE = 16;

export type ChunkShape = "rock" | "slab";

export class ChunkPool {
  readonly mesh: InstancedMesh;
  private readonly capacity: number;
  private readonly state: Float32Array;
  private readonly colors: Color[] = [];
  private alive = 0;
  private cursor = 0;
  private readonly geometry: BufferGeometry;
  private readonly material = new MeshStandardMaterial({ roughness: 0.75, flatShading: true });
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly scale = new Vector3();
  private readonly uploads: InstancedBufferAttribute[];

  constructor(vfx: number, shadows: boolean, shape: ChunkShape = "rock", capacity = BASE_CAPACITY) {
    this.geometry = shape === "rock" ? new DodecahedronGeometry(0.5, 0) : new BoxGeometry(1, 1, 1);
    this.capacity = Math.ceil(capacity * vfx);
    this.state = new Float32Array(this.capacity * STRIDE);
    this.mesh = new InstancedMesh(this.geometry, this.material, this.capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = shadows;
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
      s[k + RX] = Math.random() * Math.PI;
      s[k + RY] = Math.random() * Math.PI;
      s[k + SX] = (Math.random() - 0.5) * SPIN;
      s[k + SY] = (Math.random() - 0.5) * SPIN;
      s[k + LIFE] = chunk.life;
      s[k + SIZE] = chunk.size;
      s[k + FLOOR] = floor;
      s[k + DX] = chunk.dims?.[0] ?? 1;
      s[k + DY] = chunk.dims?.[1] ?? 1;
      s[k + DZ] = chunk.dims?.[2] ?? 1;
      this.colors[slot]!.set(chunk.color);
    }
  }

  update(dt: number): void {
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
      const shrink = Math.min(1, s[k + LIFE]! / SHRINK_SECONDS);
      this.position.set(s[k + X]!, s[k + Z]!, -s[k + Y]!);
      this.rotation.setFromEuler(this.euler.set(s[k + RX]!, s[k + RY]!, 0));
      const scale = s[k + SIZE]! * shrink;
      this.scale.set(scale * s[k + DX]!, scale * s[k + DY]!, scale * s[k + DZ]!);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.rotation, this.scale));
      this.mesh.setColorAt(i, this.colors[i]!);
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
