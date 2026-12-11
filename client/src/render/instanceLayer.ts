import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferAttribute,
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
  zoned?: boolean;
  uvRect?: boolean;
  depthMaterial?: Material;
  initialCapacity?: number;
  renderOrder?: number;
  name?: string;
}

export interface ZoneColours {
  skin: number;
  hair: number;
  top: number;
  bottom: number;
}

export interface PoseRows {
  a: number;
  b: number;
  mix: number;
  otherA: number;
  otherB: number;
  otherMix: number;
  share: number;
}

export function restRows(): PoseRows {
  return { a: 0, b: 0, mix: 0, otherA: 0, otherB: 0, otherMix: 0, share: 0 };
}

export class InstanceLayer {
  private mesh: InstancedMesh;
  private brake: InstancedBufferAttribute | undefined;
  private zones: InstancedBufferAttribute | undefined;
  private uvRect: InstancedBufferAttribute | undefined;
  private motion: InstancedBufferAttribute | undefined;
  private motionOther: InstancedBufferAttribute | undefined;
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

  get visible(): boolean {
    return this.mesh.visible;
  }

  set visible(value: boolean) {
    this.mesh.visible = value;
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

  pushMatrix(
    matrix: Matrix4,
    color?: ColorRepresentation,
    braking = false,
    wheelsHidden = false,
  ): void {
    if (this.count >= this.capacity) this.grow();
    this.mesh.setMatrixAt(this.count, matrix);
    if (this.brake) this.brake.setX(this.count, (braking ? 1 : 0) + (wheelsHidden ? 2 : 0));
    if (color !== undefined && this.options.colored) {
      this.mesh.setColorAt(this.count, this.color.set(color));
    }
    this.count++;
  }

  pushUvRect(matrix: Matrix4, rect: readonly [number, number, number, number]): void {
    if (this.count >= this.capacity) this.grow();
    this.mesh.setMatrixAt(this.count, matrix);
    this.uvRect?.setXYZW(this.count, rect[0], rect[1], rect[2], rect[3]);
    this.count++;
  }

  pushZoned(matrix: Matrix4, { skin, hair, top, bottom }: ZoneColours, rows: PoseRows): void {
    if (this.count >= this.capacity) this.grow();
    this.mesh.setMatrixAt(this.count, matrix);
    this.zones?.setXYZW(this.count, skin, hair, top, bottom);
    this.motion?.setXYZ(this.count, rows.a, rows.b, rows.mix);
    this.motionOther?.setXYZW(this.count, rows.share, rows.otherA, rows.otherB, rows.otherMix);
    this.count++;
  }

  setMotionAt(index: number, rows: PoseRows): void {
    this.motion?.setXYZ(index, rows.a, rows.b, rows.mix);
    this.motionOther?.setXYZW(index, rows.share, rows.otherA, rows.otherB, rows.otherMix);
  }

  commitMotion(): void {
    if (this.count === 0) return;
    if (this.motion) this.upload(this.motion, 3);
    if (this.motionOther) this.upload(this.motionOther, 4);
  }

  setMatrixAt(index: number, matrix: Matrix4): void {
    this.mesh.setMatrixAt(index, matrix);
  }

  commitMatrices(): void {
    if (this.count === 0) return;
    this.upload(this.mesh.instanceMatrix, 16);
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.upload(this.mesh.instanceMatrix, 16);
    if (this.mesh.instanceColor) this.upload(this.mesh.instanceColor, 3);
    if (this.brake) this.upload(this.brake, 1);
    if (this.zones) this.upload(this.zones, 4);
    if (this.uvRect) this.upload(this.uvRect, 4);
    if (this.motion) this.upload(this.motion, 3);
    if (this.motionOther) this.upload(this.motionOther, 4);
    this.mesh.computeBoundingSphere();
  }

  private upload(attribute: BufferAttribute, itemSize: number): void {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, this.count * itemSize);
    attribute.needsUpdate = true;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
  }

  private create(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (this.options.braking) this.brake = this.perInstance("brake", 1, capacity, this.brake);
    if (this.options.zoned) {
      this.zones = this.perInstance("zones", 4, capacity, this.zones);
      this.motion = this.perInstance("motion", 3, capacity, this.motion);
      this.motionOther = this.perInstance("motionOther", 4, capacity, this.motionOther);
    }
    if (this.options.uvRect) this.uvRect = this.perInstance("aUvRect", 4, capacity, this.uvRect);
    if (this.options.depthMaterial) mesh.customDepthMaterial = this.options.depthMaterial;
    if (this.options.colored) mesh.setColorAt(0, this.color.set("#ffffff"));
    mesh.name = this.options.name ?? "";
    mesh.renderOrder = this.options.renderOrder ?? 0;
    mesh.castShadow = this.options.castShadow ?? false;
    mesh.receiveShadow = this.options.receiveShadow ?? false;
    mesh.count = 0;
    mesh.visible = false;
    this.capacity = capacity;
    this.parent.add(mesh);
    return mesh;
  }

  private perInstance(
    name: string,
    size: number,
    capacity: number,
    previous: InstancedBufferAttribute | undefined,
  ): InstancedBufferAttribute {
    const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
    attribute.setUsage(DynamicDrawUsage);
    if (previous) attribute.array.set(previous.array);
    this.geometry.setAttribute(name, attribute);
    return attribute;
  }

  private grow(): void {
    const previous = this.mesh;
    if (this.brake || this.zones || this.uvRect) this.geometry.dispose();
    const next = this.create(this.capacity * 2);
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
