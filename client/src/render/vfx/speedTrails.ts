import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type ColorRepresentation,
} from "three";

const POINTS = 16;
const WIDTH = 0.12;
const SAMPLE_SECONDS = 0.02;
const MAX_LENGTH = 7;

export class SpeedTrails {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly history: Vector3[][];
  private sinceSample = 0;
  private readonly color = new Color();
  private readonly toCamera = new Vector3();
  private readonly along = new Vector3();
  private readonly side = new Vector3();

  constructor(private readonly ribbons: number) {
    const vertices = ribbons * POINTS * 2;
    this.positions = new Float32Array(vertices * 3);
    this.colors = new Float32Array(vertices * 3);
    const index: number[] = [];
    for (let r = 0; r < ribbons; r++) {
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
    this.history = Array.from({ length: ribbons }, () =>
      Array.from({ length: POINTS }, () => new Vector3()),
    );
    this.mesh = new Mesh(
      this.geometry,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        fog: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  reset(anchors: readonly Vector3[]): void {
    anchors.forEach((anchor, r) => {
      for (const point of this.history[r] ?? []) point.copy(anchor);
    });
  }

  update(
    anchors: readonly Vector3[],
    camera: Vector3,
    intensity: number,
    color: ColorRepresentation,
    dt: number,
  ): void {
    this.mesh.visible = intensity > 0.01;
    this.color.set(color).multiplyScalar(intensity * 0.6);
    this.sinceSample += dt;
    const shift = this.sinceSample >= SAMPLE_SECONDS;
    if (shift) this.sinceSample = 0;
    for (let r = 0; r < this.ribbons; r++) {
      const points = this.history[r]!;
      if (shift) points.unshift(points.pop()!);
      points[0]!.copy(anchors[r]!);
      this.clampLength(points);
      if (!this.mesh.visible) continue;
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
        const fade = Math.max(0, 1 - travelled / MAX_LENGTH);
        this.side.normalize().multiplyScalar(WIDTH * (0.3 + 0.7 * fade));
        const v = (r * POINTS + i) * 2 * 3;
        this.positions[v] = point.x + this.side.x;
        this.positions[v + 1] = point.y + this.side.y;
        this.positions[v + 2] = point.z + this.side.z;
        this.positions[v + 3] = point.x - this.side.x;
        this.positions[v + 4] = point.y - this.side.y;
        this.positions[v + 5] = point.z - this.side.z;
        const shade = fade * fade;
        for (const offset of [0, 3]) {
          this.colors[v + offset] = this.color.r * shade;
          this.colors[v + offset + 1] = this.color.g * shade;
          this.colors[v + offset + 2] = this.color.b * shade;
        }
      }
    }
    if (!this.mesh.visible) return;
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
  }

  private clampLength(points: Vector3[]): void {
    let length = 0;
    for (let i = 1; i < POINTS; i++) {
      const step = points[i]!.distanceTo(points[i - 1]!);
      if (length + step > MAX_LENGTH) {
        for (let j = i; j < POINTS; j++) points[j]!.copy(points[i - 1]!);
        return;
      }
      length += step;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
