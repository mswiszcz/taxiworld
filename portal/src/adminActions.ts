import type { LedgerReason } from "@taxiworld/shared";

export interface RefundRequest {
  amountPence: number;
  requestId: string;
}

export function refundRequestState(
  current: RefundRequest | null,
  amountPence: number,
  createId: () => string,
): RefundRequest {
  if (current !== null && current.amountPence === amountPence) return current;
  return { amountPence, requestId: createId() };
}

const LEDGER_LABELS: Record<LedgerReason, string> = {
  topup: "Top-up",
  impressions: "Impressions",
  refund: "Refund",
};

export function ledgerLabel(reason: LedgerReason): string {
  return LEDGER_LABELS[reason];
}
