import { Box3, Vector3, type Object3D } from "three";
import type { CarId } from "@taxiworld/shared";
import { cabBox } from "./cabSize.ts";
import { modelNode } from "./models/library.ts";

export type Pair = readonly [left: Vector3, right: Vector3];

export interface CabAnchors {
  exhaust: Pair;
  tail: Pair;
  wheel: Pair;
}

const EXHAUST_CLEARANCE = 0.02;
const EXHAUST_ABOVE_UNDERSIDE = 0.08;
const EXHAUST_HALF_SHARE = 0.4;
const TAIL_HEIGHT_SHARE = 0.38;
const TAIL_HALF_SHARE = 0.7;
const AXLE_BEHIND_REAR_SHARE = 0.19;
const TRACK_INSET = 0.14;
const RUNNING_GEAR = /^(wheel|steer)_/;
const STAND_IN = new Box3(new Vector3(-2, 0.3, -0.95), new Vector3(2, 1.4, 0.95));

const NODES = {
  exhaust: ["fx_exhaust_l", "fx_exhaust_r"],
  tail: ["fx_tail_l", "fx_tail_r"],
  wheel: ["fx_wheel_rl", "fx_wheel_rr"],
} as const;
const REAR_WHEELS = ["wheel_rl", "wheel_rr"] as const;

const known = new Map<CarId, CabAnchors>();

function pair(x: number, y: number, z: number): Pair {
  return [new Vector3(x, y, -z), new Vector3(x, y, z)];
}

export function deriveAnchors(body: Box3, rearWheels: Pair | undefined): CabAnchors {
  const halfWidth = (body.max.z - body.min.z) / 2;
  const length = body.max.x - body.min.x;
  const height = body.max.y - body.min.y;
  const exhaust = pair(
    body.min.x - EXHAUST_CLEARANCE,
    body.min.y + EXHAUST_ABOVE_UNDERSIDE,
    halfWidth * EXHAUST_HALF_SHARE,
  );
  const tail = pair(
    body.min.x,
    body.min.y + height * TAIL_HEIGHT_SHARE,
    halfWidth * TAIL_HALF_SHARE,
  );
  const wheel = rearWheels
    ? ([
        new Vector3(rearWheels[0].x, 0, rearWheels[0].z),
        new Vector3(rearWheels[1].x, 0, rearWheels[1].z),
      ] as const)
    : pair(body.min.x + length * AXLE_BEHIND_REAR_SHARE, 0, halfWidth - TRACK_INSET);
  return { exhaust, tail, wheel };
}

const STAND_IN_ANCHORS = deriveAnchors(STAND_IN, undefined);

function positionOf(node: Object3D | undefined): Vector3 | undefined {
  return node && new Vector3().setFromMatrixPosition(node.matrixWorld);
}

function rearWheels(model: Object3D): Pair | undefined {
  const [left, right] = REAR_WHEELS.map((name) => positionOf(model.getObjectByName(name)));
  return left && right ? [left, right] : undefined;
}

function onBody(node: Object3D): boolean {
  for (let at: Object3D | null = node; at; at = at.parent) {
    if (RUNNING_GEAR.test(at.name)) return false;
  }
  return true;
}

export function readAnchors(model: Object3D): CabAnchors {
  model.updateMatrixWorld(true);
  const derived = deriveAnchors(cabBox(model, onBody), rearWheels(model));
  const pick = (names: readonly [string, string], fallback: Pair): Pair => [
    positionOf(model.getObjectByName(names[0])) ?? fallback[0],
    positionOf(model.getObjectByName(names[1])) ?? fallback[1],
  ];
  return {
    exhaust: pick(NODES.exhaust, derived.exhaust),
    tail: pick(NODES.tail, derived.tail),
    wheel: pick(NODES.wheel, derived.wheel),
  };
}

export function cabAnchors(carId: CarId): CabAnchors {
  const cached = known.get(carId);
  if (cached) return cached;
  const model = modelNode(carId, carId);
  if (!model) return STAND_IN_ANCHORS;
  const anchors = readAnchors(model);
  known.set(carId, anchors);
  return anchors;
}
