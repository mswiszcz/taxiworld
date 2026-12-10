import { Group, MeshStandardMaterial, type BufferGeometry, type Vector3 } from "three";
import { InstanceLayer } from "../instanceLayer.ts";
import { TRIM_PIECES, type TrimPiece, type TrimPlacement } from "./decor/streetTrims.ts";

const CELL = 32;
const REFRESH = 3;

export class StreetTrimView {
  readonly root = new Group();
  private readonly layers = new Map<TrimPiece, InstanceLayer>();
  private readonly cells = new Map<string, TrimPlacement[]>();
  private readonly material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    flatShading: true,
  });
  private last: [number, number] | undefined;

  constructor(
    geometries: ReadonlyMap<TrimPiece, BufferGeometry>,
    placements: readonly TrimPlacement[],
    private readonly reach: Readonly<Record<TrimPiece, number>>,
    castShadow = true,
  ) {
    this.root.name = "streetTrims";
    for (const piece of TRIM_PIECES) {
      const geometry = geometries.get(piece);
      if (geometry && reach[piece] > 0)
        this.layers.set(
          piece,
          new InstanceLayer(this.root, geometry, this.material, {
            colored: true,
            castShadow:
              castShadow &&
              (piece === "trim_portico" ||
                piece === "balcony_slab" ||
                piece.startsWith("trim_shop_")),
            receiveShadow: true,
            name: piece,
          }),
        );
    }
    for (const placement of placements) {
      const key = cellKey(placement.x, placement.y);
      this.cells.set(key, [...(this.cells.get(key) ?? []), placement]);
    }
  }

  get drawn(): number {
    return [...this.layers.values()].reduce((sum, layer) => sum + layer.drawn, 0);
  }

  update(camera: Vector3): void {
    const [x, y] = [camera.x, -camera.z];
    if (this.last && Math.hypot(x - this.last[0], y - this.last[1]) < REFRESH) return;
    this.last = [x, y];
    for (const layer of this.layers.values()) layer.begin();
    const span = Math.ceil(Math.max(...Object.values(this.reach)) / CELL);
    const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    for (let i = cx - span; i <= cx + span; i++)
      for (let j = cy - span; j <= cy + span; j++)
        for (const { piece, x: px, y: py, h, yaw, scale, color } of this.cells.get(`${i},${j}`) ??
          []) {
          if (Math.hypot(px - x, py - y) > this.reach[piece]) continue;
          this.layers.get(piece)?.push(px, h, -py, yaw, scale, color);
        }
    for (const layer of this.layers.values()) layer.end();
  }

  dispose(): void {
    for (const layer of this.layers.values()) layer.dispose();
    this.material.dispose();
    this.root.clear();
  }
}

function cellKey(x: number, y: number): string {
  return `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
}
