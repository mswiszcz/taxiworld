import {
  Box3,
  BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from "three";
import { isTrafficBus } from "@taxiworld/shared";
import type { Footprint } from "../contactShadows.ts";
import { DEFAULT_AXLES, type Axles } from "../groundTilt.ts";
import { carLamps, type CarLamp } from "../lampHalos.ts";
import { CAB_INTERIOR } from "./cabin.ts";
import { modelNode } from "./library.ts";
import { bakeTinted } from "./tint.ts";

export const TRAFFIC_VARIANTS = [
  "sedan",
  "hatchback",
  "van",
  "estate",
  "compact",
  "blackcab",
  "bus",
] as const;
export type TrafficVariant = (typeof TRAFFIC_VARIANTS)[number];

export type TrafficFile = "traffic" | "traffic_pack";

const CARS: readonly TrafficVariant[] = TRAFFIC_VARIANTS.slice(0, 5);
const PALETTE = ["#e2231a", "#2f6fe0", "#f2f2f2", "#19b5a5", "#8a4fd8", "#ff8a00"];
const BLACK_CAB = "#1b1b1f";
const BLACK_CAB_EVERY = 7;
const AXLE_SPREAD = 0.32;
const TRACK_SPREAD = 0.4;
const CORNERS = ["fl", "fr", "rl", "rr"] as const;
const WHEEL_SOURCE: Record<TrafficFile, TrafficVariant> = {
  traffic: "blackcab",
  traffic_pack: "sedan",
};
type Corner = (typeof CORNERS)[number];

export interface WheelSpot {
  x: number;
  y: number;
  z: number;
  radius: number;
  width: number;
  front: boolean;
  right: boolean;
}

export interface WheelSet {
  spots: readonly WheelSpot[];
  radius: number;
  wheelbase: number;
}

interface WheelBox {
  center: Vector3;
  radius: number;
  width: number;
}

export interface TrafficLook {
  variant: TrafficVariant;
  color: string;
}

export function trafficLook(id: number): TrafficLook {
  if (isTrafficBus(id)) return { variant: "bus", color: "#ffffff" };
  if (id % BLACK_CAB_EVERY === 2) return { variant: "blackcab", color: BLACK_CAB };
  return {
    variant: CARS[id % CARS.length]!,
    color: PALETTE[Math.floor(id / CARS.length) % PALETTE.length]!,
  };
}

export function trafficFile(variant: TrafficVariant): TrafficFile {
  return CARS.includes(variant) ? "traffic_pack" : "traffic";
}

function trafficNode(variant: TrafficVariant): Object3D | undefined {
  return modelNode(trafficFile(variant), variant);
}

const cachedTraffic = new WeakMap<Object3D, BufferGeometry>();

export function trafficGeometry(variant: TrafficVariant): BufferGeometry {
  const node = trafficNode(variant);
  if (!node) {
    return bakeTinted(new Group(), (name) => (name === "interior" ? CAB_INTERIOR : undefined));
  }
  let proto = cachedTraffic.get(node);
  if (!proto) {
    proto = bakeTinted(node, (name) => (name === "interior" ? CAB_INTERIOR : undefined));
    cachedTraffic.set(node, proto);
  }
  return proto.clone();
}

export function warmTrafficGeometries(): void {
  for (const variant of TRAFFIC_VARIANTS) {
    const node = trafficNode(variant);
    if (node && !cachedTraffic.has(node)) {
      cachedTraffic.set(
        node,
        bakeTinted(node, (name) => (name === "interior" ? CAB_INTERIOR : undefined)),
      );
    }
  }
}

export function trafficLamps(variant: TrafficVariant): CarLamp[] {
  return carLamps(trafficNode(variant) ?? new Group());
}

export function trafficAxles({ length, width }: Footprint): Axles {
  if (length <= 0 || width <= 0) return DEFAULT_AXLES;
  const axle = length * AXLE_SPREAD;
  return { front: axle, rear: -axle, halfTrack: width * TRACK_SPREAD };
}

function inCar(car: Object3D, node: Object3D, into: Matrix4): Matrix4 {
  car.updateWorldMatrix(true, true);
  return into.copy(car.matrixWorld).invert().multiply(node.matrixWorld);
}

function wheelBox(car: Object3D, node: Object3D): WheelBox {
  const box = new Box3();
  const part = new Box3();
  const matrix = new Matrix4();
  node.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry as BufferGeometry;
    geometry.computeBoundingBox();
    box.union(part.copy(geometry.boundingBox!).applyMatrix4(inCar(car, object, matrix)));
  });
  const size = box.getSize(new Vector3());
  return {
    center: box.getCenter(new Vector3()),
    radius: Math.max(size.x, size.y) / 2,
    width: size.z,
  };
}

function wheelSpot(car: Object3D, node: Object3D, corner: Corner): WheelSpot | undefined {
  const { center, radius, width } = wheelBox(car, node);
  if (!(radius > 0 && width > 0)) return undefined;
  const { x, y, z } = center;
  return { x, y, z, radius, width, front: corner[0] === "f", right: corner[1] === "r" };
}

export function trafficWheelSet(variant: TrafficVariant): WheelSet {
  const car = trafficNode(variant);
  const spots = CORNERS.flatMap((corner) => {
    const node = car?.getObjectByName(`${variant}_wheel_${corner}`);
    const spot = car && node && wheelSpot(car, node, corner);
    return spot ? [spot] : [];
  });
  if (spots.length !== CORNERS.length) return { spots: [], radius: 0, wheelbase: 0 };
  const axle = (front: boolean) =>
    spots.filter((spot) => spot.front === front).reduce((sum, spot) => sum + spot.x, 0) / 2;
  return {
    spots,
    radius: spots.reduce((sum, spot) => sum + spot.radius, 0) / spots.length,
    wheelbase: axle(true) - axle(false),
  };
}

export function trafficWheelGeometry(file: TrafficFile): BufferGeometry {
  const variant = WHEEL_SOURCE[file];
  const car = trafficNode(variant);
  const node = car?.getObjectByName(`${variant}_wheel_fl`);
  if (!car || !node) return bakeTinted(new Group());
  const { center, radius, width } = wheelBox(car, node);
  const geometry = bakeTinted(node)
    .applyMatrix4(inCar(car, node, new Matrix4()))
    .translate(-center.x, -center.y, -center.z)
    .scale(1 / radius, 1 / radius, 1 / width);
  return geometry.setAttribute(
    "wheel",
    new BufferAttribute(new Float32Array(geometry.getAttribute("position").count), 1),
  );
}
