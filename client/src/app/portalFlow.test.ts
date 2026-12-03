import { DEFAULT_PARTY_SETTINGS, GUEST_NAME_PATTERN, PARTY } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api.ts";
import {
  bootDestination,
  pendingGate,
  portalGuestName,
  portalSession,
  roomJoinable,
} from "./portalFlow.ts";
import type { Session } from "./storage.ts";

const guest: Session = {
  token: "guest-t0k",
  user: { id: "g1", username: "SpeedyPearl", guest: true },
};
const account: Session = {
  token: "acc-t0k",
  user: { id: "u1", username: "Cheese_TLNU", guest: false },
};

describe("bootDestination", () => {
  const landing = { kind: "landing" } as const;

  describe("with an invite party", () => {
    it("opens that party", () => {
      expect(bootDestination({ route: landing, invite: "k7qx", instant: true })).toEqual({
        kind: "party",
        code: "K7QX",
      });
    });

    it("opens nothing for a malformed code", () => {
      expect(bootDestination({ route: landing, invite: "nope!", instant: false })).toEqual({
        kind: "party",
        code: null,
      });
    });
  });

  describe("without an invite party", () => {
    it("starts a party when instant", () => {
      expect(bootDestination({ route: landing, invite: null, instant: true })).toEqual({
        kind: "instant",
      });
    });

    it("follows the route otherwise", () => {
      const route = { kind: "party", code: "K7QX" } as const;
      expect(bootDestination({ route, invite: null, instant: false })).toBe(route);
      expect(bootDestination({ route: landing, invite: null, instant: false })).toBe(landing);
    });
  });
});

describe("roomJoinable", () => {
  const members = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `m${index}` }));

  it("is joinable when open with room", () => {
    const state = { settings: DEFAULT_PARTY_SETTINGS, members: members(1) };
    expect(roomJoinable(state)).toBe(true);
  });

  it("is closed when locked", () => {
    const state = { settings: { ...DEFAULT_PARTY_SETTINGS, locked: true }, members: members(1) };
    expect(roomJoinable(state)).toBe(false);
  });

  it("is closed when full", () => {
    const state = { settings: DEFAULT_PARTY_SETTINGS, members: members(PARTY.maxHumans) };
    expect(roomJoinable(state)).toBe(false);
  });

  it("is open one below full", () => {
    const state = { settings: DEFAULT_PARTY_SETTINGS, members: members(PARTY.maxHumans - 1) };
    expect(roomJoinable(state)).toBe(true);
  });
});

describe("portalGuestName", () => {
  it("keeps the stored guest name", () => {
    expect(portalGuestName(guest, "Other", () => "Random")).toBe("SpeedyPearl");
  });

  it("reuses a valid saved name", () => {
    expect(portalGuestName(undefined, "Cabby_99", () => "Random")).toBe("Cabby_99");
  });

  it("ignores an account session", () => {
    expect(portalGuestName(account, "", () => "Random")).toBe("Random");
  });

  it("draws a name for an invalid saved one", () => {
    expect(portalGuestName(undefined, "no spaces!", () => "Random")).toBe("Random");
    expect(portalGuestName(undefined, "")).toMatch(GUEST_NAME_PATTERN);
  });
});

describe("portalSession", () => {
  function signIn(stored: Session | undefined, token: string | null, exchanged?: unknown) {
    const exchange = vi.fn((_token: string, _guest: string | undefined) =>
      exchanged instanceof Error ? Promise.reject(exchanged) : Promise.resolve(account),
    );
    const result = portalSession({ token: () => Promise.resolve(token), exchange, stored });
    return { result, exchange };
  }

  describe("with a platform token", () => {
    it("exchanges it with the guest token", async () => {
      const { result, exchange } = signIn(guest, "cg-jwt");
      await expect(result).resolves.toBe(account);
      expect(exchange).toHaveBeenCalledWith("cg-jwt", "guest-t0k");
    });

    it("sends no guest token for an account", async () => {
      const { result, exchange } = signIn(account, "cg-jwt");
      await expect(result).resolves.toBe(account);
      expect(exchange).toHaveBeenCalledWith("cg-jwt", undefined);
    });

    it("falls back to the guest when rejected", async () => {
      const { result } = signIn(guest, "cg-jwt", new ApiError(401, "Invalid CrazyGames token"));
      await expect(result).resolves.toBe(guest);
    });

    it("drops an account when the server has no game", async () => {
      const { result } = signIn(account, "cg-jwt", new ApiError(404, "Not Found"));
      await expect(result).resolves.toBeUndefined();
    });
  });

  describe("without a platform token", () => {
    it("keeps the guest", async () => {
      const { result, exchange } = signIn(guest, null);
      await expect(result).resolves.toBe(guest);
      expect(exchange).not.toHaveBeenCalled();
    });

    it("drops a stored account", async () => {
      await expect(signIn(account, null).result).resolves.toBeUndefined();
    });

    it("is empty when nothing is stored", async () => {
      await expect(signIn(undefined, null).result).resolves.toBeUndefined();
    });
  });
});

describe("pendingGate", () => {
  function deferred() {
    let resolve!: () => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    return { promise, resolve, reject };
  }

  describe("with nothing pending", () => {
    it("is settled", async () => {
      await expect(pendingGate().settled()).resolves.toBeUndefined();
    });
  });

  it("waits for a pending task", async () => {
    const gate = pendingGate();
    const task = deferred();
    void gate.run(() => task.promise);
    const order: string[] = [];
    const waiting = gate.settled().then(() => order.push("settled"));
    await Promise.resolve();
    order.push("task done");
    task.resolve();
    await waiting;
    expect(order).toEqual(["task done", "settled"]);
  });

  it("waits for every overlapping task", async () => {
    const gate = pendingGate();
    const first = deferred();
    const second = deferred();
    void gate.run(() => first.promise);
    void gate.run(() => second.promise);
    let settled = false;
    const waiting = gate.settled().then(() => (settled = true));
    first.resolve();
    await first.promise;
    await Promise.resolve();
    expect(settled).toBe(false);
    second.resolve();
    await waiting;
    expect(settled).toBe(true);
  });

  describe("when the task fails", () => {
    it("settles and passes the failure to the runner", async () => {
      const gate = pendingGate();
      const task = deferred();
      const run = gate.run(() => task.promise);
      task.reject(new Error("offline"));
      await expect(run).rejects.toThrow("offline");
      await expect(gate.settled()).resolves.toBeUndefined();
    });
  });
});
