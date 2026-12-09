import type { ChallengePeriod, Goal } from "./challenges.ts";
import type { ItemId } from "./constants.ts";
import type { PartLoadout, ShopItemId, StyleLoadout } from "./cosmetics.ts";
import type { OwnerProgress } from "./progression.ts";
import type { CarId } from "./roster.ts";
import type { TuningLoadout } from "./tuning.ts";

export interface ShopState {
  balance: number;
  owned: ShopItemId[];
  tuning: Record<CarId, TuningLoadout>;
  cosmetics: Record<CarId, StyleLoadout>;
  parts: Record<CarId, PartLoadout>;
  plate: string | null;
  persona: string | null;
  progress: OwnerProgress;
}

export interface ChallengeView extends Goal {
  progress: number;
  done: boolean;
}

export interface ChallengeBoard {
  period: ChallengePeriod;
  key: string;
  endsAt: string;
  goals: ChallengeView[];
}

export interface ChallengesResponse {
  daily: ChallengeBoard;
  weekly: ChallengeBoard;
}

export interface AdBonusResponse {
  wallet: number;
}

export interface AdTestDriveResponse {
  car: CarId;
  expiresInSeconds: number;
}

export interface AdCoinBoostResponse {
  shiftsLeft: number;
}

export interface PodiumBoostResponse {
  wallet: number;
  shiftsLeft: number;
  startItem: ItemId;
}
