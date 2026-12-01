import { describe, expect, it } from "vitest";
import {
  ledgerLabel,
  pendingRefunds,
  refundRequestState,
  type RefundRequest,
} from "./adminActions.ts";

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

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

const PENDING: RefundRequest = { amountPence: 2000, requestId: "id-1" };

describe("when the page reloads mid-refund", () => {
  it("keeps the request id", () => {
    const storage = memoryStorage();
    pendingRefunds(() => storage).set("adv-1", PENDING);

    const reloaded = pendingRefunds(() => storage);
    const retry = refundRequestState(reloaded.get("adv-1"), 2000, sequence("id-2"));

    expect(retry.requestId).toBe("id-1");
  });

  it("keeps requests per advertiser", () => {
    const storage = memoryStorage();
    const pending = pendingRefunds(() => storage);
    pending.set("adv-1", PENDING);

    expect(pending.get("adv-2")).toBeNull();
    expect(pending.get("adv-1")).toEqual(PENDING);
  });
});

describe("when a refund finishes", () => {
  it("forgets the request", () => {
    const storage = memoryStorage();
    const pending = pendingRefunds(() => storage);
    pending.set("adv-1", PENDING);

    pending.finish("adv-1", "id-1");

    expect(pending.get("adv-1")).toBeNull();
  });

  describe("with another request id", () => {
    it("keeps the pending one", () => {
      const storage = memoryStorage();
      const pending = pendingRefunds(() => storage);
      pending.set("adv-1", PENDING);

      pending.finish("adv-1", "id-other");

      expect(pending.get("adv-1")).toEqual(PENDING);
    });
  });
});

describe("with malformed stored data", () => {
  it.each(["not json", "{}", '{"amountPence":"2000","requestId":"id-1"}', "null"])(
    "ignores %s",
    (raw) => {
      const storage = memoryStorage();
      storage.setItem("taxiworld.ads.refund.adv-1", raw);

      expect(pendingRefunds(() => storage).get("adv-1")).toBeNull();
    },
  );
});

describe("without usable storage", () => {
  it("works without remembering", () => {
    const pending = pendingRefunds(() => {
      throw new Error("blocked");
    });

    expect(() => pending.set("adv-1", PENDING)).not.toThrow();
    expect(() => pending.finish("adv-1", "id-1")).not.toThrow();
    expect(pending.get("adv-1")).toBeNull();
  });
});
