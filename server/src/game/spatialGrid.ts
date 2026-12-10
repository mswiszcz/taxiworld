const CELL_OFFSET = 32_768;
const CELL_STRIDE = 65_536;

export class SpatialGrid<T> {
  private readonly cells = new Map<number, T[]>();
  private readonly active: T[][] = [];

  constructor(readonly cellSize: number) {}

  clear(): void {
    for (let i = 0; i < this.active.length; i++) {
      this.active[i]!.length = 0;
    }
    this.active.length = 0;
  }

  insert(x: number, y: number, item: T): void {
    const cx = Math.floor(x / this.cellSize) + CELL_OFFSET;
    const cy = Math.floor(y / this.cellSize) + CELL_OFFSET;
    const key = cx * CELL_STRIDE + cy;
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    if (bucket.length === 0) this.active.push(bucket);
    bucket.push(item);
  }

  query3x3(x: number, y: number, visit: (item: T) => void): void {
    const baseX = Math.floor(x / this.cellSize) + CELL_OFFSET;
    const baseY = Math.floor(y / this.cellSize) + CELL_OFFSET;
    for (let dx = -1; dx <= 1; dx++) {
      const col = (baseX + dx) * CELL_STRIDE;
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.cells.get(col + baseY + dy);
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) visit(bucket[i]!);
      }
    }
  }
}
