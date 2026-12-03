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

export function shiftPayoutLines(walletEarned: number, payout: number, adBonus = 0): Payout {
  const lines: PayoutLine[] = [{ label: WALLET.currency, amount: walletEarned }];
  if (payout > 0) lines.push({ label: "shift bonus", amount: payout });
  if (adBonus > 0) lines.push({ label: "ad bonus", amount: adBonus });
  return { lines, total: walletEarned + payout + adBonus };
}
