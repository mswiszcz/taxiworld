import type { CosmeticId, ShopItemId } from "./cosmetics.ts";
import type { CarId } from "./roster.ts";
import type { ShopState } from "./shopApi.ts";

export const RUSH_PASS_CYCLE_DAYS = 60;
export const RUSH_PASS_EPOCH_MS = Date.UTC(2026, 11, 1);
export const RUSH_PASS_MAX_TIER = 30;
export const RUSH_PASS_PREMIUM_PRICE_LABEL = "$4.99";
export const RUSH_PASS_SKU = "london_rush_pass";
export const RUSH_PASS_CHALLENGE_XP = { day: 150, week: 400 } as const;
export const RUSH_PASS_HOT_SHIFT_MEDAL_XP = 100;

const DAY_MS = 86_400_000;

export type RushPassTrack = "free" | "premium";

export type RushPassReward =
  | { label: string; kind: "coins"; amount: number }
  | { label: string; kind: "boost"; shifts: number }
  | { label: string; kind: "cosmetic"; item: CosmeticId; fallbackCoins: number }
  | { label: string; kind: "car"; car: CarId; fallbackCoins: number };

export type RushPassRewardResult =
  | { kind: "coins"; amount: number; label: string }
  | { kind: "boost"; shifts: number; label: string }
  | { kind: "item"; item: ShopItemId; name: string };

export interface RushPassTierSpec {
  tier: number;
  xpRequired: number;
  free: RushPassReward;
  premium: RushPassReward;
}

export interface RushPassSeason {
  seasonId: string;
  seasonName: string;
  seasonNumber: number;
  startsAt: string;
  endsAt: string;
  daysLeft: number;
}

export interface RushPassState {
  seasonId: string;
  seasonName: string;
  seasonNumber: number;
  startsAt: string;
  endsAt: string;
  daysLeft: number;
  xp: number;
  tier: number;
  currentTierXp: number;
  nextTierXp: number | null;
  fraction: number;
  premiumUnlocked: boolean;
  claimedFree: number[];
  claimedPremium: number[];
  tiers: readonly RushPassTierSpec[];
}

export interface RushPassClaimResponse {
  tier: number;
  track: RushPassTrack;
  reward: RushPassRewardResult;
  state: RushPassState;
  shop: ShopState;
  coinBoostShifts?: number;
}

export function xpCostForTier(tier: number): number {
  if (tier <= 5) return 150;
  if (tier <= 15) return 250;
  if (tier <= 25) return 350;
  return 450;
}

export function cumulativeXpForTier(tier: number): number {
  const clamped = Math.max(0, Math.min(RUSH_PASS_MAX_TIER, Math.floor(tier)));
  let total = 0;
  for (let t = 1; t <= clamped; t++) {
    total += xpCostForTier(t);
  }
  return total;
}

export function rushPassProgress(xp: number): {
  tier: number;
  currentTierXp: number;
  nextTierXp: number | null;
  fraction: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  let tier = 0;
  let prevCumulative = 0;
  for (let t = 1; t <= RUSH_PASS_MAX_TIER; t++) {
    const req = prevCumulative + xpCostForTier(t);
    if (safeXp >= req) {
      tier = t;
      prevCumulative = req;
    } else {
      const span = req - prevCumulative;
      const into = safeXp - prevCumulative;
      return {
        tier,
        currentTierXp: into,
        nextTierXp: span,
        fraction: Math.min(1, Math.max(0, into / span)),
      };
    }
  }
  return {
    tier: RUSH_PASS_MAX_TIER,
    currentTierXp: 0,
    nextTierXp: null,
    fraction: 1,
  };
}

export function currentRushSeason(at: Date): RushPassSeason {
  const cycleMs = RUSH_PASS_CYCLE_DAYS * DAY_MS;
  const elapsed = Math.max(0, at.getTime() - RUSH_PASS_EPOCH_MS);
  const seasonIndex = Math.floor(elapsed / cycleMs);
  const seasonNumber = seasonIndex + 1;
  const startMs = RUSH_PASS_EPOCH_MS + seasonIndex * cycleMs;
  const endMs = startMs + cycleMs;
  const daysLeft = Math.max(1, Math.ceil((endMs - at.getTime()) / DAY_MS));
  return {
    seasonId: `london-rush-s${seasonNumber}`,
    seasonName: `London Rush Pass · Season ${seasonNumber}`,
    seasonNumber,
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(endMs).toISOString(),
    daysLeft,
  };
}

const TIER_REWARDS: readonly { free: RushPassReward; premium: RushPassReward }[] = [
  {
    free: { label: "75 Coins", kind: "coins", amount: 75 },
    premium: { label: "150 Coins", kind: "coins", amount: 150 },
  },
  {
    free: {
      label: "Racing Green Paint",
      kind: "cosmetic",
      item: "paintRacingGreen",
      fallbackCoins: 200,
    },
    premium: {
      label: "Sunset Gold Paint",
      kind: "cosmetic",
      item: "paintSunsetGold",
      fallbackCoins: 340,
    },
  },
  {
    free: { label: "100 Coins", kind: "coins", amount: 100 },
    premium: { label: "2× Coins (2 Shifts)", kind: "boost", shifts: 2 },
  },
  {
    free: { label: "2× Coins (2 Shifts)", kind: "boost", shifts: 2 },
    premium: {
      label: "Carbon Ceramic Calipers",
      kind: "cosmetic",
      item: "caliperGold",
      fallbackCoins: 200,
    },
  },
  {
    free: { label: "Gold Roof Sign", kind: "cosmetic", item: "roofSignGold", fallbackCoins: 120 },
    premium: { label: "200 Coins", kind: "coins", amount: 200 },
  },
  {
    free: { label: "125 Coins", kind: "coins", amount: 125 },
    premium: { label: "Foghorn", kind: "cosmetic", item: "hornFoghorn", fallbackCoins: 150 },
  },
  {
    free: { label: "Flames Decal", kind: "cosmetic", item: "graphicFlames", fallbackCoins: 260 },
    premium: { label: "250 Coins", kind: "coins", amount: 250 },
  },
  {
    free: { label: "150 Coins", kind: "coins", amount: 150 },
    premium: {
      label: "Big Wing Spoiler",
      kind: "cosmetic",
      item: "spoilerWing",
      fallbackCoins: 180,
    },
  },
  {
    free: { label: "Split Six Rims", kind: "cosmetic", item: "rimsSplit", fallbackCoins: 260 },
    premium: { label: "2× Coins (3 Shifts)", kind: "boost", shifts: 3 },
  },
  {
    free: { label: "175 Coins", kind: "coins", amount: 175 },
    premium: {
      label: "Tribal Inferno Wrap",
      kind: "cosmetic",
      item: "wrapInferno",
      fallbackCoins: 360,
    },
  },
  {
    free: {
      label: "Blue Window Tint",
      kind: "cosmetic",
      item: "windowTintBlue",
      fallbackCoins: 110,
    },
    premium: { label: "300 Coins", kind: "coins", amount: 300 },
  },
  {
    free: { label: "200 Coins", kind: "coins", amount: 200 },
    premium: { label: "Magenta Neon", kind: "cosmetic", item: "neonMagenta", fallbackCoins: 320 },
  },
  {
    free: { label: "2× Coins (2 Shifts)", kind: "boost", shifts: 2 },
    premium: { label: "350 Coins", kind: "coins", amount: 350 },
  },
  {
    free: { label: "Razor Slash Wrap", kind: "cosmetic", item: "wrapRazor", fallbackCoins: 280 },
    premium: { label: "24K Gold Rims", kind: "cosmetic", item: "rimGold", fallbackCoins: 380 },
  },
  {
    free: { label: "225 Coins", kind: "coins", amount: 225 },
    premium: { label: "2× Coins (3 Shifts)", kind: "boost", shifts: 3 },
  },
  {
    free: { label: "Amber Neon", kind: "cosmetic", item: "neonAmber", fallbackCoins: 260 },
    premium: { label: "Gold Trail", kind: "cosmetic", item: "trailGold", fallbackCoins: 400 },
  },
  {
    free: { label: "250 Coins", kind: "coins", amount: 250 },
    premium: { label: "400 Coins", kind: "coins", amount: 400 },
  },
  {
    free: {
      label: "Metallic Finish",
      kind: "cosmetic",
      item: "finishMetallic",
      fallbackCoins: 150,
    },
    premium: {
      label: "Drift Dragon Wrap",
      kind: "cosmetic",
      item: "wrapDragon",
      fallbackCoins: 480,
    },
  },
  {
    free: { label: "2× Coins (3 Shifts)", kind: "boost", shifts: 3 },
    premium: { label: "450 Coins", kind: "coins", amount: 450 },
  },
  {
    free: { label: "Cyan Trail", kind: "cosmetic", item: "trailCyan", fallbackCoins: 200 },
    premium: {
      label: "Spectrum Pulse Neon",
      kind: "cosmetic",
      item: "neonSpectrum",
      fallbackCoins: 650,
    },
  },
  {
    free: { label: "275 Coins", kind: "coins", amount: 275 },
    premium: { label: "2× Coins (4 Shifts)", kind: "boost", shifts: 4 },
  },
  {
    free: {
      label: "Burnt Orange Paint",
      kind: "cosmetic",
      item: "paintBurntOrange",
      fallbackCoins: 230,
    },
    premium: { label: "500 Coins", kind: "coins", amount: 500 },
  },
  {
    free: { label: "300 Coins", kind: "coins", amount: 300 },
    premium: {
      label: "Chameleon Shift Finish",
      kind: "cosmetic",
      item: "finishChameleon",
      fallbackCoins: 750,
    },
  },
  {
    free: {
      label: "Voltage Surge Wrap",
      kind: "cosmetic",
      item: "wrapVoltage",
      fallbackCoins: 300,
    },
    premium: { label: "525 Coins", kind: "coins", amount: 525 },
  },
  {
    free: { label: "2× Coins (3 Shifts)", kind: "boost", shifts: 3 },
    premium: { label: "2× Coins (4 Shifts)", kind: "boost", shifts: 4 },
  },
  {
    free: { label: "350 Coins", kind: "coins", amount: 350 },
    premium: { label: "550 Coins", kind: "coins", amount: 550 },
  },
  {
    free: { label: "Volk Bronze Rims", kind: "cosmetic", item: "rimBronze", fallbackCoins: 180 },
    premium: { label: "575 Coins", kind: "coins", amount: 575 },
  },
  {
    free: { label: "375 Coins", kind: "coins", amount: 375 },
    premium: { label: "2× Coins (4 Shifts)", kind: "boost", shifts: 4 },
  },
  {
    free: { label: "400 Coins", kind: "coins", amount: 400 },
    premium: { label: "600 Coins", kind: "coins", amount: 600 },
  },
  {
    free: {
      label: "Most Wanted Spear Wrap",
      kind: "cosmetic",
      item: "wrapMwHero",
      fallbackCoins: 680,
    },
    premium: { label: "Mayfair Stretch Cab", kind: "car", car: "limo", fallbackCoins: 1200 },
  },
];

export const RUSH_PASS_TIERS: readonly RushPassTierSpec[] = TIER_REWARDS.map((entry, index) => {
  const tier = index + 1;
  return {
    tier,
    xpRequired: cumulativeXpForTier(tier),
    free: entry.free,
    premium: entry.premium,
  };
});

export function rushPassClaimableCount(state: RushPassState, includePremium: boolean): number {
  const claimedFree = new Set(state.claimedFree);
  const claimedPremium = new Set(state.claimedPremium);
  let count = 0;
  for (let t = 1; t <= state.tier; t++) {
    if (!claimedFree.has(t)) count++;
    if (includePremium && state.premiumUnlocked && !claimedPremium.has(t)) count++;
  }
  return count;
}
