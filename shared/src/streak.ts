import type { CosmeticId } from "./cosmetics.ts";
import type { ShopState } from "./shopApi.ts";

export const STREAK_DAYS = 7;
export const STREAK_GRACE_DAYS = 1;

export type StreakDayReward =
  | { day: number; label: string; kind: "coins"; amount: number }
  | {
      day: number;
      label: string;
      kind: "cosmetic";
      item: CosmeticId;
      fallbackCoins: number;
    }
  | { day: number; label: string; kind: "boost"; shifts: number };

export const STREAK_REWARDS: readonly StreakDayReward[] = [
  { day: 1, label: "100 Coins", kind: "coins", amount: 100 },
  {
    day: 2,
    label: "Lightning Bolt Decal",
    kind: "cosmetic",
    item: "graphicBolt",
    fallbackCoins: 180,
  },
  { day: 3, label: "250 Coins", kind: "coins", amount: 250 },
  {
    day: 4,
    label: "Cyan Underglow",
    kind: "cosmetic",
    item: "neonCyan",
    fallbackCoins: 260,
  },
  { day: 5, label: "2× Coins (3 Shifts)", kind: "boost", shifts: 3 },
  { day: 6, label: "400 Coins", kind: "coins", amount: 400 },
  {
    day: 7,
    label: "Crown Apex Livery",
    kind: "cosmetic",
    item: "wrapCrownApex",
    fallbackCoins: 550,
  },
];

export interface StreakRecord {
  dayIndex: number;
  lastClaimedDate: string | null;
}

export type StreakRewardResult =
  | { kind: "coins"; amount: number; label: string }
  | { kind: "cosmetic"; item: CosmeticId; name: string }
  | { kind: "boost"; shifts: number; label: string };

export interface StreakState {
  today: string;
  activeDayIndex: number;
  claimedToday: boolean;
  canClaim: boolean;
  graceUsed: boolean;
  reset: boolean;
  lastClaimedDate: string | null;
  rewards: readonly StreakDayReward[];
}

export interface StreakClaimResponse {
  claimedDayIndex: number;
  reward: StreakRewardResult;
  state: StreakState;
  shop: ShopState;
  coinBoostShifts?: number;
}

const DAY_MS = 86_400_000;

function parseUtcDayMs(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

export function utcDayDiff(fromDay: string, toDay: string): number {
  return Math.round((parseUtcDayMs(toDay) - parseUtcDayMs(fromDay)) / DAY_MS);
}

export function resolveStreakState(record: StreakRecord | null, today: string): StreakState {
  const base = {
    today,
    lastClaimedDate: record?.lastClaimedDate ?? null,
    rewards: STREAK_REWARDS,
  };
  if (!record || !record.lastClaimedDate) {
    return {
      ...base,
      activeDayIndex: 0,
      claimedToday: false,
      canClaim: true,
      graceUsed: false,
      reset: false,
    };
  }
  const safeDayIndex = ((record.dayIndex % STREAK_DAYS) + STREAK_DAYS) % STREAK_DAYS;
  const diff = utcDayDiff(record.lastClaimedDate, today);
  if (diff <= 0) {
    return {
      ...base,
      activeDayIndex: safeDayIndex,
      claimedToday: true,
      canClaim: false,
      graceUsed: false,
      reset: false,
    };
  }
  if (diff === 1) {
    return {
      ...base,
      activeDayIndex: (safeDayIndex + 1) % STREAK_DAYS,
      claimedToday: false,
      canClaim: true,
      graceUsed: false,
      reset: false,
    };
  }
  if (diff <= 1 + STREAK_GRACE_DAYS) {
    return {
      ...base,
      activeDayIndex: (safeDayIndex + 1) % STREAK_DAYS,
      claimedToday: false,
      canClaim: true,
      graceUsed: true,
      reset: false,
    };
  }
  return {
    ...base,
    activeDayIndex: 0,
    claimedToday: false,
    canClaim: true,
    graceUsed: false,
    reset: true,
  };
}
