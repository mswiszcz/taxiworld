import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from "three";
import { GROUND_LAYERS } from "../groundOcclusion.ts";

export const RING_SECONDS = 0.3;
const CAPACITY = 4;
const SEGMENTS = 20;
const INNER = 0.84;
const LIFT = 0.06;
const START_SHARE = 0.3;
const VANISH_FROM = 0.75;
const CALM_SHARE = 0.85;
const UP = new Vector3(0, 1, 0);
const MAX_GRADE = 0.3;

export function ringRadius(age: number, radius: number, calm: boolean): number {
  if (age >= 1) return 0;
  if (calm) return radius * CALM_SHARE;
  const grown = START_SHARE + (1 - START_SHARE) * (1 - (1 - Math.min(1, age / VANISH_FROM)) ** 2);
  const vanishing = age < VANISH_FROM ? 1 : 1 - (age - VANISH_FROM) / (1 - VANISH_FROM);
  return radius * grown * vanishing;
}

export class ShockRings {
  readonly mesh: InstancedMesh<RingGeometry, MeshBasicMaterial>;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly z: Float32Array;
  private readonly gradientX: Float32Array;
  private readonly gradientY: Float32Array;
  private readonly radius: Float32Array;
  private readonly age: Float32Array;
  private readonly colors: Color[] = [];
  private alive = 0;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly normal = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly size = new Vector3();

  constructor(
    private readonly calm: boolean,
    private readonly capacity = CAPACITY,
  ) {
    const geometry = new RingGeometry(INNER, 1, SEGMENTS, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new MeshBasicMaterial({
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = GROUND_LAYERS.route + 1;
    this.mesh.visible = false;
    this.mesh.count = 0;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.gradientX = new Float32Array(capacity);
    this.gradientY = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) this.colors.push(new Color());
    this.mesh.setColorAt(0, this.colors[0]!);
  }

  get count(): number {
    return this.alive;
  }

  emit(
    x: number,
    y: number,
    z: number,
    radius: number,
    color: string,
    gradientX = 0,
    gradientY = 0,
  ): void {
    const slot = this.alive < this.capacity ? this.alive++ : this.oldest();
    this.x[slot] = x;
    this.y[slot] = y;
    this.z[slot] = z;
    this.radius[slot] = radius;
    const grade = Math.hypot(gradientX, gradientY);
    const limit = grade > MAX_GRADE ? MAX_GRADE / grade : 1;
    this.gradientX[slot] = gradientX * limit;
    this.gradientY[slot] = gradientY * limit;
    this.age[slot] = 0;
    this.colors[slot]!.set(color);
    this.draw(slot);
    this.mesh.count = this.alive;
    this.mesh.visible = true;
    this.upload();
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    let i = 0;
    while (i < this.alive) {
      this.age[i]! += dt / RING_SECONDS;
      if (this.age[i]! >= 1) {
        this.kill(i);
        continue;
      }
      this.draw(i);
      i++;
    }
    this.mesh.count = this.alive;
    this.mesh.visible = this.alive > 0;
    this.upload();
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

  private draw(slot: number): void {
    const radius = ringRadius(this.age[slot]!, this.radius[slot]!, this.calm);
    this.normal.set(-this.gradientX[slot]!, 1, this.gradientY[slot]!).normalize();
    this.rotation.setFromUnitVectors(UP, this.normal);
    this.position
      .set(this.x[slot]!, this.z[slot]!, -this.y[slot]!)
      .addScaledVector(this.normal, LIFT);
    this.size.set(radius, 1, radius);
    this.mesh.setMatrixAt(slot, this.matrix.compose(this.position, this.rotation, this.size));
    this.mesh.setColorAt(slot, this.colors[slot]!);
  }

  private oldest(): number {
    let oldest = 0;
    for (let i = 1; i < this.alive; i++) if (this.age[i]! > this.age[oldest]!) oldest = i;
    return oldest;
  }

  private kill(slot: number): void {
    const last = --this.alive;
    if (slot === last) return;
    this.x[slot] = this.x[last]!;
    this.y[slot] = this.y[last]!;
    this.z[slot] = this.z[last]!;
    this.radius[slot] = this.radius[last]!;
    this.gradientX[slot] = this.gradientX[last]!;
    this.gradientY[slot] = this.gradientY[last]!;
    this.age[slot] = this.age[last]!;
    this.colors[slot]!.copy(this.colors[last]!);
  }

  private upload(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
