import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial } from "three";

const LIFT = 0.04;
const MIN_STEP = 0.22;
const VERTS_PER_MARK = 8;
const INDICES_PER_MARK = 18;
const FLOATS_PER_MARK = VERTS_PER_MARK * 3;
const COLORS_PER_MARK = VERTS_PER_MARK * 4;
const COLUMNS = [0.5, 0.17, -0.17, -0.5] as const;
const EDGE_FADE = 0.18;

interface Track {
  x: number;
  y: number;
  z: number;
  down: boolean;
}

export class SkidMarks {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry = new BufferGeometry();
  private readonly tracks: Track[] = [];
  private cursor = 0;
  private written = 0;

  constructor(private readonly capacity: number) {
    this.positions = new Float32Array(capacity * VERTS_PER_MARK * 3);
    this.colors = new Float32Array(capacity * VERTS_PER_MARK * 4);
    const index = new Uint32Array(capacity * INDICES_PER_MARK);
    for (let i = 0; i < capacity; i++) {
      const v = i * VERTS_PER_MARK;
      index.set(
        [
          v,
          v + 4,
          v + 1,
          v + 1,
          v + 4,
          v + 5,
          v + 1,
          v + 5,
          v + 2,
          v + 2,
          v + 5,
          v + 6,
          v + 2,
          v + 6,
          v + 3,
          v + 3,
          v + 6,
          v + 7,
        ],
        i * INDICES_PER_MARK,
      );
    }
    this.geometry.setAttribute(
      "position",
      new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage),
    );
    this.geometry.setAttribute(
      "color",
      new BufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage),
    );
    this.geometry.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(
      this.geometry,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.mesh.name = "skids";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.show();
  }

  lift(wheel: number): void {
    const track = this.tracks[wheel];
    if (track) track.down = false;
  }

  mark(wheel: number, x: number, y: number, z: number, strength = 0.7): void {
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
    const s = Math.min(1, Math.max(0, strength));
    const width = 0.2 + 0.16 * s;
    const alpha = 0.28 + 0.57 * s;
    const grey = 0.02 - 0.018 * s;
    const nx = -dz / length;
    const nz = dx / length;
    const p = this.positions;
    const c = this.colors;
    const k = this.cursor * FLOATS_PER_MARK;
    const m = this.cursor * COLORS_PER_MARK;
    for (let half = 0; half < 2; half++) {
      const px = half === 0 ? last.x : x;
      const py = half === 0 ? last.y : y;
      const pz = half === 0 ? last.z : z;
      for (let col = 0; col < 4; col++) {
        const offset = COLUMNS[col]! * width;
        const v = (half * 4 + col) * 3;
        p[k + v] = px + nx * offset;
        p[k + v + 1] = py + LIFT;
        p[k + v + 2] = pz + nz * offset;
        const a = (col === 0 || col === 3 ? EDGE_FADE : 1) * alpha;
        const q = (half * 4 + col) * 4;
        c[m + q] = grey;
        c[m + q + 1] = grey;
        c[m + q + 2] = grey;
        c[m + q + 3] = a;
      }
    }
    this.cursor = (this.cursor + 1) % this.capacity;
    this.written = Math.min(this.capacity, this.written + 1);
    this.show();
    const position = this.geometry.getAttribute("position") as BufferAttribute;
    position.addUpdateRange(k, FLOATS_PER_MARK);
    position.needsUpdate = true;
    const color = this.geometry.getAttribute("color") as BufferAttribute;
    color.addUpdateRange(m, COLORS_PER_MARK);
    color.needsUpdate = true;
    last.x = x;
    last.y = y;
    last.z = z;
  }

  clear(): void {
    this.positions.fill(0);
    this.colors.fill(0);
    this.tracks.length = 0;
    this.cursor = 0;
    this.written = 0;
    this.show();
    for (const name of ["position", "color"] as const) {
      const attribute = this.geometry.getAttribute(name) as BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.needsUpdate = true;
    }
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
