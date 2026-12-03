export type DoubleCoinsOutcome =
  { kind: "claimed"; wallet: number } | { kind: "unavailable" } | { kind: "claimFailed" };

export type DoubleCoinsMiss = Exclude<DoubleCoinsOutcome, { kind: "claimed" }>;

const MISS_NOTICES: Readonly<Record<DoubleCoinsMiss["kind"], string>> = {
  unavailable: "No ad available right now",
  claimFailed: "Couldn't add your bonus. Try again later.",
};

export function doubleCoinsNotice(outcome: DoubleCoinsMiss): string {
  return MISS_NOTICES[outcome.kind];
}

export function claimableBonus(
  bonus: string | undefined,
  adsAvailable: boolean,
): string | undefined {
  return bonus && adsAvailable ? bonus : undefined;
}

export async function doubleCoins(
  watch: () => Promise<boolean>,
  claim: () => Promise<number>,
): Promise<DoubleCoinsOutcome> {
  if (!(await watch())) return { kind: "unavailable" };
  try {
    return { kind: "claimed", wallet: await claim() };
  } catch {
    return { kind: "claimFailed" };
  }
}
