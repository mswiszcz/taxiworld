import type { ChallengePeriod, Goal } from "./challenges.ts";
import type { CosmeticLoadout, ShopItemId } from "./cosmetics.ts";
import type { CarId } from "./roster.ts";
import type { TuningLoadout } from "./tuning.ts";

export interface ShopState {
  balance: number;
  owned: ShopItemId[];
  tuning: Record<CarId, TuningLoadout>;
  cosmetics: CosmeticLoadout;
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
