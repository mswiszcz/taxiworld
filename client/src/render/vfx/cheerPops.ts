import type { Points, Texture, Vector3 } from "three";
import { FIGURE_HEIGHT } from "../crowd.ts";
import { SoftPoints } from "./softPoints.ts";

export const CHEER_RANGE = 25;
export const CHEER_CAP = 8;
export const CHEER_SECONDS = 0.7;
export const CHEER_COOLDOWN = 3;
const REMEMBERED = 32;
const HEAD = FIGURE_HEIGHT + 0.4;
const RISE = 1.1;
const SIZE = 0.55;
const GROW = 0.25;
const COLOR = "#ffc400";

export class CheerPops {
  readonly points: Points;
  private readonly pool: SoftPoints;
  private readonly left = new Float32Array(CHEER_CAP);
  private readonly owner = new Int32Array(CHEER_CAP).fill(-1);
  private readonly point = new Int32Array(CHEER_CAP);
  private readonly recentIds = new Int32Array(REMEMBERED).fill(-1);
  private readonly recentAt = new Float32Array(REMEMBERED);
  admit: () => boolean = () => true;
  private cursor = 0;
  private clock = 0;

  constructor(
    map: Texture,
    private readonly calm: boolean,
  ) {
    this.pool = new SoftPoints({ map, capacity: CHEER_CAP });
    this.points = this.pool.points;
    this.points.visible = false;
  }

  get count(): number {
    return this.pool.count;
  }

  offer(id: number, x: number, y: number, z: number, distance: number): boolean {
    const alive = this.aliveFor(id);
    if (alive >= 0) {
      this.pool.follow(this.point[alive]!, x, -y);
      return false;
    }
    if (distance >= CHEER_RANGE || this.popped(id)) return false;
    const slot = this.freeSlot();
    if (slot < 0 || !this.admit()) return false;
    this.left[slot] = CHEER_SECONDS;
    this.owner[slot] = id;
    this.recentIds[this.cursor] = id;
    this.recentAt[this.cursor] = this.clock;
    this.cursor = (this.cursor + 1) % REMEMBERED;
    this.point[slot] = this.pool.emit({
      x,
      y: z + HEAD,
      z: -y,
      vx: 0,
      vy: this.calm ? 0 : RISE,
      vz: 0,
      color: COLOR,
      life: CHEER_SECONDS,
      size: SIZE,
      grow: this.calm ? 0 : GROW,
    });
    this.points.visible = true;
    return true;
  }

  setViewport(heightPixels: number, fovDegrees: number): void {
    this.pool.setViewport(heightPixels, fovDegrees);
  }

  update(dt: number, eye: Vector3): void {
    this.clock += dt;
    for (let i = 0; i < CHEER_CAP; i++) this.left[i]! -= dt;
    this.pool.update(dt, eye);
    this.points.visible = this.pool.count > 0;
  }

  expire(): void {
    this.left.fill(0);
    this.pool.expire();
  }

  dispose(): void {
    this.pool.dispose();
  }

  private aliveFor(id: number): number {
    for (let i = 0; i < CHEER_CAP; i++) if (this.left[i]! > 0 && this.owner[i] === id) return i;
    return -1;
  }

  private freeSlot(): number {
    for (let i = 0; i < CHEER_CAP; i++) if (this.left[i]! <= 0) return i;
    return -1;
  }

  private popped(id: number): boolean {
    for (let i = 0; i < REMEMBERED; i++) {
      if (this.recentIds[i] === id && this.clock - this.recentAt[i]! < CHEER_COOLDOWN) return true;
    }
    return false;
  }
}
