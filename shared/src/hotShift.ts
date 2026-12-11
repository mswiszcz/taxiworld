import type { CityId, LicenceGrade } from "./constants.ts";
import type { CarId } from "./roster.ts";

export const HOT_SHIFT_CITY: CityId = "london-westminster";

export const HOT_SHIFT_MEDAL_IDS = ["bronze", "silver", "gold", "ace"] as const;
export type HotShiftMedalId = (typeof HOT_SHIFT_MEDAL_IDS)[number];

export interface HotShiftMedalSpec {
  id: HotShiftMedalId;
  name: string;
  minMoney: number;
  coins: number;
}

export const HOT_SHIFT_MEDALS: readonly HotShiftMedalSpec[] = [
  { id: "bronze", name: "Bronze", minMoney: 200, coins: 40 },
  { id: "silver", name: "Silver", minMoney: 350, coins: 75 },
  { id: "gold", name: "Gold", minMoney: 550, coins: 120 },
  { id: "ace", name: "Ace", minMoney: 750, coins: 200 },
] as const;

export interface HotShiftStatus {
  day: string;
  city: CityId;
  bestMoney: number;
  bestGrade: LicenceGrade | null;
  attempts: number;
  medals: HotShiftMedalId[];
  nextMedal: HotShiftMedalSpec | null;
  allMedals: readonly HotShiftMedalSpec[];
}

export interface HotShiftLeaderboardEntry {
  username: string;
  money: number;
  fares: number;
  grade: LicenceGrade;
  car: CarId;
  medal: HotShiftMedalId | null;
  playedAt: string;
}

export interface HotShiftShiftSummary {
  day: string;
  medals: HotShiftMedalId[];
  newMedals: HotShiftMedalId[];
  medalCoins: number;
}

export function hotShiftSeed(day: string, city: CityId = HOT_SHIFT_CITY): number {
  const input = `hot-shift:${city}:${day}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hotShiftEarnedMedals(money: number): HotShiftMedalId[] {
  return HOT_SHIFT_MEDALS.filter((medal) => money >= medal.minMoney).map((medal) => medal.id);
}

export function hotShiftNewlyEarnedMedals(
  money: number,
  alreadyEarned: readonly HotShiftMedalId[],
): HotShiftMedalId[] {
  const held = new Set(alreadyEarned);
  return hotShiftEarnedMedals(money).filter((id) => !held.has(id));
}

export function hotShiftMedalCoins(medals: readonly HotShiftMedalId[]): number {
  const set = new Set(medals);
  return HOT_SHIFT_MEDALS.reduce((sum, medal) => (set.has(medal.id) ? sum + medal.coins : sum), 0);
}

export function hotShiftBestMedal(money: number): HotShiftMedalId | null {
  let best: HotShiftMedalId | null = null;
  for (const medal of HOT_SHIFT_MEDALS) {
    if (money >= medal.minMoney) best = medal.id;
  }
  return best;
}

export function hotShiftNextMedal(money: number): HotShiftMedalSpec | null {
  return HOT_SHIFT_MEDALS.find((medal) => money < medal.minMoney) ?? null;
}
