import type { Matrix4 } from "three";

export interface Axles {
  front: number;
  rear: number;
  halfTrack: number;
}

export interface Tilt {
  pitch: number;
  roll: number;
  lift: number;
}

export type HeightAt = (x: number, y: number) => number;

export interface Probes {
  centre: number;
  front: number;
  rear: number;
  left: number;
  right: number;
}

export type Four = [number, number, number, number];

export interface WheelGround {
  axles: Axles;
  heights: Four;
  probes: Probes;
}

export const DEFAULT_AXLES: Axles = { front: 1.4, rear: -1.4, halfTrack: 0.8 };

export const LEVEL: Tilt = { pitch: 0, roll: 0, lift: 0 };

export function emptyGround(axles: Axles = DEFAULT_AXLES): WheelGround {
  return {
    axles,
    heights: [0, 0, 0, 0],
    probes: { centre: 0, front: 0, rear: 0, left: 0, right: 0 },
  };
}

export const LEVEL_GROUND: WheelGround = emptyGround();

const MAX_PITCH = Math.atan(0.3);
const MAX_ROLL = Math.atan(0.025);
const MAX_STEP = 0.08;
const MAX_LIFT = 1.2;
const SINK_TOLERANCE = 0.03;
const TILT_RATE = 12;
const LIFT_RATE = 10;
const AIR_RATE = 2.5;

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

function minmod(a: number, b: number): number {
  if (a * b <= 0) return 0;
  return Math.abs(a) < Math.abs(b) ? a : b;
}

export function axlesFrom(wheels: readonly { x: number; z: number }[]): Axles {
  if (wheels.length < 4) return DEFAULT_AXLES;
  const along = wheels.map((wheel) => wheel.x);
  return {
    front: Math.max(...along),
    rear: Math.min(...along),
    halfTrack: Math.max(...wheels.map((wheel) => wheel.z)),
  };
}

export function wheelGround(
  heightAt: HeightAt,
  x: number,
  y: number,
  z: number,
  heading: number,
  axles: Axles,
  into: WheelGround = emptyGround(axles),
): WheelGround {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const { front, rear, halfTrack } = axles;
  const { heights, probes } = into;
  into.axles = axles;
  heights[0] = heightAt(x + cos * front - sin * halfTrack, y + sin * front + cos * halfTrack) - z;
  heights[1] = heightAt(x + cos * front + sin * halfTrack, y + sin * front - cos * halfTrack) - z;
  heights[2] = heightAt(x + cos * rear - sin * halfTrack, y + sin * rear + cos * halfTrack) - z;
  heights[3] = heightAt(x + cos * rear + sin * halfTrack, y + sin * rear - cos * halfTrack) - z;
  probes.centre = heightAt(x, y) - z;
  probes.front = heightAt(x + cos * front, y + sin * front) - z;
  probes.rear = heightAt(x + cos * rear, y + sin * rear) - z;
  probes.left = heightAt(x - sin * halfTrack, y + cos * halfTrack) - z;
  probes.right = heightAt(x + sin * halfTrack, y - cos * halfTrack) - z;
  return into;
}

export function groundPlane(
  { axles, probes }: WheelGround,
  into: Pick<Tilt, "pitch" | "roll"> = { pitch: 0, roll: 0 },
): Pick<Tilt, "pitch" | "roll"> {
  const { centre, front, rear, left, right } = probes;
  const ahead = (front - centre) / axles.front;
  const behind = (centre - rear) / -axles.rear;
  const toLeft = (left - centre) / axles.halfTrack;
  const fromRight = (centre - right) / axles.halfTrack;
  into.pitch = clamp(Math.atan(minmod(ahead, behind)), MAX_PITCH);
  into.roll = clamp(Math.atan(minmod(toLeft, fromRight)), MAX_ROLL);
  return into;
}

function residuals(
  { axles, heights, probes }: WheelGround,
  pitch: number,
  roll: number,
  into: Four,
) {
  const lean = Math.sin(pitch) * Math.cos(roll);
  const bank = Math.sin(roll) * axles.halfTrack;
  const front = axles.front * lean;
  const rear = axles.rear * lean;
  into[0] = heights[0] - probes.centre - (front + bank);
  into[1] = heights[1] - probes.centre - (front - bank);
  into[2] = heights[2] - probes.centre - (rear + bank);
  into[3] = heights[3] - probes.centre - (rear - bank);
  return into;
}

function liftOver(ground: WheelGround, settled: Four, pitch: number, roll: number): number {
  const { axles, heights, probes } = ground;
  const lean = Math.sin(pitch) * Math.cos(roll);
  const bank = Math.sin(roll) * axles.halfTrack;
  const front = axles.front * lean;
  const rear = axles.rear * lean;
  let rise = -Infinity;
  if (Math.abs(settled[0]) <= MAX_STEP)
    rise = Math.max(rise, heights[0] - probes.centre - (front + bank));
  if (Math.abs(settled[1]) <= MAX_STEP)
    rise = Math.max(rise, heights[1] - probes.centre - (front - bank));
  if (Math.abs(settled[2]) <= MAX_STEP)
    rise = Math.max(rise, heights[2] - probes.centre - (rear + bank));
  if (Math.abs(settled[3]) <= MAX_STEP)
    rise = Math.max(rise, heights[3] - probes.centre - (rear - bank));
  return clamp(probes.centre + (Number.isFinite(rise) ? rise : 0), MAX_LIFT);
}

export function applyTilt(matrix: Matrix4, tilt: Tilt, step: Matrix4): Matrix4 {
  matrix.multiply(step.makeTranslation(0, tilt.lift, 0));
  matrix.multiply(step.makeRotationX(tilt.roll));
  return matrix.multiply(step.makeRotationZ(tilt.pitch));
}

export class TiltFollower {
  readonly ground = emptyGround();
  private pitch = 0;
  private roll = 0;
  private lift = 0;
  private primed = false;
  private readonly plane = { pitch: 0, roll: 0 };
  private readonly settled: Four = [0, 0, 0, 0];
  private readonly tilt: Tilt = { pitch: 0, roll: 0, lift: 0 };

  step(ground: WheelGround, airborne: boolean, dt: number): Tilt {
    const plane = groundPlane(ground, this.plane);
    const settled = residuals(ground, plane.pitch, plane.roll, this.settled);
    const target = airborne ? LEVEL : plane;
    if (!this.primed) {
      this.primed = true;
      this.pitch = target.pitch;
      this.roll = target.roll;
      this.lift = airborne ? 0 : liftOver(ground, settled, target.pitch, target.roll);
    } else if (dt > 0) {
      const turn = 1 - Math.exp(-(airborne ? AIR_RATE : TILT_RATE) * dt);
      this.pitch += (target.pitch - this.pitch) * turn;
      this.roll += (target.roll - this.roll) * turn;
      const settle = airborne ? 0 : liftOver(ground, settled, this.pitch, this.roll);
      this.lift += (settle - this.lift) * (1 - Math.exp(-LIFT_RATE * dt));
    }
    const floor = liftOver(ground, settled, this.pitch, this.roll) - SINK_TOLERANCE;
    this.lift = Math.max(this.lift, floor);
    const { tilt } = this;
    tilt.pitch = this.pitch;
    tilt.roll = this.roll;
    tilt.lift = this.lift;
    return tilt;
  }

  reset(): void {
    this.primed = false;
  }
}
