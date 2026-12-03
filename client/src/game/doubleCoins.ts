import type { PlatformId } from "../platform/platform.ts";

export type DoubleCoinsOutcome = { kind: "claimed"; wallet: number } | { kind: "unavailable" };

export const NO_AD_NOTICE = "No ad available right now";

export function claimableBonus(
  bonus: string | undefined,
  platform: PlatformId,
): string | undefined {
  return bonus && platform !== "web" ? bonus : undefined;
}

export async function doubleCoins(
  watch: () => Promise<boolean>,
  claim: () => Promise<number>,
): Promise<DoubleCoinsOutcome> {
  if (!(await watch())) return { kind: "unavailable" };
  try {
    return { kind: "claimed", wallet: await claim() };
  } catch {
    return { kind: "unavailable" };
  }
}
