import type { Object3D, Texture } from "three";
import { loadModel } from "./assets.ts";
import { loadPackAtlas } from "./packAtlas.ts";
import type { QualityProfile } from "./quality.ts";
import { ROOM } from "./showroomShots.ts";

export const GARAGE_ITEMS = {
  car_lift: [3.87, 1.99],
  parts_rack: [2.64, 0.69],
  tyre_stand: [1.14, 0.76],
  tool_board: [2, 0.07],
  tool_chest: [0.63, 0.5],
  wheel_balancer: [1.29, 0.69],
  tyre_changer: [0.84, 0.52],
  work_bench: [1.5, 0.98],
  storage_rack: [2.85, 1],
  pallet_stack: [1.2, 1],
} as const satisfies Record<string, readonly [number, number]>;
export type GarageItem = keyof typeof GARAGE_ITEMS;
export type GarageWall = "back" | "front" | "east" | "west";

export interface SetPiece {
  item: GarageItem;
  wall: GarageWall;
  along: number;
  lift?: number;
}

export interface Placement {
  item: GarageItem;
  x: number;
  y: number;
  z: number;
  turn: number;
  halfX: number;
  halfZ: number;
}

export const CLEAR_RADIUS = 10;
const STANDOFF = 0.35;

export const GARAGE_LAYOUT: readonly SetPiece[] = [
  { item: "parts_rack", wall: "back", along: -4.9 },
  { item: "tyre_stand", wall: "back", along: 3.9 },
  { item: "wheel_balancer", wall: "back", along: 8.3 },
  { item: "pallet_stack", wall: "back", along: -9.3 },
  { item: "work_bench", wall: "front", along: -3.9 },
  { item: "tool_board", wall: "front", along: -3.9, lift: 1.15 },
  { item: "tool_chest", wall: "front", along: -2.6 },
  { item: "tyre_changer", wall: "front", along: 4.9 },
  { item: "car_lift", wall: "east", along: 1.5 },
  { item: "storage_rack", wall: "east", along: -2.9 },
  { item: "pallet_stack", wall: "east", along: 9.7 },
  { item: "car_lift", wall: "west", along: 7.3 },
];

const WALLS: Record<GarageWall, { normal: [number, number]; turn: number }> = {
  back: { normal: [0, 1], turn: 0 },
  front: { normal: [0, -1], turn: Math.PI },
  east: { normal: [-1, 0], turn: -Math.PI / 2 },
  west: { normal: [1, 0], turn: Math.PI / 2 },
};

export function placeSet(layout: readonly SetPiece[]): Placement[] {
  return layout.map(({ item, wall, along, lift = 0 }) => {
    const [width, depth] = GARAGE_ITEMS[item];
    const { normal, turn } = WALLS[wall];
    const inset = STANDOFF + depth / 2;
    const acrossX = normal[0] !== 0;
    return {
      item,
      x: acrossX ? -normal[0] * (ROOM.halfLength - inset) : along,
      y: lift,
      z: acrossX ? along : -normal[1] * (ROOM.halfWidth - inset),
      turn,
      halfX: (acrossX ? depth : width) / 2,
      halfZ: (acrossX ? width : depth) / 2,
    };
  });
}

export function clearOfCar({ x, z, halfX, halfZ }: Placement, radius = CLEAR_RADIUS): boolean {
  const nearX = Math.max(0, Math.abs(x) - halfX);
  const nearZ = Math.max(0, Math.abs(z) - halfZ);
  return Math.hypot(nearX, nearZ) >= radius;
}

export interface GarageSet {
  model: Object3D;
  atlas: Texture;
}

export async function loadGarageSet(
  quality: Pick<QualityProfile, "packAtlas" | "anisotropy">,
): Promise<GarageSet> {
  const [model, atlas] = await Promise.all([
    loadModel("garage_set"),
    loadPackAtlas("props", quality),
  ]);
  return { model, atlas };
}
