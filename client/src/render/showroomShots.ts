import {
  Box3,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import type { GarageFocus } from "../game/garageFocus.ts";
import type { CabBounds } from "./cabSize.ts";

export interface PreviewShot {
  eye: Vector3;
  target: Vector3;
}

export interface SafeArea {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface CabMarks extends CabBounds {
  wheel: Box3;
  plate: Box3;
  sign: Box3;
  seat: Vector3;
}

export interface Orbit {
  target: Vector3;
  yaw: number;
  pitch: number;
  distance: number;
}

export const FULL_VIEW: Readonly<SafeArea> = { left: 0, right: 0, top: 0, bottom: 0 };
export const ROOM = { halfLength: 13, halfWidth: 11, height: 6 } as const;
const ROOM_MARGIN = 0.4;
export const PITCH_LIMITS = { min: 0.03, max: 1.3 } as const;
export const ZOOM_LIMITS = { min: 0.6, max: 1.6 } as const;

const SHOWROOM_FOV = 40;
const FREE_SPAN = { across: 36, down: 30 } as const;
const FRAME_MARGIN = 0.02;
const NEAR = 0.1;
const FAR = 100;
const FIT_STEPS = 32;
const FIGURE_RADIUS = 0.35;
const FIGURE_HEIGHT = 1.9;
const FIGURE_STEP_OUT = 0.45;
const END_REACH = 0.35;
const CONTEXT = {
  wheel: new Vector3(0.3, 0.15, 0.02),
  roof: new Vector3(0.2, 0.05, 0.2),
  plate: new Vector3(0.02, 0.3, 0.35),
} as const;

export const FIGURE_FACING = -0.72;

const VIEWS: Record<GarageFocus, { yaw: number; pitch: number }> = {
  whole: { yaw: 0.72, pitch: 0.17 },
  front: { yaw: 0.38, pitch: 0.24 },
  rear: { yaw: Math.PI + 0.62, pitch: 0.24 },
  side: { yaw: -Math.PI / 2 + 0.35, pitch: 0.16 },
  wheel: { yaw: -1.15, pitch: 0.1 },
  roof: { yaw: 0.55, pitch: 0.75 },
  plate: { yaw: Math.PI + 0.3, pitch: 0.14 },
  underglow: { yaw: 0.82, pitch: 0.07 },
  hood: { yaw: 0.42, pitch: 0.46 },
  persona: { yaw: 0.86, pitch: 0.1 },
  personaHead: { yaw: 0.9, pitch: 0.08 },
  personaTop: { yaw: 0.88, pitch: 0.08 },
  personaBottom: { yaw: 0.9, pitch: 0.1 },
  personaShoes: { yaw: 1.07, pitch: 0.2 },
};

function boxPoints({ min, max }: Box3): Vector3[] {
  return Array.from(
    { length: 8 },
    (_, corner) =>
      new Vector3(
        corner & 1 ? max.x : min.x,
        corner & 2 ? max.y : min.y,
        corner & 4 ? max.z : min.z,
      ),
  );
}

export function cabBox({ halfLength, halfWidth, height }: CabBounds): Box3 {
  return new Box3(
    new Vector3(-halfLength, 0, -halfWidth),
    new Vector3(halfLength, height, halfWidth),
  );
}

function endFace(cab: CabBounds, side: 1 | -1): Box3 {
  const box = cabBox(cab);
  box.min.x = box.max.x = side * cab.halfLength;
  return box;
}

function endThird(cab: CabBounds, side: 1 | -1): Box3 {
  return endFace(cab, side).expandByPoint(new Vector3(side * cab.halfLength * END_REACH, 0, 0));
}

export function showroomFigureSpot({ halfLength, halfWidth, seat }: CabMarks): Vector3 {
  const along = MathUtils.clamp(seat.x, -halfLength, halfLength);
  return new Vector3(along, 0, halfWidth + FIGURE_STEP_OUT);
}

function figureBox(cab: CabMarks): Box3 {
  return figureSlice(cab, 0, FIGURE_HEIGHT, FIGURE_RADIUS);
}

function figureSlice(cab: CabMarks, minY: number, maxY: number, radius: number): Box3 {
  const spot = showroomFigureSpot(cab);
  return new Box3(
    spot.clone().add(new Vector3(-radius, minY, -radius)),
    spot.clone().add(new Vector3(radius, maxY, radius)),
  );
}

function around(part: Box3, cab: CabBounds, context: Vector3): Box3 {
  return part.clone().expandByVector(context.clone().multiplyScalar(cab.halfLength));
}

export function focusSubject(focus: GarageFocus, cab: CabMarks): Box3 {
  switch (focus) {
    case "whole":
    case "side":
    case "underglow":
      return cabBox(cab);
    case "front":
    case "hood":
      return endFace(cab, 1);
    case "rear":
      return endFace(cab, -1);
    case "wheel":
      return around(cab.wheel, cab, CONTEXT.wheel);
    case "roof":
      return around(cab.sign, cab, CONTEXT.roof);
    case "plate":
      return around(cab.plate, cab, CONTEXT.plate);
    case "persona":
      return figureSlice(cab, 0, 1.92, 0.38);
    case "personaHead":
      return figureSlice(cab, 1.24, 1.92, 0.26);
    case "personaTop":
      return figureSlice(cab, 0.76, 1.62, 0.38);
    case "personaBottom":
      return figureSlice(cab, 0.1, 1.08, 0.34);
    case "personaShoes":
      return figureSlice(cab, 0, 0.42, 0.3);
  }
}

function framed(focus: GarageFocus, cab: CabMarks): Vector3[] {
  if (focus === "front" || focus === "hood") return boxPoints(endThird(cab, 1));
  if (focus === "rear") return boxPoints(endThird(cab, -1));
  const subject = boxPoints(focusSubject(focus, cab));
  return focus === "whole" ? [...subject, ...boxPoints(figureBox(cab))] : subject;
}

function materialName(node: Object3D): string {
  return node instanceof Mesh ? (node.material as Material).name : "";
}

function rearPlate(model: Object3D): Box3 {
  const plate = new Box3();
  const point = new Vector3();
  model.traverse((node) => {
    if (!(node instanceof Mesh) || materialName(node) !== "plate") return;
    const position = node.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      if (point.x < 0) plate.expandByPoint(point);
    }
  });
  return plate;
}

function signBox(model: Object3D): Box3 {
  const sign = new Box3();
  model.traverse((node) => {
    if (materialName(node).startsWith("sign")) sign.expandByObject(node);
  });
  return sign;
}

function standInWheel({ halfLength, halfWidth }: CabBounds): Box3 {
  return new Box3(
    new Vector3(halfLength * 0.55 - 0.4, 0, -halfWidth),
    new Vector3(halfLength * 0.55 + 0.4, 0.8, 0.35 - halfWidth),
  );
}

function standInPlate({ halfLength }: CabBounds): Box3 {
  return new Box3(new Vector3(-halfLength, 0.4, -0.25), new Vector3(-halfLength, 0.65, 0.25));
}

function standInSign({ height }: CabBounds): Box3 {
  return new Box3(new Vector3(-0.2, height - 0.3, -0.45), new Vector3(0.2, height, 0.45));
}

function standInSeat({ halfLength, halfWidth }: CabBounds): Vector3 {
  return new Vector3(halfLength * 0.12, 0, halfWidth * 0.4);
}

export function markCab(model: Object3D, cab: CabBounds): CabMarks {
  model.updateMatrixWorld(true);
  const wheelNode = model.getObjectByName("wheel_fl");
  const wheel = wheelNode ? new Box3().setFromObject(wheelNode) : new Box3();
  const plate = rearPlate(model);
  const sign = signBox(model);
  const seatNode = model.getObjectByName("driver_seat");
  const seat = seatNode ? seatNode.getWorldPosition(new Vector3()) : standInSeat(cab);
  return {
    height: cab.height,
    halfWidth: cab.halfWidth,
    halfLength: cab.halfLength,
    wheel: wheel.isEmpty() ? standInWheel(cab) : wheel,
    plate: plate.isEmpty() ? standInPlate(cab) : plate,
    sign: sign.isEmpty() ? standInSign(cab) : sign,
    seat,
  };
}

function showroomFov(aspect: number, safe: Readonly<SafeArea>): number {
  const tangent = (degrees: number) => Math.tan(MathUtils.degToRad(degrees / 2));
  const across = tangent(FREE_SPAN.across) / (aspect * (1 - safe.left - safe.right));
  const down = tangent(FREE_SPAN.down) / (1 - safe.top - safe.bottom);
  return Math.max(SHOWROOM_FOV, MathUtils.radToDeg(2 * Math.atan(Math.max(across, down))));
}

export function showroomLens(
  camera: PerspectiveCamera,
  aspect: number,
  safe: Readonly<SafeArea>,
): void {
  const centreX = safe.left + (1 - safe.left - safe.right) / 2;
  const centreY = safe.top + (1 - safe.top - safe.bottom) / 2;
  camera.fov = showroomFov(aspect, safe);
  camera.setViewOffset(aspect, 1, (0.5 - centreX) * aspect, 0.5 - centreY, aspect, 1);
  camera.updateProjectionMatrix();
}

export function insideSafeArea(
  camera: PerspectiveCamera,
  points: readonly Vector3[],
  safe: Readonly<SafeArea>,
  margin = 0,
): boolean {
  camera.updateMatrixWorld();
  const view = new Vector3();
  for (const point of points) {
    view.copy(point).applyMatrix4(camera.matrixWorldInverse);
    if (view.z > -camera.near) return false;
    view.applyMatrix4(camera.projectionMatrix);
    if (view.x < 2 * safe.left - 1 + margin || view.x > 1 - 2 * safe.right - margin) return false;
    if (view.y < 2 * safe.bottom - 1 + margin || view.y > 1 - 2 * safe.top - margin) return false;
  }
  return true;
}

export function eyeOf({ target, yaw, pitch, distance }: Orbit, out = new Vector3()): Vector3 {
  return out
    .set(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw))
    .multiplyScalar(distance)
    .add(target);
}

export function roomReach({ target, yaw, pitch }: Omit<Orbit, "distance">): number {
  const direction = eyeOf({ target: new Vector3(), yaw, pitch, distance: 1 });
  const walls = [
    [direction.x, target.x, ROOM.halfLength],
    [direction.z, target.z, ROOM.halfWidth],
  ] as const;
  let reach = Infinity;
  for (const [along, from, half] of walls) {
    if (Math.abs(along) > 1e-6) reach = Math.min(reach, (Math.sign(along) * half - from) / along);
  }
  if (direction.y > 1e-6) reach = Math.min(reach, (ROOM.height - target.y) / direction.y);
  return reach - ROOM_MARGIN;
}

function place(camera: PerspectiveCamera, orbit: Orbit): void {
  eyeOf(orbit, camera.position);
  camera.lookAt(orbit.target);
}

export function orbitFits(
  orbit: Orbit,
  subject: Box3,
  aspect: number,
  safe: Readonly<SafeArea> = FULL_VIEW,
): boolean {
  const camera = new PerspectiveCamera(SHOWROOM_FOV, aspect, NEAR, FAR);
  showroomLens(camera, aspect, safe);
  place(camera, orbit);
  return insideSafeArea(camera, boxPoints(subject), safe);
}

export function showroomShot(
  focus: GarageFocus,
  cab: CabMarks,
  aspect: number,
  safe: Readonly<SafeArea> = FULL_VIEW,
): PreviewShot {
  const points = framed(focus, cab);
  const target = focusSubject(focus, cab).getCenter(new Vector3());
  const camera = new PerspectiveCamera(SHOWROOM_FOV, aspect, NEAR, FAR);
  showroomLens(camera, aspect, safe);
  const orbit: Orbit = { target, ...VIEWS[focus], distance: 0 };
  let near = Math.max(...points.map((point) => point.distanceTo(target))) + NEAR;
  let far = Math.max(near, roomReach(orbit));
  for (let step = 0; step < FIT_STEPS; step++) {
    orbit.distance = (near + far) / 2;
    place(camera, orbit);
    if (insideSafeArea(camera, points, safe, FRAME_MARGIN)) far = orbit.distance;
    else near = orbit.distance;
  }
  orbit.distance = far;
  return { eye: eyeOf(orbit), target };
}
