export interface ShiftStats {
  fares: number;
  speedy: number;
  tips: number;
  tipMoney: number;
  drifts: number;
  closeShaves: number;
  airTimes: number;
  hopOvers: number;
  smashes: number;
  poaches: number;
  coins: number;
  money: number;
}

export type StatKey = keyof ShiftStats;

export function emptyShiftStats(): ShiftStats {
  return {
    fares: 0,
    speedy: 0,
    tips: 0,
    tipMoney: 0,
    drifts: 0,
    closeShaves: 0,
    airTimes: 0,
    hopOvers: 0,
    smashes: 0,
    poaches: 0,
    coins: 0,
    money: 0,
  };
}

export type GoalScope = "shift" | "total";

export interface Goal {
  id: string;
  text: string;
  stat: StatKey;
  target: number;
  reward: number;
  scope: GoalScope;
}

export const MISSIONS: readonly Goal[] = [
  {
    id: "m-fares-3",
    text: "Deliver 3 passengers",
    stat: "fares",
    target: 3,
    reward: 10,
    scope: "shift",
  },
  {
    id: "m-speedy-2",
    text: "2 Speedy drop-offs",
    stat: "speedy",
    target: 2,
    reward: 10,
    scope: "shift",
  },
  {
    id: "m-close-shaves-3",
    text: "3 Close Shaves",
    stat: "closeShaves",
    target: 3,
    reward: 12,
    scope: "shift",
  },
  {
    id: "m-drifts-4",
    text: "Hold 4 drifts",
    stat: "drifts",
    target: 4,
    reward: 10,
    scope: "shift",
  },
  {
    id: "m-air-time-2",
    text: "Catch big air twice",
    stat: "airTimes",
    target: 2,
    reward: 15,
    scope: "shift",
  },
  {
    id: "m-hop-over-1",
    text: "Hop over a car",
    stat: "hopOvers",
    target: 1,
    reward: 12,
    scope: "shift",
  },
  {
    id: "m-poach-1",
    text: "Poach a passenger",
    stat: "poaches",
    target: 1,
    reward: 15,
    scope: "shift",
  },
  {
    id: "m-smash-3",
    text: "Smash 3 stalls, bins or bollards",
    stat: "smashes",
    target: 3,
    reward: 12,
    scope: "shift",
  },
  {
    id: "m-coins-15",
    text: "Collect 15 coins",
    stat: "coins",
    target: 15,
    reward: 8,
    scope: "shift",
  },
  {
    id: "m-tips-8",
    text: "Earn £8 in tips",
    stat: "tipMoney",
    target: 8,
    reward: 10,
    scope: "shift",
  },
];

export const DAILY_CHALLENGES: readonly Goal[] = [
  {
    id: "d-fares-15",
    text: "Deliver 15 passengers today",
    stat: "fares",
    target: 15,
    reward: 30,
    scope: "total",
  },
  {
    id: "d-money-60",
    text: "Earn £60 in one shift",
    stat: "money",
    target: 60,
    reward: 25,
    scope: "shift",
  },
  {
    id: "d-speedy-10",
    text: "10 Speedy drop-offs",
    stat: "speedy",
    target: 10,
    reward: 25,
    scope: "total",
  },
  {
    id: "d-poach-3",
    text: "Poach 3 passengers",
    stat: "poaches",
    target: 3,
    reward: 30,
    scope: "total",
  },
  {
    id: "d-coins-60",
    text: "Collect 60 coins",
    stat: "coins",
    target: 60,
    reward: 15,
    scope: "total",
  },
  {
    id: "d-drifts-20",
    text: "Hold 20 drifts",
    stat: "drifts",
    target: 20,
    reward: 20,
    scope: "total",
  },
  {
    id: "d-shaves-8",
    text: "Survive 8 Close Shaves",
    stat: "closeShaves",
    target: 8,
    reward: 25,
    scope: "total",
  },
  {
    id: "d-air-5",
    text: "Catch 5 bouts of big air",
    stat: "airTimes",
    target: 5,
    reward: 20,
    scope: "total",
  },
  { id: "d-tips-5", text: "Get 5 tips", stat: "tips", target: 5, reward: 20, scope: "total" },
  {
    id: "d-smash-10",
    text: "Smash 10 stalls, bins or bollards",
    stat: "smashes",
    target: 10,
    reward: 30,
    scope: "total",
  },
  {
    id: "d-hop-3",
    text: "Hop over 3 cars",
    stat: "hopOvers",
    target: 3,
    reward: 25,
    scope: "total",
  },
  {
    id: "d-tipmoney-30",
    text: "Earn £30 in tips in one shift",
    stat: "tipMoney",
    target: 30,
    reward: 35,
    scope: "shift",
  },
];

export const WEEKLY_CHALLENGES: readonly Goal[] = [
  {
    id: "w-fares-100",
    text: "Deliver 100 passengers this week",
    stat: "fares",
    target: 100,
    reward: 120,
    scope: "total",
  },
  {
    id: "w-money-200",
    text: "Earn £200 in one shift",
    stat: "money",
    target: 200,
    reward: 100,
    scope: "shift",
  },
  {
    id: "w-speedy-50",
    text: "50 Speedy drop-offs",
    stat: "speedy",
    target: 50,
    reward: 90,
    scope: "total",
  },
  {
    id: "w-poach-15",
    text: "Poach 15 passengers",
    stat: "poaches",
    target: 15,
    reward: 80,
    scope: "total",
  },
  {
    id: "w-coins-400",
    text: "Collect 400 coins",
    stat: "coins",
    target: 400,
    reward: 60,
    scope: "total",
  },
  {
    id: "w-drifts-100",
    text: "Hold 100 drifts",
    stat: "drifts",
    target: 100,
    reward: 70,
    scope: "total",
  },
  {
    id: "w-shaves-30",
    text: "Survive 30 Close Shaves",
    stat: "closeShaves",
    target: 30,
    reward: 90,
    scope: "total",
  },
  {
    id: "w-tipmoney-100",
    text: "Earn £100 in tips in one shift",
    stat: "tipMoney",
    target: 100,
    reward: 110,
    scope: "shift",
  },
];

export const CHALLENGES_PER_PERIOD = 3;

export type ChallengePeriod = "day" | "week";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

function isoWeekday(at: Date): number {
  return (at.getUTCDay() + 6) % 7;
}

function isoWeekThursday(at: Date): Date {
  const dayOfWeek = isoWeekday(at);
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + 3 - dayOfWeek));
}

export function periodKey(period: ChallengePeriod, at: Date): string {
  if (period === "day") return `d${at.toISOString().slice(0, 10)}`;
  const thursday = isoWeekThursday(at);
  const weekYear = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(weekYear, 0, 1)) / WEEK_MS) + 1;
  return `w${weekYear}-W${String(week).padStart(2, "0")}`;
}

export function periodEnd(period: ChallengePeriod, at: Date): Date {
  const daysUntilEnd = period === "day" ? 1 : 7 - isoWeekday(at);
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + daysUntilEnd));
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function activeChallenges(period: ChallengePeriod, at: Date): Goal[] {
  const pool = period === "day" ? DAILY_CHALLENGES : WEEKLY_CHALLENGES;
  const random = mulberry32(fnv1a(periodKey(period, at)));
  const remaining = pool.map((_, index) => index);
  const chosen: number[] = [];
  for (let picked = 0; picked < CHALLENGES_PER_PERIOD; picked++) {
    const [index] = remaining.splice(Math.floor(random() * remaining.length), 1);
    chosen.push(index!);
  }
  return chosen.sort((a, b) => a - b).map((index) => pool[index]!);
}

export function pickMission(seed: number): Goal {
  return MISSIONS[Math.floor(Math.abs(seed)) % MISSIONS.length]!;
}

export function advanceGoal(goal: Goal, current: number, shift: ShiftStats): number {
  const value = shift[goal.stat];
  const next = goal.scope === "total" ? current + value : Math.max(current, value);
  return Math.round(next * 100) / 100;
}
