import {
  Box3,
  DoubleSide,
  FrontSide,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import type { MountedView } from "../game/cameraView.ts";

const EYE_ABOVE_SEAT = new Vector3(-0.2, 0.84, 0);
const HOOD_AHEAD_OF_GLASS = 0.25;
const HOOD_ABOVE_BELT = 0.35;
const FALLBACK_LIFT = 0.3;
const WHEEL_RADIUS = 0.17;
const WHEEL_GRIP = 0.025;
const WHEEL_FACE = -0.03;

export interface CabMounts {
  root: Object3D;
  chassis: Object3D;
  hood: Vector3;
  cockpit: Vector3;
  trim: Object3D[];
  glare: Object3D[];
  shell: ShellPanel[];
  wheel: Mesh | undefined;
}

export interface CabTrim {
  view: MountedView | undefined;
  seated: boolean;
}

interface ShellPanel {
  mesh: Mesh;
  outside: Material;
  inside: Material;
}

export function findCabMounts(root: Object3D): CabMounts | undefined {
  const chassis = root.getObjectByName("chassis");
  if (!chassis) return undefined;
  root.updateMatrixWorld(true);
  const toChassis = new Matrix4().copy(chassis.matrixWorld).invert();
  const relative = (object: Object3D) =>
    new Matrix4().multiplyMatrices(toChassis, object.matrixWorld);

  const glass: Mesh[] = [];
  chassis.traverse((object) => {
    if (object instanceof Mesh && (object.material as Material).name === "glass")
      glass.push(object);
  });
  const seat = chassis.getObjectByName("driver_seat");
  const drivers = seat ? [...seat.children] : [];
  const outline = glass.length
    ? glassBounds(glass, relative)
    : new Box3().setFromObject(chassis).applyMatrix4(toChassis);

  const hood = glass.length
    ? new Vector3(outline.max.x + HOOD_AHEAD_OF_GLASS, outline.min.y + HOOD_ABOVE_BELT, 0)
    : new Vector3(outline.max.x * 0.3, outline.max.y + FALLBACK_LIFT, 0);
  const cockpit = seat
    ? EYE_ABOVE_SEAT.clone().applyMatrix4(relative(seat))
    : new Vector3(0, outline.max.y + FALLBACK_LIFT, 0);
  const lights = chassis.getObjectByName("lights");
  return {
    root,
    chassis,
    hood,
    cockpit,
    trim: [...glass, ...drivers],
    glare: lights ? [lights] : [],
    shell: shellOf(chassis, [...drivers, ...passengers(chassis)]),
    wheel: rimFor(chassis.getObjectByName("steering_wheel")),
  };
}

export function trimCab(mounts: CabMounts, { view, seated }: CabTrim): void {
  const inside = seated && view === "cockpit";
  for (const lamp of mounts.glare) lamp.visible = !view;
  for (const part of mounts.trim) part.visible = !inside;
  for (const panel of mounts.shell) panel.mesh.material = inside ? panel.inside : panel.outside;
  if (mounts.wheel) mounts.wheel.visible = inside;
}

export function releaseCab(mounts: CabMounts): void {
  trimCab(mounts, { view: undefined, seated: false });
  for (const inside of new Set(mounts.shell.map((panel) => panel.inside))) inside.dispose();
  if (mounts.wheel) {
    mounts.wheel.removeFromParent();
    mounts.wheel.geometry.dispose();
    (mounts.wheel.material as Material).dispose();
  }
}

function passengers(chassis: Object3D): Object3D[] {
  const seat = chassis.getObjectByName("passenger_seat");
  return seat ? [seat] : [];
}

function rimFor(steering: Object3D | undefined): Mesh | undefined {
  if (!steering) return undefined;
  const rim = new Mesh(
    new TorusGeometry(WHEEL_RADIUS, WHEEL_GRIP, 6, 24),
    new MeshStandardMaterial({ color: "#1b1b1f", roughness: 0.6 }),
  );
  rim.rotation.y = Math.PI / 2;
  rim.position.x = WHEEL_FACE;
  rim.visible = false;
  steering.add(rim);
  return rim;
}

function shellOf(chassis: Object3D, riders: Object3D[]): ShellPanel[] {
  const skip = new Set<Object3D>(riders);
  const insides = new Map<Material, Material>();
  const panels: ShellPanel[] = [];
  const visit = (object: Object3D) => {
    if (skip.has(object)) return;
    if (object instanceof Mesh && !Array.isArray(object.material)) {
      const outside = object.material as Material;
      if (outside.side === FrontSide && outside.name !== "glass") {
        let inside = insides.get(outside);
        if (!inside) {
          inside = outside.clone();
          inside.side = DoubleSide;
          insides.set(outside, inside);
        }
        panels.push({ mesh: object, outside, inside });
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(chassis);
  return panels;
}

function glassBounds(glass: Mesh[], relative: (object: Object3D) => Matrix4): Box3 {
  const bounds = new Box3();
  const piece = new Box3();
  for (const mesh of glass) {
    mesh.geometry.computeBoundingBox();
    piece.copy(mesh.geometry.boundingBox!).applyMatrix4(relative(mesh));
    bounds.union(piece);
  }
  return bounds;
}
