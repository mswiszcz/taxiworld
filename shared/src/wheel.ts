import type { ItemId } from "./constants.ts";
import type { CosmeticId } from "./cosmetics.ts";
import type { CarId } from "./roster.ts";
import type { ShopState } from "./shopApi.ts";

export const WHEEL_MAX_AD_SPINS = 3;

export type WheelSlice =
  | { id: string; label: string; kind: "coins"; amount: number; weight: number }
  | { id: string; label: string; kind: "cosmetic"; fallbackCoins: number; weight: number }
  | { id: string; label: string; kind: "boost"; shifts: number; weight: number };

export const WHEEL_SLICES: readonly WheelSlice[] = [
  { id: "coins-25", label: "25 Coins", kind: "coins", amount: 25, weight: 22 },
  { id: "coins-40", label: "40 Coins", kind: "coins", amount: 40, weight: 22 },
  { id: "coins-60", label: "60 Coins", kind: "coins", amount: 60, weight: 18 },
  { id: "coins-100", label: "100 Coins", kind: "coins", amount: 100, weight: 12 },
  { id: "coins-150", label: "150 Coins", kind: "coins", amount: 150, weight: 6 },
  { id: "coins-250", label: "250 Jackpot!", kind: "coins", amount: 250, weight: 2 },
  { id: "cosmetic", label: "Mystery Item", kind: "cosmetic", fallbackCoins: 120, weight: 10 },
  { id: "boost", label: "2× Coins (1 Shift)", kind: "boost", shifts: 1, weight: 8 },
];

export function pickWheelSlice(roll: number): { index: number; slice: WheelSlice } {
  const clamped = Number.isFinite(roll) && roll >= 0 && roll < 1 ? roll : 0;
  const total = WHEEL_SLICES.reduce((sum, slice) => sum + slice.weight, 0);
  let cumulative = 0;
  for (let index = 0; index < WHEEL_SLICES.length; index++) {
    const slice = WHEEL_SLICES[index]!;
    cumulative += slice.weight;
    if (clamped * total < cumulative) return { index, slice };
  }
  return { index: 0, slice: WHEEL_SLICES[0]! };
}

export type WheelSpinMode = "free" | "ad";

export interface WheelState {
  freeAvailable: boolean;
  adSpinsLeft: number;
  maxAdSpins: number;
  slices: readonly WheelSlice[];
}

export type WheelReward =
  | { kind: "coins"; amount: number; label: string }
  | { kind: "cosmetic"; item: CosmeticId; name: string }
  | { kind: "boost"; shifts: number; label: string };

export interface WheelSpinResponse {
  sliceIndex: number;
  reward: WheelReward;
  shop: ShopState;
  freeAvailable: boolean;
  adSpinsLeft: number;
}

export interface AdPerksState {
  coinBoostShifts: number;
  testDriveCar: CarId | null;
  startItem?: ItemId;
}
