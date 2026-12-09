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
  down: boolean;
}

export class SkidMarks {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly tracks: Track[] = [];
  private cursor = 0;
  private written = 0;

  constructor(private readonly capacity: number) {
    this.positions = new Float32Array(capacity * 4 * 3);
    const index = new Uint32Array(capacity * INDICES_PER_MARK);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      index.set([v, v + 2, v + 1, v + 2, v + 3, v + 1], i * INDICES_PER_MARK);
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
    const track = this.tracks[wheel];
    if (track) track.down = false;
  }

  mark(wheel: number, x: number, y: number, z: number): void {
    const last = (this.tracks[wheel] ??= { x, y, z, down: false });
    if (!last.down) {
      last.x = x;
      last.y = y;
      last.z = z;
      last.down = true;
      return;
    }
    const dx = x - last.x;
    const dz = z - last.z;
    const length = Math.sqrt(dx * dx + dz * dz);
    if (length < MIN_STEP) return;
    const sx = (-dz / length) * SEGMENT_WIDTH * 0.5;
    const sz = (dx / length) * SEGMENT_WIDTH * 0.5;
    const p = this.positions;
    const k = this.cursor * FLOATS_PER_MARK;
    p[k] = last.x + sx;
    p[k + 1] = last.y + LIFT;
    p[k + 2] = last.z + sz;
    p[k + 3] = last.x - sx;
    p[k + 4] = last.y + LIFT;
    p[k + 5] = last.z - sz;
    p[k + 6] = x + sx;
    p[k + 7] = y + LIFT;
    p[k + 8] = z + sz;
    p[k + 9] = x - sx;
    p[k + 10] = y + LIFT;
    p[k + 11] = z - sz;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.written = Math.min(this.capacity, this.written + 1);
    this.show();
    const position = this.geometry.getAttribute("position") as BufferAttribute;
    position.addUpdateRange(k, FLOATS_PER_MARK);
    position.needsUpdate = true;
    last.x = x;
    last.y = y;
    last.z = z;
  }

  clear(): void {
    this.positions.fill(0);
    this.tracks.length = 0;
    this.cursor = 0;
    this.written = 0;
    this.show();
    const position = this.geometry.getAttribute("position") as BufferAttribute;
    position.clearUpdateRanges();
    position.needsUpdate = true;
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
