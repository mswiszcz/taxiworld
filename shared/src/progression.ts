import type { ShiftStats } from "./challenges.ts";
import { LICENCE_GRADES, type LicenceGrade } from "./constants.ts";
import type { CosmeticId, ShopItemId } from "./cosmetics.ts";
import type { CarId } from "./roster.ts";
import type { TuningPartId } from "./tuning.ts";

export interface GarageTierSpec {
  tier: 1 | 2 | 3 | 4 | 5;
  name: string;
  badge: string;
  minRep: number;
  tagline: string;
}

export const GARAGE_TIERS: readonly GarageTierSpec[] = [
  { tier: 1, name: "Rookie", badge: "T1", minRep: 0, tagline: "Fresh plates on the rank." },
  { tier: 2, name: "Cruiser", badge: "T2", minRep: 250, tagline: "Known across Soho & Whitehall." },
  { tier: 3, name: "Tuner", badge: "T3", minRep: 800, tagline: "Back-alley aero and hot rubber." },
  { tier: 4, name: "Outlaw", badge: "T4", minRep: 2000, tagline: "Widebody terror on the Strand." },
  {
    tier: 5,
    name: "Most Wanted",
    badge: "T5",
    minRep: 4500,
    tagline: "Legend of the London night.",
  },
] as const;

export type GarageTier = GarageTierSpec["tier"];

export interface OwnerProgress {
  rep: number;
  shifts: number;
  fares: number;
  money: number;
  bestGrade: LicenceGrade;
  drifts: number;
  shaves: number;
  airTimes: number;
  poaches: number;
  smashes: number;
  speedy: number;
  stamps: number;
  schoolStars: number;
}

export const EMPTY_PROGRESS: OwnerProgress = {
  rep: 0,
  shifts: 0,
  fares: 0,
  money: 0,
  bestGrade: "E",
  drifts: 0,
  shaves: 0,
  airTimes: 0,
  poaches: 0,
  smashes: 0,
  speedy: 0,
  stamps: 0,
  schoolStars: 0,
};

export const GRADE_ORDER: readonly LicenceGrade[] = ["E", "D", "C", "B", "A", "S"];

const GRADE_REP_BONUS: Record<LicenceGrade, number> = {
  E: 10,
  D: 25,
  C: 50,
  B: 90,
  A: 140,
  S: 220,
};

export const SCHOOL_STAR_REP = 40;

export function gradeAtLeast(held: LicenceGrade, required: LicenceGrade): boolean {
  return GRADE_ORDER.indexOf(held) >= GRADE_ORDER.indexOf(required);
}

export function maxGrade(a: LicenceGrade, b: LicenceGrade): LicenceGrade {
  return GRADE_ORDER.indexOf(a) >= GRADE_ORDER.indexOf(b) ? a : b;
}

export function isLicenceGrade(value: string): value is LicenceGrade {
  return LICENCE_GRADES.some((entry) => entry.grade === value);
}

export interface ShiftRepInput {
  stats: Pick<
    ShiftStats,
    "fares" | "speedy" | "drifts" | "closeShaves" | "airTimes" | "poaches" | "smashes" | "money"
  >;
  grade: LicenceGrade;
  stamps?: number;
  goldStamps?: number;
}

export function shiftRep({ stats, grade, stamps = 0, goldStamps = 0 }: ShiftRepInput): number {
  const activity =
    stats.fares + stats.drifts + stats.closeShaves + stats.airTimes + stats.poaches + stats.smashes;
  if (stats.fares < 1 && activity === 0) return 0;
  const base =
    stats.fares * 12 +
    stats.speedy * 8 +
    stats.drifts * 3 +
    stats.closeShaves * 5 +
    stats.airTimes * 6 +
    stats.poaches * 15 +
    stats.smashes * 2 +
    Math.floor(Math.max(0, stats.money) * 0.4);
  const stampBonus = stamps * 35 + goldStamps * 50;
  return base + GRADE_REP_BONUS[grade] + stampBonus;
}

export type ProgressStat = Exclude<keyof OwnerProgress, "bestGrade" | "rep">;

export type UnlockRule =
  | { kind: "tier"; tier: GarageTier }
  | { kind: "milestone"; stat: ProgressStat; target: number; label: string }
  | { kind: "grade"; grade: LicenceGrade }
  | { kind: "all"; rules: readonly UnlockRule[] };

const tier = (value: GarageTier): UnlockRule => ({ kind: "tier", tier: value });
const milestone = (stat: ProgressStat, target: number, label: string): UnlockRule => ({
  kind: "milestone",
  stat,
  target,
  label,
});
const grade = (value: LicenceGrade): UnlockRule => ({ kind: "grade", grade: value });
const all = (...rules: UnlockRule[]): UnlockRule => ({ kind: "all", rules });

type FencedItemId = CarId | TuningPartId | CosmeticId;

export const ITEM_UNLOCKS: Partial<Record<FencedItemId, UnlockRule>> = {
  // Cars
  float: tier(2),
  tuktuk: tier(2),
  cabrio: tier(3),
  icecream: tier(3),
  ecar: tier(4),
  pickup: tier(4),
  limo: tier(5),

  // Body Shop
  rearBumperDiffuser: tier(2),
  skirtsSport: tier(2),
  hoodScoop: tier(2),
  mirrorsAero: tier(2),
  roofScoopRally: tier(2),

  frontBumperGT: tier(3),
  rearBumperGT: tier(3),
  skirtsGT: tier(3),
  hoodVented: tier(3),
  spoilerWing: tier(3),
  mirrorsGT: tier(3),
  exhaustQuad: tier(3),
  roofScoopTwin: tier(3),

  frontBumperRally: tier(4),
  rearBumperWide: tier(4),
  skirtsWide: tier(4),
  mirrorsJdm: tier(4),
  exhaustTwinAngled: tier(4),
  roofScoopLightbar: tier(4),

  spoilerDual: all(tier(4), milestone("airTimes", 10, "Catch big air 10 times")),
  hoodBlower: all(tier(4), milestone("poaches", 5, "Poach 5 passengers")),

  // Wheels & Stance
  rimsSplit: tier(2),
  rimBronze: tier(2),
  rimWhite: tier(2),
  caliperYellow: tier(2),
  caliperBlue: tier(2),

  rimsWire: tier(3),
  rimsTuner: tier(3),
  rimGunmetal: tier(3),
  rimRed: tier(3),
  caliperLime: tier(3),

  rimsMesh: tier(4),
  rimsTurbofan: tier(4),
  rimChrome: tier(4),
  rimCyan: tier(4),
  caliperPurple: tier(4),
  tyresSlammed: all(tier(3), milestone("drifts", 15, "Hold 15 drifts")),

  rimGold: tier(5),
  caliperGold: tier(5),

  // Paint & Finishes
  finishMetallic: tier(2),
  paintThamesTeal: tier(2),
  paintBurntOrange: tier(2),
  paintElectricBlue: tier(2),
  windowTintBronze: tier(2),
  windowTintBlue: tier(2),
  lightTintViolet: tier(2),

  finishPearl: tier(3),
  finishMatte: tier(3),
  paintMidnightPurple: tier(3),
  paintBubblegum: tier(3),
  paintMint: tier(3),
  paintNeonLime: tier(3),
  paintCrimson: tier(3),
  windowTintGreen: tier(3),
  lightTintRose: tier(3),

  finishChrome: tier(4),
  finishCarbon: tier(4),
  paintGunmetal: tier(4),
  paintPearlWhite: tier(4),
  paintSunsetGold: tier(4),

  finishChameleon: all(tier(5), grade("A")),

  // Vinyls & Decals
  bandChevron: tier(2),
  stripeSide: tier(2),
  graphicFlames: tier(2),
  graphicBolt: tier(2),
  wrapRazor: tier(2),
  wrapVoltage: tier(2),

  stripeTwinGold: tier(3),
  graphicCheckers: tier(3),
  graphicStars: tier(3),
  wrapInferno: tier(3),
  wrapGraffiti: tier(3),

  graphicUnionJack: tier(4),
  wrapHexCarbon: tier(4),
  wrapDragon: all(tier(3), milestone("drifts", 15, "Hold 15 drifts")),
  wrapCrownApex: all(tier(4), milestone("stamps", 5, "Collect 5 Passport stamps")),
  wrapMwHero: all(tier(5), grade("A")),

  // Neon & Extras
  neonCyan: tier(2),
  neonAmber: tier(2),
  roofSignIceBlue: tier(2),
  hornBus: tier(2),
  hornTuk: tier(2),
  trailMagenta: tier(2),

  neonMagenta: tier(3),
  neonLime: tier(3),
  neonViolet: tier(3),
  roofSignViolet: tier(3),
  hornFoghorn: tier(3),
  hornChime: tier(3),
  trailLime: tier(3),
  trailWhite: tier(3),

  neonCrimson: all(tier(4), milestone("poaches", 5, "Poach 5 passengers")),
  neonWhite: tier(4),
  roofSignGold: tier(4),
  trailOrange: tier(4),

  neonSpectrum: tier(5),
  trailGold: tier(5),

  // Performance Tuning
  longGears: tier(2),
  softDampers: tier(2),
  driftCompound: tier(2),
  carbonPanels: tier(2),
  shortShift: tier(3),
  coilovers: tier(3),
  semiSlicks: tier(3),
  rollCage: tier(4),
};

export function tierSpec(tierNumber: GarageTier): GarageTierSpec {
  return GARAGE_TIERS[tierNumber - 1]!;
}

export function tierForRep(rep: number): GarageTierSpec {
  let current = GARAGE_TIERS[0]!;
  for (const candidate of GARAGE_TIERS) {
    if (rep >= candidate.minRep) current = candidate;
  }
  return current;
}

export function nextTierForRep(rep: number): GarageTierSpec | undefined {
  const current = tierForRep(rep);
  return GARAGE_TIERS.find((candidate) => candidate.tier === current.tier + 1);
}

export interface RequirementView {
  kind: "tier" | "milestone" | "grade";
  met: boolean;
  label: string;
  current: number;
  target: number;
  badge: string;
}

export interface UnlockStatus {
  unlocked: boolean;
  badge: string;
  summary: string;
  requirements: RequirementView[];
}

function flattenRules(
  rule: UnlockRule | undefined,
): readonly Exclude<UnlockRule, { kind: "all" }>[] {
  if (!rule) return [];
  if (rule.kind === "all") return rule.rules.flatMap(flattenRules);
  return [rule];
}

function evaluateRule(
  rule: Exclude<UnlockRule, { kind: "all" }>,
  progress: OwnerProgress,
): RequirementView {
  if (rule.kind === "tier") {
    const targetTier = tierSpec(rule.tier);
    const met = progress.rep >= targetTier.minRep;
    return {
      kind: "tier",
      met,
      label: `Tier ${targetTier.tier} · ${targetTier.name}`,
      current: Math.min(progress.rep, targetTier.minRep),
      target: targetTier.minRep,
      badge: targetTier.badge,
    };
  }
  if (rule.kind === "grade") {
    const met = gradeAtLeast(progress.bestGrade, rule.grade);
    return {
      kind: "grade",
      met,
      label: `Reach Licence Grade ${rule.grade}`,
      current: met ? 1 : 0,
      target: 1,
      badge: `Grade ${rule.grade}`,
    };
  }
  const value = progress[rule.stat];
  const met = value >= rule.target;
  return {
    kind: "milestone",
    met,
    label: rule.label,
    current: Math.min(value, rule.target),
    target: rule.target,
    badge: "Milestone",
  };
}

export function unlockStatus(
  item: ShopItemId,
  progress: OwnerProgress,
  owned?: ReadonlySet<string>,
): UnlockStatus {
  if (owned?.has(item)) {
    return { unlocked: true, badge: "", summary: "", requirements: [] };
  }
  const rules = flattenRules(ITEM_UNLOCKS[item as FencedItemId]);
  if (rules.length === 0) {
    return { unlocked: true, badge: "", summary: "", requirements: [] };
  }
  const requirements = rules.map((rule) => evaluateRule(rule, progress));
  const unmet = requirements.filter((req) => !req.met);
  if (unmet.length === 0) {
    return { unlocked: true, badge: "", summary: "", requirements };
  }
  const firstTier = unmet.find((req) => req.kind === "tier");
  const badge = firstTier ? firstTier.badge : unmet[0]!.badge;
  const summary = unmet.map((req) => req.label).join(" + ");
  return { unlocked: false, badge, summary, requirements };
}

export function formatUnlockError(status: UnlockStatus): string {
  return status.summary ? `Locked: ${status.summary}` : "This item is locked.";
}

export interface NextUnlockTeaser {
  kind: "tier" | "milestone";
  headline: string;
  remaining: number;
  target: number;
  current: number;
}

export function nextUnlockTeaser(
  progress: OwnerProgress,
  owned: ReadonlySet<string>,
): NextUnlockTeaser | null {
  const nextTier = nextTierForRep(progress.rep);
  if (nextTier) {
    return {
      kind: "tier",
      headline: `${nextTier.minRep - progress.rep} Rep to Tier ${nextTier.tier} (${nextTier.name})`,
      remaining: nextTier.minRep - progress.rep,
      target: nextTier.minRep,
      current: progress.rep,
    };
  }
  for (const id of Object.keys(ITEM_UNLOCKS)) {
    if (owned.has(id)) continue;
    const status = unlockStatus(id as ShopItemId, progress, owned);
    const pending = status.requirements.find((req) => !req.met && req.kind === "milestone");
    if (pending) {
      return {
        kind: "milestone",
        headline: `${pending.label} (${pending.current}/${pending.target})`,
        remaining: pending.target - pending.current,
        target: pending.target,
        current: pending.current,
      };
    }
  }
  return null;
}
