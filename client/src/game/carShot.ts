export interface ShotPoint {
  x: number;
  y: number;
  z: number;
}

export interface CarFraming {
  position: ShotPoint;
  focus: ShotPoint;
  window: ShotPoint;
}

export type ShotSide = 1 | -1;

export interface GlideFrame {
  blend: number;
  arrived: boolean;
}

export const SHOT_FOV = 40;
const GLIDE_SECONDS = 0.9;
const SWEEP_OUT = 4.2;
const WINDOW_OUT = 1.6;
const CLEAR_ENOUGH = 0.75;
const SHOT_AHEAD = 3.4;
const SHOT_SIDE = 4.6;
const SHOT_HEIGHT = 0.95;
const FOCUS_HEIGHT = 0.85;
const WINDOW_HEIGHT = 1.1;
const SUBJECT_ACROSS = 0.35;

function smoothstep(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function shotSide(driverClear: number, passengerClear: number): ShotSide {
  return driverClear >= CLEAR_ENOUGH || driverClear >= passengerClear ? 1 : -1;
}

const origin = (): ShotPoint => ({ x: 0, y: 0, z: 0 });

export function carFraming(
  centre: ShotPoint,
  heading: number,
  side: ShotSide,
  out: CarFraming = { position: origin(), focus: origin(), window: origin() },
): CarFraming {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const local = (target: ShotPoint, ahead: number, sideway: number, up: number) =>
    Object.assign(target, {
      x: centre.x + ahead * cos + sideway * sin,
      y: centre.y + ahead * sin - sideway * cos,
      z: centre.z + up,
    });
  local(out.position, SHOT_AHEAD, SHOT_SIDE * side, SHOT_HEIGHT);
  local(out.focus, 0, 0, FOCUS_HEIGHT);
  local(out.window, 0, WINDOW_OUT * side, WINDOW_HEIGHT);
  return out;
}

export function framedAim(
  camera: ShotPoint,
  focus: ShotPoint,
  aspect: number,
  out: ShotPoint = origin(),
): ShotPoint {
  const dx = focus.x - camera.x;
  const dy = focus.y - camera.y;
  const halfWidth = Math.tan(((SHOT_FOV / 2) * Math.PI) / 180) * aspect;
  const turn = Math.atan((1 - 2 * SUBJECT_ACROSS) * halfWidth);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return Object.assign(out, {
    x: camera.x + dx * cos + dy * sin,
    y: camera.y - dx * sin + dy * cos,
    z: focus.z,
  });
}

export function glideFrame(
  elapsed: number,
  reducedMotion: boolean,
  stopped: boolean,
  out: GlideFrame = { blend: 0, arrived: false },
): GlideFrame {
  if (reducedMotion) return Object.assign(out, { blend: 1, arrived: true });
  const landed = elapsed >= GLIDE_SECONDS;
  return Object.assign(out, {
    blend: smoothstep(elapsed / GLIDE_SECONDS),
    arrived: landed && stopped,
  });
}

export function glideVia(
  from: ShotPoint,
  to: ShotPoint,
  window: ShotPoint,
  inside: boolean,
  heading: number,
  side: ShotSide,
  out: ShotPoint = origin(),
): ShotPoint {
  if (inside) return window;
  const sideX = Math.sin(heading) * side;
  const sideY = -Math.cos(heading) * side;
  return Object.assign(out, {
    x: (from.x + to.x) / 2 + sideX * SWEEP_OUT,
    y: (from.y + to.y) / 2 + sideY * SWEEP_OUT,
    z: Math.min(from.z, to.z) + 0.4,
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
