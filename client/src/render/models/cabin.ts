import {
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { SEATED_HEIGHT, SEATED_HIP, SEATED_SHOULDER } from "../crowd.ts";
import { box, paint } from "./parts.ts";

const HEAD_ROOM = 0.2;
const HEAD_CLEARANCE = 0.1;
const SHOULDER_SHOWN = 0.04;
const ROOF_BAND = 0.06;
const SEAT_BACK = [0.32, 0.18] as const;
const CUSHION = 0.06;
const CUSHION_DEPTH = 0.43;
const CUSHION_WIDTH = 0.42;
const HEADREST = { depth: 0.12, height: 0.14, width: 0.24 } as const;
const BENCH = { back: 0.28, front: 0.3, depth: 0.16, inset: 0.08, gap: 0.02 } as const;
const HEADLINER = { drop: 0.06, thickness: 0.03 } as const;
const RIDER_HALF_WIDTH = 0.24;

export const CAB_INTERIOR = new MeshStandardMaterial({
  name: "cab_interior",
  color: "#3f4452",
  emissive: "#1a1e2a",
  emissiveIntensity: 0.28,
  roughness: 0.85,
  flatShading: true,
  side: DoubleSide,
});
const SEAT_LEATHER = paint("#8a5a3c", 0.8);
const HEADREST_LEATHER = paint("#6e4a33", 0.8);
const HEADLINER_CLOTH = new MeshStandardMaterial({
  color: "#cfc7b6",
  emissive: "#cfc7b6",
  emissiveIntensity: 0.35,
  roughness: 0.95,
  flatShading: true,
});

export interface Roof {
  height: number;
  front: number;
  halfWidth: number;
}

export interface CabinLayout {
  seat: Vector3;
  belt: number;
  rear: number;
  halfWidth: number;
  backTop: number;
  roof: Roof | undefined;
}

export function cabinLayout(model: Object3D): CabinLayout | undefined {
  const seatNode = model.getObjectByName("driver_seat");
  if (!seatNode) return undefined;
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const seat = seatNode.getWorldPosition(new Vector3()).applyMatrix4(toModel);
  const glass = points(model, "glass", toModel);
  const interior = points(model, "interior", toModel);
  if (glass.length === 0 || interior.length === 0) return undefined;
  const height = Math.max(...glass.map((p) => p.y));
  const top = glass.filter((p) => p.y > height - ROOF_BAND);
  const behind = top.filter((p) => p.x < seat.x).map((p) => p.x);
  const ahead = top.filter((p) => p.x > seat.x).map((p) => p.x);
  const open = behind.length === 0;
  if (!open && ahead.length === 0) return undefined;
  return {
    seat,
    belt: Math.min(...glass.map((p) => p.y)),
    rear: open ? Math.min(...interior.map((p) => p.x)) : Math.min(...behind),
    halfWidth: Math.max(...interior.map((p) => Math.abs(p.z))),
    backTop: Math.max(...interior.map((p) => p.y)),
    roof: open
      ? undefined
      : {
          height,
          front: Math.max(...ahead),
          halfWidth: Math.max(...top.map((p) => Math.abs(p.z))),
        },
  };
}

export function passengerSpot({ rear, roof, seat }: CabinLayout): Vector3 {
  const y = roof ? roof.height - HEAD_CLEARANCE - SEATED_HEIGHT : seat.y - SEATED_HIP;
  return new Vector3(rear + HEAD_ROOM, y, -seat.z);
}

export function riderSpots(layout: CabinLayout): Vector3[] {
  const spot = passengerSpot(layout);
  const kerbside = Math.sign(spot.z) || -1;
  const room =
    Math.min(layout.halfWidth - BENCH.inset, layout.roof?.halfWidth ?? Infinity) - RIDER_HALF_WIDTH;
  const reach = Math.max(Math.abs(spot.z), room);
  return [kerbside, -kerbside, 0].map((side) => spot.clone().setZ(side * reach));
}

export function furnishCabin(model: Object3D, layout: CabinLayout): Group[] {
  const authored = Boolean(model.getObjectByName("authored_interior"));
  if (!authored) {
    const { seat, halfWidth, backTop, roof, rear } = layout;
    const back = seat.x - SEAT_BACK[0];
    for (const side of [seat.z, -seat.z]) {
      model.add(
        box([HEADREST.depth, HEADREST.height, HEADREST.width], HEADREST_LEATHER, [
          back + (SEAT_BACK[0] - SEAT_BACK[1]) / 2,
          backTop + HEADREST.height / 2,
          side,
        ]),
        box([CUSHION_DEPTH, CUSHION, CUSHION_WIDTH], SEAT_LEATHER, [
          seat.x - SEAT_BACK[1] + CUSHION_DEPTH / 2,
          seat.y - CUSHION / 2,
          side,
        ]),
      );
    }
    const spot = passengerSpot(layout);
    const width = 2 * (halfWidth - BENCH.inset);
    const benchBack = spot.x - BENCH.back;
    const benchFront = Math.min(spot.x + BENCH.front, back - BENCH.gap);
    const benchTop = spot.y + SEATED_SHOULDER - SHOULDER_SHOWN;
    model.add(
      box([BENCH.depth, benchTop - seat.y, width], SEAT_LEATHER, [
        benchBack + BENCH.depth / 2,
        (benchTop + seat.y) / 2,
        0,
      ]),
      box([benchFront - benchBack - BENCH.depth, CUSHION, width], SEAT_LEATHER, [
        (benchBack + BENCH.depth + benchFront) / 2,
        seat.y - CUSHION / 2,
        0,
      ]),
    );
    if (roof) {
      model.add(
        box([roof.front - rear, HEADLINER.thickness, 2 * roof.halfWidth], HEADLINER_CLOTH, [
          (roof.front + rear) / 2,
          roof.height - HEADLINER.drop,
          0,
        ]),
      );
    }
  }
  const bench = new Group();
  bench.name = "passenger_seat";
  model.add(bench);
  return riderSpots(layout).map((at) => {
    const seat = new Group();
    seat.name = "rider_seat";
    seat.position.copy(at);
    bench.add(seat);
    return seat;
  });
}

function points(model: Object3D, material: string, toModel: Matrix4): Vector3[] {
  const found: Vector3[] = [];
  const matrix = new Matrix4();
  model.traverse((object) => {
    if (!(object instanceof Mesh) || (object.material as Material).name !== material) return;
    matrix.multiplyMatrices(toModel, object.matrixWorld);
    const position = (object.geometry as BufferGeometry).getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      found.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
    }
  });
  return found;
}
