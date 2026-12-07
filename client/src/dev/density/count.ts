import { VIEW_RANGE, inView, type Occluders, type View } from "./view.ts";

const CELL = 64;

export interface Sited {
  x: number;
  y: number;
  z: number;
}

export class PointIndex<T extends Sited> {
  private readonly cells = new Map<string, T[]>();

  constructor(points: Iterable<T>) {
    for (const point of points) {
      const key = `${Math.floor(point.x / CELL)},${Math.floor(point.y / CELL)}`;
      const list = this.cells.get(key);
      if (list) list.push(point);
      else this.cells.set(key, [point]);
    }
  }

  near(x: number, y: number, radius: number): T[] {
    const found: T[] = [];
    for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx++) {
      for (let cy = Math.floor((y - radius) / CELL); cy <= Math.floor((y + radius) / CELL); cy++) {
        found.push(...(this.cells.get(`${cx},${cy}`) ?? []));
      }
    }
    return found;
  }
}

export function countVisible(
  view: View,
  occluders: Occluders,
  points: readonly Sited[],
  range = VIEW_RANGE,
): number {
  let count = 0;
  for (const { x, y, z } of points) {
    if (inView(view, x, y, z, range) && !occluders.blocks(view.eye[0], view.eye[1], x, y)) count++;
  }
  return count;
}
