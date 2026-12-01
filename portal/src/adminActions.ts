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

const PENDING_REFUND_PREFIX = "taxiworld.ads.refund.";

export interface PendingRefunds {
  get(advertiserId: string): RefundRequest | null;
  set(advertiserId: string, request: RefundRequest): void;
  finish(advertiserId: string, requestId: string): void;
}

function parseRefundRequest(raw: string | null): RefundRequest | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      "amountPence" in value &&
      "requestId" in value &&
      typeof value.amountPence === "number" &&
      typeof value.requestId === "string"
    ) {
      return { amountPence: value.amountPence, requestId: value.requestId };
    }
    return null;
  } catch {
    return null;
  }
}

export function pendingRefunds(getStorage: () => Storage): PendingRefunds {
  const key = (advertiserId: string) => `${PENDING_REFUND_PREFIX}${advertiserId}`;
  const get = (advertiserId: string): RefundRequest | null => {
    try {
      return parseRefundRequest(getStorage().getItem(key(advertiserId)));
    } catch {
      return null;
    }
  };
  return {
    get,
    set(advertiserId, request) {
      try {
        getStorage().setItem(key(advertiserId), JSON.stringify(request));
      } catch {
        return;
      }
    },
    finish(advertiserId, requestId) {
      if (get(advertiserId)?.requestId !== requestId) return;
      try {
        getStorage().removeItem(key(advertiserId));
      } catch {
        return;
      }
    },
  };
}

const LEDGER_LABELS: Record<LedgerReason, string> = {
  topup: "Top-up",
  impressions: "Impressions",
  refund: "Refund",
};

export function ledgerLabel(reason: LedgerReason): string {
  return LEDGER_LABELS[reason];
}
