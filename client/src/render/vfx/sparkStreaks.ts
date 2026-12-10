import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from "three";

const GRAVITY = 16;
const DRAG = 1.5;
const STREAK_SECONDS = 0.04;
const MAX_LENGTH = 0.5;
const MIN_LENGTH = 0.08;
const THICKNESS = 0.026;
const SHRINK_SECONDS = 0.12;
const HOT = new Color(3.2, 2.7, 1.8);
const COOL_AT = 0.4;
const WARM = new Color("#ff7a10");
const PALETTES: readonly [Color, Color][] = [
  [HOT, WARM],
  [new Color(1.6, 2.8, 3.2), new Color("#00d8ff")],
  [new Color(3.4, 2.7, 0.8), new Color("#ff6a00")],
];

function sparkWedgeGeometry(): BoxGeometry {
  const geometry = new BoxGeometry(1, 1, 1);
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const taper = z > 0 ? 0.06 : 0.28;
    pos.setXY(i, pos.getX(i) * taper, pos.getY(i) * taper);
  }
  geometry.rotateZ(Math.PI / 4);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
export type SparkTone = 0 | 1 | 2;
const MIN_SPEED = 1e-4;
const FORWARD = new Vector3(0, 0, 1);
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

export function streakLength(speed: number): number {
  return Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, speed * STREAK_SECONDS));
}

export class SparkStreaks {
  readonly mesh: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly floors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly stretches: Float32Array;
  private readonly tones: Uint8Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly matrix = new Matrix4();
  private readonly orientation = new Quaternion();
  private readonly direction = new Vector3();
  private readonly size = new Vector3();
  private readonly position = new Vector3();
  private readonly color = new Color();
  private alive = 0;

  constructor(private readonly capacity: number) {
    this.positions = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.floors = new Float32Array(capacity);
    this.sizes = new Float32Array(capacity).fill(1);
    this.stretches = new Float32Array(capacity).fill(1);
    this.tones = new Uint8Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity).fill(1);
    this.mesh = new InstancedMesh(
      sparkWedgeGeometry(),
      new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false }),
      capacity,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
    this.color.copy(HOT);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, HIDDEN);
      this.mesh.setColorAt(i, this.color);
    }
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
    life: number,
    floor: number,
    size = 1,
    stretch = 1,
    tone: SparkTone = 0,
  ): void {
    const i = this.alive < this.capacity ? this.alive++ : this.shortestLived();
    const k = i * 3;
    this.positions[k] = x;
    this.positions[k + 1] = y;
    this.positions[k + 2] = z;
    this.velocities[k] = vx;
    this.velocities[k + 1] = vy;
    this.velocities[k + 2] = vz;
    this.sizes[i] = size;
    this.stretches[i] = stretch;
    this.tones[i] = tone;
    this.floors[i] = floor;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.mesh.visible = true;
  }

  update(dt: number): void {
    const slow = Math.exp(-DRAG * dt);
    let i = 0;
    while (i < this.alive) {
      const k = i * 3;
      const remaining = this.life[i]! - dt;
      this.velocities[k]! *= slow;
      this.velocities[k + 1]! *= slow;
      this.velocities[k + 2]! *= slow;
      this.velocities[k + 1]! -= GRAVITY * dt;
      this.positions[k]! += this.velocities[k]! * dt;
      this.positions[k + 1]! += this.velocities[k + 1]! * dt;
      this.positions[k + 2]! += this.velocities[k + 2]! * dt;
      if (remaining <= 0 || this.positions[k + 1]! < this.floors[i]!) {
        this.remove(i);
        continue;
      }
      this.life[i] = remaining;
      this.draw(i, remaining);
      i++;
    }
    this.mesh.count = this.alive;
    this.mesh.visible = this.alive > 0;
    if (this.alive === 0) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  expire(): void {
    this.alive = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }

  private shortestLived(): number {
    let shortest = 0;
    for (let i = 1; i < this.alive; i++) if (this.life[i]! < this.life[shortest]!) shortest = i;
    return shortest;
  }

  private remove(index: number): void {
    const last = --this.alive;
    if (index === last) return;
    this.positions.copyWithin(index * 3, last * 3, last * 3 + 3);
    this.velocities.copyWithin(index * 3, last * 3, last * 3 + 3);
    this.floors[index] = this.floors[last]!;
    this.sizes[index] = this.sizes[last]!;
    this.stretches[index] = this.stretches[last]!;
    this.tones[index] = this.tones[last]!;
    this.life[index] = this.life[last]!;
    this.maxLife[index] = this.maxLife[last]!;
  }

  private draw(i: number, remaining: number): void {
    const k = i * 3;
    const vx = this.velocities[k]!;
    const vy = this.velocities[k + 1]!;
    const vz = this.velocities[k + 2]!;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (speed > MIN_SPEED) {
      this.direction.set(vx / speed, vy / speed, vz / speed);
      this.orientation.setFromUnitVectors(FORWARD, this.direction);
    } else {
      this.orientation.identity();
    }
    const shrink = Math.min(1, remaining / SHRINK_SECONDS);
    const width = THICKNESS * this.sizes[i]! * shrink;
    this.size.set(width, width, streakLength(speed) * this.stretches[i]! * shrink);
    this.position.set(this.positions[k]!, this.positions[k + 1]!, this.positions[k + 2]!);
    this.matrix.compose(this.position, this.orientation, this.size);
    this.mesh.setMatrixAt(i, this.matrix);
    const [hot, warm] = PALETTES[this.tones[i]!]!;
    this.mesh.setColorAt(
      i,
      this.color.copy(warm).lerp(hot, Math.min(1, remaining / this.maxLife[i]! / COOL_AT)),
    );
  }
}
