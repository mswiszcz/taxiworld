import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type ColorRepresentation,
  type Material,
  type Object3D,
} from "three";

const UP = new Vector3(0, 1, 0);

export interface LayerOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  colored?: boolean;
  braking?: boolean;
  initialCapacity?: number;
  renderOrder?: number;
}

export class InstanceLayer {
  private mesh: InstancedMesh;
  private brake: InstancedBufferAttribute | undefined;
  private capacity = 0;
  private count = 0;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly color = new Color();

  constructor(
    private readonly parent: Object3D,
    private readonly geometry: BufferGeometry,
    private readonly material: Material | Material[],
    private readonly options: LayerOptions = {},
  ) {
    this.mesh = this.create(options.initialCapacity ?? 16);
  }

  get drawn(): number {
    return this.count;
  }

  begin(): void {
    this.count = 0;
  }

  push(
    x: number,
    y: number,
    z: number,
    yaw = 0,
    scale: number | [number, number, number] = 1,
    color?: ColorRepresentation,
  ): void {
    if (this.count >= this.capacity) this.grow();
    this.position.set(x, y, z);
    this.rotation.setFromAxisAngle(UP, yaw);
    if (typeof scale === "number") this.scale.setScalar(scale);
    else this.scale.set(...scale);
    this.matrix.compose(this.position, this.rotation, this.scale);
    this.mesh.setMatrixAt(this.count, this.matrix);
    if (color !== undefined && this.options.colored) {
      this.mesh.setColorAt(this.count, this.color.set(color));
    }
    this.count++;
  }

  pushMatrix(matrix: Matrix4, color?: ColorRepresentation, braking = false): void {
    if (this.count >= this.capacity) this.grow();
    this.mesh.setMatrixAt(this.count, matrix);
    if (this.brake) this.brake.setX(this.count, braking ? 1 : 0);
    if (color !== undefined && this.options.colored) {
      this.mesh.setColorAt(this.count, this.color.set(color));
    }
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.brake) this.brake.needsUpdate = true;
    if (this.count > 0) this.mesh.computeBoundingSphere();
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
  }

  private create(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (this.options.braking) {
      this.brake = new InstancedBufferAttribute(new Float32Array(capacity), 1);
      this.brake.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute("brake", this.brake);
    }
    if (this.options.colored) mesh.setColorAt(0, this.color.set("#ffffff"));
    mesh.renderOrder = this.options.renderOrder ?? 0;
    mesh.castShadow = this.options.castShadow ?? false;
    mesh.receiveShadow = this.options.receiveShadow ?? false;
    mesh.count = 0;
    mesh.visible = false;
    this.capacity = capacity;
    this.parent.add(mesh);
    return mesh;
  }

  private grow(): void {
    const previous = this.mesh;
    const previousBrake = this.brake;
    if (previousBrake) this.geometry.dispose();
    const next = this.create(this.capacity * 2);
    if (previousBrake) this.brake!.array.set(previousBrake.array);
    for (let i = 0; i < this.count; i++) {
      previous.getMatrixAt(i, this.matrix);
      next.setMatrixAt(i, this.matrix);
      if (previous.instanceColor) {
        previous.getColorAt(i, this.color);
        next.setColorAt(i, this.color);
      }
    }
    next.count = this.count;
    this.parent.remove(previous);
    previous.dispose();
    this.mesh = next;
  }
}
