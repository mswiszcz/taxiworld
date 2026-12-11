import { TICK_DT, wrapAngle } from "@taxiworld/shared";

export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

interface Frame<K, T> {
  time: number;
  tick: number;
  entities: ReadonlyMap<K, T>;
}

export const INTERPOLATION_DELAY_MS = 100;
const MAX_FRAMES = 32;
export const TELEPORT_DISTANCE = 30;
export const EXTRAPOLATION_MS = 100;
export const MAX_EXTRAPOLATED_SPEED = 70;

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    heading: a.heading + wrapAngle(b.heading - a.heading) * t,
  };
}

export class InterpolationBuffer<K, T extends Pose> {
  private frames: Frame<K, T>[] = [];

  push(time: number, tick: number, entities: Iterable<[K, T]>): void {
    const frame = { time, tick, entities: new Map(entities) };
    const last = this.frames.at(-1);
    if (last && (time < last.time || tick <= last.tick)) return;
    this.frames.push(frame);
    if (this.frames.length > MAX_FRAMES) this.frames.shift();
  }

  clear(): void {
    this.frames = [];
  }

  tickAt(renderTime: number): number | undefined {
    const first = this.frames[0];
    const last = this.frames.at(-1);
    if (!first || !last) return undefined;
    if (renderTime <= first.time) return first.tick;
    if (renderTime >= last.time) {
      const leadSeconds = Math.min(renderTime - last.time, EXTRAPOLATION_MS) / 1000;
      return last.tick + leadSeconds / TICK_DT;
    }
    let index = 1;
    while (this.frames[index]!.time < renderTime) index++;
    const from = this.frames[index - 1]!;
    const to = this.frames[index]!;
    const t = (renderTime - from.time) / (to.time - from.time);
    return from.tick + (to.tick - from.tick) * t;
  }

  sample(renderTime: number): Map<K, T> {
    const first = this.frames[0];
    const last = this.frames.at(-1);
    if (!first || !last) return new Map();
    if (renderTime <= first.time) return new Map(first.entities);
    if (renderTime >= last.time) return this.extrapolate(renderTime - last.time);

    let index = 1;
    while (this.frames[index]!.time < renderTime) index++;
    const from = this.frames[index - 1]!;
    const to = this.frames[index]!;
    this.frames.splice(0, index - 1);

    const t = (renderTime - from.time) / (to.time - from.time);
    const result = new Map<K, T>();
    for (const [id, target] of to.entities) {
      const origin = from.entities.get(id);
      const teleported =
        !origin || Math.hypot(target.x - origin.x, target.y - origin.y) > TELEPORT_DISTANCE;
      result.set(id, teleported ? target : { ...target, ...lerpPose(origin, target, t) });
    }
    return result;
  }

  private extrapolate(ahead: number): Map<K, T> {
    const last = this.frames.at(-1)!;
    const before = this.frames.at(-2);
    const result = new Map(last.entities);
    if (!before || ahead <= 0) return result;
    const seconds = (last.tick - before.tick) * TICK_DT;
    const leadSeconds = Math.min(ahead, EXTRAPOLATION_MS) / 1000;
    for (const [id, target] of last.entities) {
      const origin = before.entities.get(id);
      if (!origin) continue;
      const moved = Math.hypot(target.x - origin.x, target.y - origin.y);
      if (moved > TELEPORT_DISTANCE) continue;
      const lead = leadSeconds / Math.max(seconds, moved / MAX_EXTRAPOLATED_SPEED);
      result.set(id, {
        ...target,
        x: target.x + (target.x - origin.x) * lead,
        y: target.y + (target.y - origin.y) * lead,
        heading: target.heading + wrapAngle(target.heading - origin.heading) * lead,
      });
    }
    return result;
  }
}
