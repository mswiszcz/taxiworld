import {
  POACH,
  TICK_RATE,
  wrapAngle,
  type BodyShape,
  type CarState,
  type SweptCarPose,
} from "@taxiworld/shared";

const TELEPORT_JUMP = 25;

export interface HistoricalCab {
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  radius: number;
  halfWidth?: number;
}

export interface HistoricalSegment {
  pose: SweptCarPose;
  vx: number;
  vy: number;
  body: BodyShape;
}

export class PoseHistory {
  private readonly frames = new Map<number, Map<number, HistoricalCab>>();

  constructor(private readonly maxTicks = Math.ceil(POACH.maxLagCompSeconds * TICK_RATE) + 3) {}

  record(tick: number, entries: Iterable<{ net: number; car: CarState; body: BodyShape }>): void {
    const frame = new Map<number, HistoricalCab>();
    for (const { net, car, body } of entries) {
      frame.set(net, {
        x: car.x,
        y: car.y,
        z: car.z,
        heading: car.heading,
        vx: car.vx,
        vy: car.vy,
        radius: body.radius,
        ...(body.halfWidth !== undefined && { halfWidth: body.halfWidth }),
      });
    }
    this.frames.set(tick, frame);
    const cutoff = tick - this.maxTicks;
    for (const storedTick of this.frames.keys()) {
      if (storedTick < cutoff) this.frames.delete(storedTick);
    }
  }

  clear(): void {
    this.frames.clear();
  }

  teleportedSince(net: number, fromTick: number, latestTick: number): boolean {
    let prev: HistoricalCab | undefined;
    for (let t = Math.ceil(fromTick); t <= latestTick; t++) {
      const curr = this.frames.get(t)?.get(net);
      if (!curr) return true;
      if (prev && Math.hypot(curr.x - prev.x, curr.y - prev.y) > TELEPORT_JUMP) return true;
      prev = curr;
    }
    return false;
  }

  segmentAt(net: number, targetTick: number): HistoricalSegment | null {
    const p1 = this.samplePose(net, targetTick);
    if (!p1) return null;
    const body: BodyShape = {
      radius: p1.radius,
      ...(p1.halfWidth !== undefined && { halfWidth: p1.halfWidth }),
    };
    const p0 = this.samplePose(net, targetTick - 1);
    if (!p0) {
      return {
        pose: {
          x0: p1.x,
          y0: p1.y,
          z0: p1.z,
          heading0: p1.heading,
          x1: p1.x,
          y1: p1.y,
          z1: p1.z,
          heading1: p1.heading,
        },
        vx: p1.vx,
        vy: p1.vy,
        body,
      };
    }
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > TELEPORT_JUMP) return null;
    return {
      pose: {
        x0: p0.x,
        y0: p0.y,
        z0: p0.z,
        heading0: p0.heading,
        x1: p1.x,
        y1: p1.y,
        z1: p1.z,
        heading1: p1.heading,
      },
      vx: p1.vx,
      vy: p1.vy,
      body,
    };
  }

  private samplePose(net: number, tick: number): HistoricalCab | null {
    const lo = Math.floor(tick);
    const hi = Math.ceil(tick);
    const a = this.frames.get(lo)?.get(net);
    if (lo === hi) return a ?? null;
    const b = this.frames.get(hi)?.get(net);
    if (!a || !b) return null;
    if (Math.hypot(b.x - a.x, b.y - a.y) > TELEPORT_JUMP) return null;
    const f = tick - lo;
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f,
      heading: a.heading + wrapAngle(b.heading - a.heading) * f,
      vx: a.vx + (b.vx - a.vx) * f,
      vy: a.vy + (b.vy - a.vy) * f,
      radius: b.radius,
      ...(b.halfWidth !== undefined && { halfWidth: b.halfWidth }),
    };
  }
}
