import { ConeGeometry, Group, RingGeometry, Vector3, type BufferGeometry } from "three";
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

export const PEDESTRIAN_VARIANTS = 6;
const SHOULDER_HEIGHT = 1.36;
const SHOULDER_WIDTH = 0.29;

export interface PedestrianParts {
  body: BufferGeometry;
  armLeft: BufferGeometry;
  armRight: BufferGeometry;
  whole: BufferGeometry;
  shoulderLeft: Vector3;
  shoulderRight: Vector3;
}

function shoulder(arm: ReturnType<typeof modelNode>, side: number): Vector3 {
  return arm?.position.clone() ?? new Vector3(0, SHOULDER_HEIGHT, -side * SHOULDER_WIDTH);
}

export function pedestrianParts(variant: number): PedestrianParts {
  const name = `ped${variant % PEDESTRIAN_VARIANTS}`;
  const root = modelNode("pedestrians", name);
  const armLeft = modelNode("pedestrians", `${name}_arm_l`);
  const armRight = modelNode("pedestrians", `${name}_arm_r`);
  return {
    body: bakeTinted(modelNode("pedestrians", `${name}_body`) ?? new Group()),
    armLeft: bakeTinted(armLeft ?? new Group()),
    armRight: bakeTinted(armRight ?? new Group()),
    whole: bakeTinted(root ?? new Group()),
    shoulderLeft: shoulder(armLeft, 1),
    shoulderRight: shoulder(armRight, -1),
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
