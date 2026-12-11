import { WALLET, type SelfState } from "@taxiworld/shared";
import { formatCoins, spokenCoins } from "./format.ts";

type Mission = NonNullable<SelfState["mission"]>;

export interface MissionCard {
  text: string;
  progress: number;
  count: string;
  reward: string;
  fraction: number;
  done: boolean;
  spoken: string;
}

export function missionCard(mission: Mission | null | undefined): MissionCard | undefined {
  if (!mission) return undefined;
  const progress = Math.min(Math.max(0, mission.progress), mission.target);
  const count = `${progress}/${mission.target}`;
  return {
    text: mission.text,
    progress,
    count,
    reward: `+${formatCoins(mission.reward)}`,
    fraction: mission.target > 0 ? progress / mission.target : 0,
    done: mission.done,
    spoken: `Mission: ${mission.text}, ${progress} of ${mission.target}${mission.done ? ", done" : ""}. Reward ${spokenCoins(mission.reward)}.`,
  };
}

export interface PayoutLine {
  label: string;
  amount: number;
}

export interface Payout {
  lines: PayoutLine[];
  total: number;
}

export interface ShiftBonusLines {
  adBonus?: number;
  firstShiftBonus?: number;
  coinBoostBonus?: number;
  medalCoins?: number;
}

export function shiftPayoutLines(
  walletEarned: number,
  payout: number,
  extras: number | ShiftBonusLines = 0,
): Payout {
  const {
    adBonus = 0,
    firstShiftBonus = 0,
    coinBoostBonus = 0,
    medalCoins = 0,
  } = typeof extras === "number" ? { adBonus: extras } : extras;
  const lines: PayoutLine[] = [{ label: WALLET.currency, amount: walletEarned }];
  if (payout > 0) lines.push({ label: "shift bonus", amount: payout });
  if (firstShiftBonus > 0) lines.push({ label: "first shift bonus", amount: firstShiftBonus });
  if (coinBoostBonus > 0) lines.push({ label: "2× coin boost", amount: coinBoostBonus });
  if (medalCoins > 0) lines.push({ label: "Daily Medal Bonus", amount: medalCoins });
  if (adBonus > 0) lines.push({ label: "ad bonus", amount: adBonus });
  return {
    lines,
    total: walletEarned + payout + firstShiftBonus + coinBoostBonus + medalCoins + adBonus,
  };
}
