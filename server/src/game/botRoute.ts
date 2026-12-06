import type { Vec2 } from "@taxiworld/shared";

const SEARCH_AHEAD = 20;
const CORNER_CHORD = 8;
const STRAIGHT_TURN = 0.15;

interface Corner {
  at: number;
  turn: number;
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class BotRoute {
  private readonly points: Vec2[];
  private readonly marks: number[] = [0];
  private readonly corners: Corner[] = [];
  private segment = 0;
  private travelled = 0;
  private drift = 0;

  constructor(points: readonly Vec2[]) {
    this.points = points.filter((point, i) => {
      const previous = points[i - 1];
      return !previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 0.01;
    });
    for (let i = 1; i < this.points.length; i++) {
      const [ax, ay] = this.points[i - 1]!;
      const [bx, by] = this.points[i]!;
      this.marks.push(this.marks[i - 1]! + Math.hypot(bx - ax, by - ay));
    }
    for (let i = 1; i < this.points.length - 1; i++) {
      const at = this.marks[i]!;
      const [x, y] = this.points[i]!;
      const [ax, ay] = this.pointAt(at - CORNER_CHORD);
      const [bx, by] = this.pointAt(at + CORNER_CHORD);
      const turn = Math.abs(wrapAngle(Math.atan2(by - y, bx - x) - Math.atan2(y - ay, x - ax)));
      if (turn >= STRAIGHT_TURN) this.corners.push({ at, turn });
    }
  }

  get length(): number {
    return this.marks[this.marks.length - 1]!;
  }

  get remaining(): number {
    return this.length - this.travelled;
  }

  get offset(): number {
    return this.drift;
  }

  get end(): Vec2 {
    return this.points[this.points.length - 1]!;
  }

  follow(x: number, y: number): void {
    let best = Infinity;
    let bestAt = this.travelled;
    let bestSegment = this.segment;
    const reach = this.travelled + SEARCH_AHEAD;
    for (let i = this.segment; i < this.points.length - 1 && this.marks[i]! <= reach; i++) {
      const [ax, ay] = this.points[i]!;
      const [bx, by] = this.points[i + 1]!;
      const length = this.marks[i + 1]! - this.marks[i]!;
      const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length;
      const clamped = Math.max(0, Math.min(length, along));
      const t = clamped / length;
      const distance = Math.hypot(x - (ax + (bx - ax) * t), y - (ay + (by - ay) * t));
      if (distance >= best) continue;
      best = distance;
      bestAt = this.marks[i]! + clamped;
      bestSegment = i;
    }
    if (best === Infinity) {
      const [ex, ey] = this.end;
      this.drift = Math.hypot(x - ex, y - ey);
      return;
    }
    this.drift = best;
    if (bestAt <= this.travelled) return;
    this.travelled = bestAt;
    this.segment = bestSegment;
  }

  pointAhead(distance: number): Vec2 {
    return this.pointAt(this.travelled + distance, this.segment);
  }

  speedLimit(braking: number, cornerSpeed: (turn: number) => number): number {
    let limit = Infinity;
    for (const { at, turn } of this.corners) {
      if (at < this.travelled) continue;
      limit = Math.min(
        limit,
        Math.sqrt(cornerSpeed(turn) ** 2 + 2 * braking * (at - this.travelled)),
      );
    }
    return limit;
  }

  private pointAt(mark: number, from = 0): Vec2 {
    const last = this.points.length - 1;
    if (last <= 0 || mark <= 0) return this.points[0]!;
    if (mark >= this.length) return this.points[last]!;
    let i = from;
    while (this.marks[i + 1]! < mark) i++;
    const [ax, ay] = this.points[i]!;
    const [bx, by] = this.points[i + 1]!;
    const t = (mark - this.marks[i]!) / (this.marks[i + 1]! - this.marks[i]!);
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  }
}
