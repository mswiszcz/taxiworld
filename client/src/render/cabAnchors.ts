import { Vector3, type Object3D } from "three";
import type { CarId } from "@taxiworld/shared";
import { modelNode } from "./models/library.ts";

export type Pair = readonly [left: Vector3, right: Vector3];

export interface CabAnchors {
  exhaust: Pair;
  tail: Pair;
  wheel: Pair;
}

const COINCIDENT = 1e-4;

const STAND_IN_ANCHORS: CabAnchors = {
  exhaust: [new Vector3(-2.02, 0.35, -0.4), new Vector3(-2.02, 0.35, 0.4)],
  tail: [new Vector3(-2, 0.7, -0.65), new Vector3(-2, 0.7, 0.65)],
  wheel: [new Vector3(-1.25, 0, -0.8), new Vector3(-1.25, 0, 0.8)],
};

export const DOUBLE_DECKER_ANCHORS: CabAnchors = {
  exhaust: [new Vector3(-4.62, 0.38, -0.55), new Vector3(-4.62, 0.38, 0.55)],
  tail: [new Vector3(-4.62, 0.75, -0.95), new Vector3(-4.62, 0.75, 0.95)],
  wheel: [new Vector3(-1.68, 0, -0.91), new Vector3(-1.68, 0, 0.91)],
};

const known = new Map<CarId, Map<number, CabAnchors>>();

function exhaustNodes(variant: number): readonly [string, string] {
  return [`fx_exhaust_${variant}_l`, `fx_exhaust_${variant}_r`];
}

function pairOf(model: Object3D, [left, right]: readonly [string, string]): Pair | undefined {
  const nodes = [left, right].map((name) => model.getObjectByName(name));
  if (!nodes[0] || !nodes[1]) return undefined;
  return [
    new Vector3().setFromMatrixPosition(nodes[0].matrixWorld),
    new Vector3().setFromMatrixPosition(nodes[1].matrixWorld),
  ];
}

export function readAnchors(model: Object3D, exhaustVariant: number): CabAnchors | undefined {
  model.updateMatrixWorld(true);
  const exhaust = pairOf(model, exhaustNodes(exhaustVariant));
  const tail = pairOf(model, ["fx_tail_l", "fx_tail_r"]);
  const wheel = pairOf(model, ["fx_wheel_rl", "fx_wheel_rr"]);
  return exhaust && tail && wheel ? { exhaust, tail, wheel } : undefined;
}

export function singleExhaust({ exhaust }: CabAnchors): boolean {
  return exhaust[0].distanceToSquared(exhaust[1]) < COINCIDENT;
}

export function cabAnchors(carId: CarId, exhaustVariant: number): CabAnchors {
  const cached = known.get(carId)?.get(exhaustVariant);
  if (cached) return cached;
  const model = modelNode(carId, carId);
  if (!model) return STAND_IN_ANCHORS;
  const anchors = readAnchors(model, exhaustVariant) ?? STAND_IN_ANCHORS;
  const variants = known.get(carId) ?? new Map<number, CabAnchors>();
  variants.set(exhaustVariant, anchors);
  known.set(carId, variants);
  return anchors;
}
