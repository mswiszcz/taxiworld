import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";

export const BOOM_RADIUS = 1.1;
const MIN_REACH = 0.22;
const RELEASE_RATE = 2.5;
export const BOOM_RAISE = 2.2;
const GROUND_SAMPLES = [0.35, 0.65, 1];
const GROUND_CLEARANCE = 1.8;

export type GroundAt = (x: number, y: number) => number;

export class CameraBoom {
  private pull = 0;

  constructor(
    private readonly obstacles: CameraObstacles | undefined,
    private readonly ground: GroundAt,
  ) {}

  place(pivot: Point3, desired: Point3, dt: number, out: Point3, raise = BOOM_RAISE): Point3 {
    const free = this.obstacles ? this.obstacles.clearFraction(pivot, desired, BOOM_RADIUS) : 1;
    const wanted = 1 - free;
    this.pull =
      wanted >= this.pull ? wanted : wanted + (this.pull - wanted) * Math.exp(-RELEASE_RATE * dt);
    const reach = Math.max(MIN_REACH, 1 - this.pull);
    out.x = pivot.x + (desired.x - pivot.x) * reach;
    out.y = pivot.y + (desired.y - pivot.y) * reach;
    out.z = pivot.z + (desired.z - pivot.z) * reach + raise * this.pull;
    this.obstacles?.pushOut(out, BOOM_RADIUS);
    out.z = Math.max(out.z, this.lowestClear(pivot, out));
    return out;
  }

  reset(): void {
    this.pull = 0;
  }

  private lowestClear(pivot: Point3, camera: Point3): number {
    let lowest = -Infinity;
    for (const t of GROUND_SAMPLES) {
      const x = pivot.x + (camera.x - pivot.x) * t;
      const y = pivot.y + (camera.y - pivot.y) * t;
      const needed = this.ground(x, y) + GROUND_CLEARANCE * t;
      const rise = t < 1 ? pivot.z + (needed - pivot.z) / t : needed;
      lowest = Math.max(lowest, rise);
    }
    return lowest;
  }
}
