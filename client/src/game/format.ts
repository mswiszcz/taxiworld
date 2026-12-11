import { ITEMS, TIPS, WALLET, type FareRating, type ItemId, type TipKind } from "@taxiworld/shared";
import type { Platform } from "../platform/platform.ts";
import type { TipPanel } from "./tipStack.ts";

const moneyFormat = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

export function formatDistance(metres: number): string {
  const clamped = Math.max(0, metres);
  if (clamped < 100) return `${Math.round(clamped)} m`;
  return `${Math.round(clamped / 10) * 10} m`;
}

export function formatMoney(amount: number): string {
  return moneyFormat.format(Math.round(amount * 100) / 100);
}

export const COIN_GLYPH = "◉";

export function formatCoins(amount: number): string {
  return `${Math.round(amount)} ${COIN_GLYPH}`;
}

export function spokenCoins(amount: number): string {
  return `${Math.round(amount)} ${WALLET.currency}`;
}

export function tipPanel(
  tip: TipKind,
  amount: number,
  combo: number,
  detail: { airTime?: number; shortcutName?: string } = {},
): TipPanel {
  const label = TIPS[tip].label.toUpperCase();
  const airTime = detail.airTime ?? 0;
  const timedLabel = tip === "air" && airTime > 0 ? `${label} ${airTime.toFixed(1)} s` : label;
  const title = tip === "shortcut" ? (detail.shortcutName?.toUpperCase() ?? label) : timedLabel;
  return { key: tip, title, value: `+${formatMoney(amount)}`, combo };
}

const RATING_LABELS: Record<FareRating, string> = {
  speedy: "SPEEDY",
  normal: "NORMAL",
  slow: "SLOW",
};

export function ratingLabel(rating: FareRating): string {
  return RATING_LABELS[rating];
}

export function formatRank(rank: number, ranked: number): string {
  return ranked > 0 ? `#${rank} of ${ranked}` : "–";
}

export function itemName(item: ItemId): string {
  return ITEMS[item].name;
}

export interface PoachNotice {
  lines: string[];
  tone: "good" | "bad";
}

export interface PoachFacts {
  net: number;
  victim: number;
  tip: number;
  bounty: number;
  instant?: boolean;
  queued?: boolean;
  revenge?: number;
}

export function poachNotice(
  event: PoachFacts,
  selfNet: number,
  nameOf: (net: number) => string,
): PoachNotice | undefined {
  if (event.net === selfNet) {
    const verb = event.instant ? "YOINKED" : "POACHED";
    const lines = [`${verb}! +${formatMoney(event.tip)}`];
    if (event.queued) lines.push("QUEUED IN BACK SEAT");
    if (event.bounty > 0) lines.push(`+${formatMoney(event.bounty)} BOUNTY`);
    if (event.revenge && event.revenge > 0) lines.push(`+${formatMoney(event.revenge)} REVENGE`);
    return { lines, tone: "good" };
  }
  if (event.victim === selfNet) {
    const line = event.instant
      ? `Passenger yoinked by ${nameOf(event.net)}!`
      : `Passenger stolen by ${nameOf(event.net)}!`;
    return { lines: [line], tone: "bad" };
  }
  return undefined;
}

export interface ShakedownFacts {
  net: number;
  victim: number;
  money: number;
  coins: number;
}

export function shakedownNotice(
  event: ShakedownFacts,
  selfNet: number,
  nameOf: (net: number) => string,
): PoachNotice | undefined {
  if (event.net === selfNet) {
    return {
      lines: ["SHAKEDOWN!", `+${formatMoney(event.money)}`, `+${formatCoins(event.coins)}`],
      tone: "good",
    };
  }
  if (event.victim === selfNet) {
    return { lines: [`SHAKEN DOWN by ${nameOf(event.net)}!`], tone: "bad" };
  }
  return undefined;
}

export interface ArrestFacts {
  net: number;
  victim: number;
  tip: number;
}

export function arrestNotice(
  event: ArrestFacts,
  selfNet: number,
  nameOf: (net: number) => string,
  precinctName: string,
): PoachNotice | undefined {
  if (event.net === selfNet) {
    return {
      lines: ["🚔 BUSTED!", `+${formatMoney(event.tip)}`, `Haul to ${precinctName}!`],
      tone: "good",
    };
  }
  if (event.victim === selfNet) {
    return { lines: [`🚔 BUSTED by ${nameOf(event.net)}!`], tone: "bad" };
  }
  return undefined;
}

export function shortAttribution(full: string): string {
  const [first, ...rest] = full.split(";");
  return rest.length > 0 ? `${first!.trim()} · more credits in the pause menu` : full;
}

type Accounts = Pick<Platform, "allowsOwnAccounts">;

export function guestKeepPrompt(accounts: Accounts): string | undefined {
  return accounts.allowsOwnAccounts
    ? "Register to keep your cabs on any device and join the leaderboard."
    : undefined;
}

export function guestLoginHint(accounts: Accounts): string | undefined {
  return accounts.allowsOwnAccounts
    ? "Playing as a guest. Log in from the garage to keep scores."
    : undefined;
}
