import type { Vec2 } from "@taxiworld/shared";
import type { Mover } from "../crowdMood.ts";

export interface FlockSpec {
  id: number;
  home: Vec2;
  spots: Vec2[];
  orbit: number;
  height: number;
}

export interface FlockMemory {
  airborne: boolean;
  since: number;
}

export interface BirdPose {
  x: number;
  y: number;
  lift: number;
  heading: number;
  flying: boolean;
  peck: number;
}

export const ALARM_RADIUS = 12;
const PANIC_RADIUS = 3.5;
const ALARM_SPEED = 3;
export const TAKEOFF_SECONDS = 1.2;
export const LAND_SECONDS = 2.4;
export const FLIGHT_SECONDS = 8;
export const GROUNDED: FlockMemory = { airborne: false, since: -Infinity };

const ORBIT_RATE = 0.8;
const WANDER = 0.25;
const SAMPLE = 0.05;

export function threatened(home: Vec2, cab: Mover | undefined): boolean {
  if (!cab) return false;
  const distance = Math.hypot(cab.x - home[0], cab.y - home[1]);
  if (distance < PANIC_RADIUS) return true;
  return distance < ALARM_RADIUS && Math.hypot(cab.vx, cab.vy) >= ALARM_SPEED;
}

export function stepFlock(
  memory: FlockMemory,
  home: Vec2,
  cab: Mover | undefined,
  time: number,
): FlockMemory {
  const alarmed = threatened(home, cab);
  if (!memory.airborne) {
    const landing = time - memory.since < LAND_SECONDS;
    return alarmed && !landing ? { airborne: true, since: time } : memory;
  }
  return time - memory.since >= FLIGHT_SECONDS && !alarmed
    ? { airborne: false, since: time }
    : memory;
}

function smooth(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function orbitAt(flock: FlockSpec, index: number, time: number): [number, number, number] {
  const angle = time * ORBIT_RATE + (index / Math.max(1, flock.spots.length)) * Math.PI * 2;
  const radius = flock.orbit + (index % 3) * 1.5;
  return [
    flock.home[0] + Math.cos(angle) * radius,
    flock.home[1] + Math.sin(angle) * radius,
    flock.height + (index % 4) * 0.8 + Math.sin(time * 1.3 + index) * 1.2,
  ];
}

function groundAt(flock: FlockSpec, index: number, time: number): [number, number, number] {
  const [x, y] = flock.spots[index] ?? flock.home;
  return [
    x + WANDER * Math.sin(time * 0.35 + index * 1.7),
    y + WANDER * Math.cos(time * 0.27 + index * 2.3),
    0,
  ];
}

function mix(a: readonly number[], b: readonly number[], f: number): [number, number, number] {
  return [a[0]! + (b[0]! - a[0]!) * f, a[1]! + (b[1]! - a[1]!) * f, a[2]! + (b[2]! - a[2]!) * f];
}

function placeAt(
  flock: FlockSpec,
  index: number,
  memory: FlockMemory,
  time: number,
): [number, number, number] {
  const age = time - memory.since;
  const ground = groundAt(flock, index, time);
  const orbit = orbitAt(flock, index, time);
  if (memory.airborne) {
    if (age >= TAKEOFF_SECONDS) return orbit;
    const f = smooth(age / TAKEOFF_SECONDS);
    const [x, y] = mix(ground, orbit, f);
    return [x, y, orbit[2] * (1 - (1 - f) ** 2)];
  }
  if (age >= LAND_SECONDS) return ground;
  const f = smooth(age / LAND_SECONDS);
  const [x, y] = mix(orbit, ground, f);
  return [x, y, orbit[2] * (1 - f) ** 2];
}

export function birdPose(
  flock: FlockSpec,
  index: number,
  memory: FlockMemory,
  time: number,
): BirdPose {
  const [x, y, lift] = placeAt(flock, index, memory, time);
  const flying = lift > 0.05;
  if (!flying) {
    const heading = ((index * 2.39996) % (Math.PI * 2)) + Math.sin(time * 0.4 + index) * 0.8;
    const peck = -0.9 * Math.max(0, Math.sin(time * 3 + index * 1.3)) ** 4;
    return { x, y, lift: 0, heading, flying, peck };
  }
  const [nx, ny] = placeAt(flock, index, memory, time + SAMPLE);
  return { x, y, lift, heading: Math.atan2(ny - y, nx - x), flying, peck: 0 };
}
