import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial } from "three";

const SEGMENT_WIDTH = 0.28;
const LIFT = 0.04;
const MIN_STEP = 0.35;
const INDICES_PER_MARK = 6;
const FLOATS_PER_MARK = 12;

interface Track {
  x: number;
  y: number;
  z: number;
}

export class SkidMarks {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly tracks: (Track | undefined)[] = [];
  private cursor = 0;
  private written = 0;

  constructor(private readonly capacity: number) {
    this.positions = new Float32Array(capacity * 4 * 3);
    const index = new Uint32Array(capacity * INDICES_PER_MARK);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * INDICES_PER_MARK);
    }
    this.geometry.setAttribute(
      "position",
      new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage),
    );
    this.geometry.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(
      this.geometry,
      new MeshBasicMaterial({
        color: "#1b1b1f",
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.show();
  }

  lift(wheel: number): void {
    this.tracks[wheel] = undefined;
  }

  mark(wheel: number, x: number, y: number, z: number): void {
    const last = this.tracks[wheel];
    if (!last) {
      this.tracks[wheel] = { x, y, z };
      return;
    }
    const dx = x - last.x;
    const dz = z - last.z;
    const length = Math.hypot(dx, dz);
    if (length < MIN_STEP) return;
    const sx = (-dz / length) * SEGMENT_WIDTH * 0.5;
    const sz = (dx / length) * SEGMENT_WIDTH * 0.5;
    const k = this.cursor * FLOATS_PER_MARK;
    this.positions.set(
      [
        last.x + sx,
        last.y + LIFT,
        last.z + sz,
        last.x - sx,
        last.y + LIFT,
        last.z - sz,
        x + sx,
        y + LIFT,
        z + sz,
        x - sx,
        y + LIFT,
        z - sz,
      ],
      k,
    );
    this.cursor = (this.cursor + 1) % this.capacity;
    this.written = Math.min(this.capacity, this.written + 1);
    this.show();
    this.geometry.getAttribute("position").needsUpdate = true;
    this.tracks[wheel] = { x, y, z };
  }

  clear(): void {
    this.positions.fill(0);
    this.tracks.length = 0;
    this.cursor = 0;
    this.written = 0;
    this.show();
    this.geometry.getAttribute("position").needsUpdate = true;
  }

  private show(): void {
    this.geometry.setDrawRange(0, this.written * INDICES_PER_MARK);
    this.mesh.visible = this.written > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
