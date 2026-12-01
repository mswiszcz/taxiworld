import { describe, expect, it } from "vitest";
import { ledgerLabel, refundRequestState, type RefundRequest } from "./adminActions.ts";

const sequence = (...ids: string[]) => {
  const queue = [...ids];
  return () => queue.shift() ?? "exhausted";
};

describe("when refunding the same amount again", () => {
  it("keeps the request id on retry", () => {
    const first = refundRequestState(null, 2000, sequence("id-1", "id-2"));
    const retry = refundRequestState(first, 2000, sequence("id-2"));

    expect(retry.requestId).toBe("id-1");
  });
});

describe("when the refund amount changes", () => {
  it("issues a new request id", () => {
    const first = refundRequestState(null, 2000, sequence("id-1", "id-2"));
    const changed = refundRequestState(first, 1500, sequence("id-2"));

    expect(changed).toEqual({ amountPence: 1500, requestId: "id-2" });
  });
});

describe("when no refund is in flight", () => {
  it("issues a fresh request id", () => {
    const afterSuccess: RefundRequest | null = null;
    const next = refundRequestState(afterSuccess, 2000, sequence("id-3"));

    expect(next.requestId).toBe("id-3");
  });
});

describe("when labelling ledger reasons", () => {
  it.each([
    ["topup", "Top-up"],
    ["impressions", "Impressions"],
    ["refund", "Refund"],
  ] as const)("labels %s as %s", (reason, label) => {
    expect(ledgerLabel(reason)).toBe(label);
  });
});
