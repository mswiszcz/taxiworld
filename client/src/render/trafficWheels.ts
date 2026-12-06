const TAU = Math.PI * 2;
export const STEER_LIMIT = 0.55;
export const STEER_SECONDS = 0.2;
export const STEER_FROM_SPEED = 1;

export interface WheelTurn {
  readonly spin: number;
  readonly steer: number;
}

interface Track {
  x: number;
  y: number;
  heading: number;
  spin: number;
  steer: number;
}

function wrapTurn(angle: number): number {
  return angle - TAU * Math.floor(angle / TAU);
}

function wrapHalfTurn(angle: number): number {
  return wrapTurn(angle + Math.PI) - Math.PI;
}

export function steerAngle(speed: number, yawRate: number, wheelbase: number): number {
  if (Math.abs(speed) < STEER_FROM_SPEED) return 0;
  const angle = Math.atan((wheelbase * yawRate) / speed);
  return Math.min(STEER_LIMIT, Math.max(-STEER_LIMIT, angle));
}

export class TrafficWheels {
  private readonly tracks = new Map<number, Track>();
  private readonly spare: Track[] = [];

  turn(
    id: number,
    x: number,
    y: number,
    heading: number,
    radius: number,
    wheelbase: number,
    dt: number,
  ): WheelTurn {
    const track = this.tracks.get(id);
    if (!track) return this.start(id, x, y, heading);
    const forward = (x - track.x) * Math.cos(heading) + (y - track.y) * Math.sin(heading);
    const yaw = wrapHalfTurn(heading - track.heading);
    track.x = x;
    track.y = y;
    track.heading = heading;
    track.spin = wrapTurn(track.spin + forward / radius);
    if (dt > 0) {
      const target = steerAngle(forward / dt, yaw / dt, wheelbase);
      track.steer += (target - track.steer) * (1 - Math.exp(-dt / STEER_SECONDS));
    }
    return track;
  }

  keep(ids: { has(id: number): boolean }): void {
    for (const id of this.tracks.keys()) {
      if (ids.has(id)) continue;
      this.spare.push(this.tracks.get(id)!);
      this.tracks.delete(id);
    }
  }

  private start(id: number, x: number, y: number, heading: number): WheelTurn {
    const track = this.spare.pop() ?? { x, y, heading, spin: 0, steer: 0 };
    track.x = x;
    track.y = y;
    track.heading = heading;
    track.spin = 0;
    track.steer = 0;
    this.tracks.set(id, track);
    return track;
  }
}

export class NearestCars {
  private readonly ids: Float64Array;
  private readonly distances: Float64Array;
  private count = 0;
  private readonly chosen = new Set<number>();

  constructor(private readonly cap: number) {
    this.ids = new Float64Array(cap);
    this.distances = new Float64Array(cap);
  }

  begin(): void {
    this.count = 0;
    this.chosen.clear();
  }

  offer(id: number, distance: number, range: number): void {
    if (distance > range || this.cap === 0) return;
    if (this.count < this.cap) {
      this.ids[this.count] = id;
      this.distances[this.count++] = distance;
      return;
    }
    let farthest = 0;
    for (let i = 1; i < this.count; i++) {
      if (this.distances[i]! > this.distances[farthest]!) farthest = i;
    }
    if (distance >= this.distances[farthest]!) return;
    this.ids[farthest] = id;
    this.distances[farthest] = distance;
  }

  end(): ReadonlySet<number> {
    for (let i = 0; i < this.count; i++) this.chosen.add(this.ids[i]!);
    return this.chosen;
  }
}
