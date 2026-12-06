import { BufferAttribute, BufferGeometry, ConeGeometry, Group, RingGeometry, Vector3 } from "three";
import type { CustomerColor } from "@taxiworld/shared";
import { modelNode } from "./library.ts";
import { bakeTinted } from "./tint.ts";

export const CUSTOMER_HEX: Record<CustomerColor, string> = {
  red: "#ff3b30",
  orange: "#ff9500",
  yellow: "#ffd60a",
  lime: "#a3e635",
  green: "#22c55e",
};

export const SHIRT_HEX = [
  "#ff8a00",
  "#3ba3ff",
  "#f29bb4",
  "#3be37a",
  "#ffd23f",
  "#9b6bff",
  "#ff4d4d",
  "#f5f5f5",
  "#19b5a5",
] as const;

export const PEDESTRIAN_VARIANTS = 6;
const SHOULDER_HEIGHT = 1.36;
const SHOULDER_WIDTH = 0.29;
const LEG_TOP = 0.86;
const LEG_OUTER = 0.195;
const LEG_INNER = 0.005;

export interface PedestrianParts {
  body: BufferGeometry;
  armLeft: BufferGeometry;
  armRight: BufferGeometry;
  whole: BufferGeometry;
  leg: BufferGeometry;
  shoulderLeft: Vector3;
  shoulderRight: Vector3;
  hipLeft: Vector3;
  hipRight: Vector3;
}

type Side = -1 | 0 | 1;

function legSide(position: BufferAttribute, first: number): Side {
  let side: Side = 0;
  for (let i = first; i < first + 3; i++) {
    const y = position.getY(i);
    const z = position.getZ(i);
    if (y > LEG_TOP || Math.abs(z) > LEG_OUTER || Math.abs(z) < LEG_INNER) return 0;
    const sign = z < 0 ? -1 : 1;
    if (side !== 0 && side !== sign) return 0;
    side = sign;
  }
  return side;
}

function subset(source: BufferGeometry, triangles: readonly number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const size = attribute.itemSize;
    const array = new Float32Array(triangles.length * 3 * size);
    triangles.forEach((triangle, t) => {
      for (let corner = 0; corner < 3; corner++) {
        for (let k = 0; k < size; k++) {
          array[(t * 3 + corner) * size + k] = attribute.getComponent(triangle * 3 + corner, k);
        }
      }
    });
    geometry.setAttribute(name, new BufferAttribute(array, size));
  }
  return geometry;
}

function splitLegs(body: BufferGeometry): {
  torso: BufferGeometry;
  leg: BufferGeometry;
  hip: Vector3;
} {
  const flat = body.index ? body.toNonIndexed() : body;
  const position = flat.getAttribute("position") as BufferAttribute;
  const torso: number[] = [];
  const left: number[] = [];
  for (let triangle = 0; triangle < position.count / 3; triangle++) {
    const side = legSide(position, triangle * 3);
    if (side === -1) left.push(triangle);
    else if (side === 0) torso.push(triangle);
  }
  const leg = subset(flat, left);
  const hip = new Vector3();
  if (left.length > 0) {
    leg.computeBoundingBox();
    const box = leg.boundingBox!;
    hip.set(0, box.max.y, (box.min.z + box.max.z) / 2);
    leg.translate(-hip.x, -hip.y, -hip.z);
  }
  const result = { torso: subset(flat, torso), leg, hip };
  if (flat !== body) flat.dispose();
  body.dispose();
  return result;
}

function shoulder(arm: ReturnType<typeof modelNode>, side: number): Vector3 {
  return arm?.position.clone() ?? new Vector3(0, SHOULDER_HEIGHT, -side * SHOULDER_WIDTH);
}

function pedestrianName(variant: number): string {
  return `ped${variant % PEDESTRIAN_VARIANTS}`;
}

export function pedestrianFigure(variant: number): BufferGeometry {
  return bakeTinted(modelNode("pedestrians", pedestrianName(variant)) ?? new Group());
}

export function pedestrianParts(variant: number): PedestrianParts {
  const name = pedestrianName(variant);
  const armLeft = modelNode("pedestrians", `${name}_arm_l`);
  const armRight = modelNode("pedestrians", `${name}_arm_r`);
  const { torso, leg, hip } = splitLegs(
    bakeTinted(modelNode("pedestrians", `${name}_body`) ?? new Group()),
  );
  return {
    body: torso,
    armLeft: bakeTinted(armLeft ?? new Group()),
    armRight: bakeTinted(armRight ?? new Group()),
    whole: pedestrianFigure(variant),
    leg,
    shoulderLeft: shoulder(armLeft, 1),
    shoulderRight: shoulder(armRight, -1),
    hipLeft: hip,
    hipRight: new Vector3(hip.x, hip.y, -hip.z),
  };
}

export function customerRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(2.2, 2.8, 32);
  ring.rotateX(-Math.PI / 2);
  return ring;
}

export function customerMarkerGeometry(): BufferGeometry {
  const cone = new ConeGeometry(0.45, 0.9, 4);
  cone.rotateX(Math.PI);
  return cone;
}
