import { wrapAngle } from "../game/angles.ts";

export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

interface Frame<K, T> {
  time: number;
  entities: ReadonlyMap<K, T>;
}

export const INTERPOLATION_DELAY_MS = 100;
const MAX_FRAMES = 32;
export const TELEPORT_DISTANCE = 30;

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

  push(time: number, entities: Iterable<[K, T]>): void {
    const frame = { time, entities: new Map(entities) };
    const last = this.frames.at(-1);
    if (last && time < last.time) return;
    this.frames.push(frame);
    if (this.frames.length > MAX_FRAMES) this.frames.shift();
  }

  clear(): void {
    this.frames = [];
  }

  sample(renderTime: number): Map<K, T> {
    const first = this.frames[0];
    const last = this.frames.at(-1);
    if (!first || !last) return new Map();
    if (renderTime <= first.time) return new Map(first.entities);
    if (renderTime >= last.time) return new Map(last.entities);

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
}
