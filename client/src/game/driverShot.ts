export interface ShotPoint {
  x: number;
  y: number;
  z: number;
}

export interface DriverFraming {
  position: ShotPoint;
  head: ShotPoint;
  window: ShotPoint;
}

export type ShotSide = 1 | -1;

export interface GlideFrame {
  blend: number;
  turn: number;
  arrived: boolean;
}

export const SHOT_FOV = 38;
const GLIDE_LIFT = 1.6;
const WINDOW_OUT = 1.6;
const CLEAR_ENOUGH = 0.75;
const GLIDE_SECONDS = 1.4;
const TURN_SECONDS = 0.5;
const SHOT_AHEAD = 1.3;
const SHOT_SIDE = 2.2;
const SHOT_RISE = -0.05;
const HEAD_AHEAD_OF_EYE = 0.22;
const HEAD_BELOW_EYE = 0.14;
const HEAD_TURN_LIMIT = 1.15;
const SUBJECT_ACROSS = 0.185;

function smoothstep(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function shotSide(driverClear: number, passengerClear: number): ShotSide {
  return driverClear >= CLEAR_ENOUGH || driverClear >= passengerClear ? 1 : -1;
}

const origin = (): ShotPoint => ({ x: 0, y: 0, z: 0 });

export function driverFraming(
  eye: ShotPoint,
  heading: number,
  side: ShotSide,
  out: DriverFraming = { position: origin(), head: origin(), window: origin() },
): DriverFraming {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const local = (target: ShotPoint, ahead: number, side: number, up: number) =>
    Object.assign(target, {
      x: eye.x + ahead * cos + side * sin,
      y: eye.y + ahead * sin - side * cos,
      z: eye.z + up,
    });
  local(out.position, SHOT_AHEAD + HEAD_AHEAD_OF_EYE, SHOT_SIDE * side, SHOT_RISE);
  local(out.head, HEAD_AHEAD_OF_EYE, 0, -HEAD_BELOW_EYE);
  local(out.window, 0, WINDOW_OUT * side, 0);
  return out;
}

export function framedAim(
  camera: ShotPoint,
  head: ShotPoint,
  aspect: number,
  out: ShotPoint = origin(),
): ShotPoint {
  const dx = head.x - camera.x;
  const dy = head.y - camera.y;
  const halfWidth = Math.tan(((SHOT_FOV / 2) * Math.PI) / 180) * aspect;
  const turn = Math.atan((1 - 2 * SUBJECT_ACROSS) * halfWidth);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return Object.assign(out, {
    x: camera.x + dx * cos + dy * sin,
    y: camera.y - dx * sin + dy * cos,
    z: head.z,
  });
}

export function glideFrame(
  elapsed: number,
  reducedMotion: boolean,
  out: GlideFrame = { blend: 0, turn: 0, arrived: false },
): GlideFrame {
  if (reducedMotion) return Object.assign(out, { blend: 1, turn: 1, arrived: true });
  return Object.assign(out, {
    blend: smoothstep(elapsed / GLIDE_SECONDS),
    turn: smoothstep((elapsed - GLIDE_SECONDS + TURN_SECONDS) / TURN_SECONDS),
    arrived: elapsed >= GLIDE_SECONDS,
  });
}

export function glideVia(
  from: ShotPoint,
  to: ShotPoint,
  window: ShotPoint,
  inside: boolean,
  out: ShotPoint = origin(),
): ShotPoint {
  if (inside) return window;
  return Object.assign(out, {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
    z: (from.z + to.z) / 2 + 2 * GLIDE_LIFT,
  });
}

export function glidePoint(
  from: ShotPoint,
  via: ShotPoint,
  to: ShotPoint,
  blend: number,
  out: ShotPoint = origin(),
): ShotPoint {
  const start = (1 - blend) * (1 - blend);
  const middle = 2 * blend * (1 - blend);
  const end = blend * blend;
  return Object.assign(out, {
    x: start * from.x + middle * via.x + end * to.x,
    y: start * from.y + middle * via.y + end * to.y,
    z: start * from.z + middle * via.z + end * to.z,
  });
}

export function headYaw(ahead: number, side: number): number {
  const yaw = Math.atan2(-side, ahead);
  return Math.min(HEAD_TURN_LIMIT, Math.max(-HEAD_TURN_LIMIT, yaw));
}
