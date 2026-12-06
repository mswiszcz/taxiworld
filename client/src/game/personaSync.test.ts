import { defaultPersona, encodePersona, type Persona, type ShopState } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { PersonaSync, type PersonaSyncOptions } from "./personaSync.ts";

const MALE = defaultPersona("male");
const FEMALE = defaultPersona("female");
const BLUE: Persona = { ...MALE, skin: 5 };

function shopWith(persona: string | null): ShopState {
  return {
    balance: 100,
    owned: [],
    tuning: { cabbie: {}, roadster: {}, hatch: {} },
    cosmetics: {},
    parts: { cabbie: {}, roadster: {}, hatch: {} },
    plate: null,
    persona,
  };
}

interface Call {
  persona: string;
  resolve(shop: ShopState): void;
  reject(error: Error): void;
}

function harness(options: { account?: boolean; unsaved?: boolean; persona?: Persona } = {}) {
  const calls: Call[] = [];
  const put = vi.fn(
    (persona: string) =>
      new Promise<ShopState>((resolve, reject) => calls.push({ persona, resolve, reject })),
  );
  const stored: [string, boolean][] = [];
  const shown: string[] = [];
  const failed = vi.fn();
  const sync: PersonaSyncOptions = {
    persona: encodePersona(options.persona ?? MALE),
    unsaved: options.unsaved ?? false,
    put: options.account === false ? undefined : put,
    store: (persona, unsaved) => stored.push([persona, unsaved]),
    show: (persona) => shown.push(persona),
    failed,
  };
  return { sync: new PersonaSync(sync), calls, put, stored, shown, failed };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("PersonaSync", () => {
  describe("when done", () => {
    it("stores the persona at once", () => {
      const { sync, stored, shown } = harness();
      sync.done(FEMALE);
      expect(stored).toEqual([[encodePersona(FEMALE), false]]);
      expect(shown).toEqual([encodePersona(FEMALE)]);
    });

    it("puts it on the account", () => {
      const { sync, put } = harness();
      sync.done(FEMALE);
      expect(put).toHaveBeenCalledWith(encodePersona(FEMALE));
    });

    it("keeps the mark clear on success", async () => {
      const { sync, calls, stored } = harness();
      sync.done(FEMALE);
      calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
      await settled();
      expect(stored.at(-1)).toEqual([encodePersona(FEMALE), false]);
    });

    it("takes the server's sanitised copy", async () => {
      const { sync, calls, shown } = harness();
      sync.done(FEMALE);
      calls[0]!.resolve(shopWith(encodePersona(BLUE)));
      await settled();
      expect(sync.persona).toBe(encodePersona(BLUE));
      expect(shown.at(-1)).toBe(encodePersona(BLUE));
    });
  });

  describe("when the put fails", () => {
    it("keeps the local persona", async () => {
      const { sync, calls } = harness();
      sync.done(FEMALE);
      calls[0]!.reject(new Error("offline"));
      await settled();
      expect(sync.persona).toBe(encodePersona(FEMALE));
    });

    it("marks it unsaved and tells", async () => {
      const { sync, calls, stored, failed } = harness();
      sync.done(FEMALE);
      calls[0]!.reject(new Error("offline"));
      await settled();
      expect(stored.at(-1)).toEqual([encodePersona(FEMALE), true]);
      expect(failed).toHaveBeenCalledOnce();
    });
  });

  describe("when a shop state arrives", () => {
    describe("with an unsaved persona", () => {
      it("puts the local one again", () => {
        const { sync, put } = harness({ unsaved: true });
        sync.shop(shopWith(encodePersona(FEMALE)));
        expect(put).toHaveBeenCalledWith(encodePersona(MALE));
      });

      it("clears the mark on success", async () => {
        const { sync, calls, stored } = harness({ unsaved: true });
        sync.shop(shopWith(encodePersona(FEMALE)));
        calls[0]!.resolve(shopWith(encodePersona(MALE)));
        await settled();
        expect(stored).toEqual([[encodePersona(MALE), false]]);
      });

      it("keeps the mark on failure", async () => {
        const { sync, calls, stored } = harness({ unsaved: true });
        sync.shop(shopWith(null));
        calls[0]!.reject(new Error("offline"));
        await settled();
        expect(stored).toEqual([[encodePersona(MALE), true]]);
      });
    });

    describe("with a server persona", () => {
      it("replaces the local one", () => {
        const { sync, put, stored, shown } = harness();
        sync.shop(shopWith(encodePersona(FEMALE)));
        expect(put).not.toHaveBeenCalled();
        expect(stored).toEqual([[encodePersona(FEMALE), false]]);
        expect(shown).toEqual([encodePersona(FEMALE)]);
      });

      it("does nothing when they match", () => {
        const { sync, put, stored } = harness();
        sync.shop(shopWith(encodePersona(MALE)));
        expect([put.mock.calls.length, stored.length]).toEqual([0, 0]);
      });
    });

    describe("without a server persona", () => {
      it.each([null, "garbage"])("puts the local one (%j)", (persona) => {
        const { sync, put } = harness();
        sync.shop(shopWith(persona));
        expect(put).toHaveBeenCalledWith(encodePersona(MALE));
      });
    });

    describe("while a save runs", () => {
      it("ignores the older server copy", async () => {
        const { sync, calls, shown } = harness();
        sync.done(FEMALE);
        sync.shop(shopWith(encodePersona(MALE)));
        calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
        await settled();
        expect(sync.persona).toBe(encodePersona(FEMALE));
        expect(shown).toEqual([encodePersona(FEMALE)]);
      });
    });
  });

  describe("with saves in a row", () => {
    it("runs one put at a time", () => {
      const { sync, put } = harness();
      sync.done(FEMALE);
      sync.done(BLUE);
      expect(put).toHaveBeenCalledOnce();
    });

    it("sends only the newest next", async () => {
      const { sync, calls } = harness();
      sync.done(FEMALE);
      sync.done(BLUE);
      sync.done(MALE);
      calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
      await settled();
      expect(calls.map((call) => call.persona)).toEqual([
        encodePersona(FEMALE),
        encodePersona(MALE),
      ]);
    });

    it("ignores a stale response", async () => {
      const { sync, calls, stored } = harness();
      sync.done(FEMALE);
      sync.done(BLUE);
      calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
      await settled();
      expect(sync.persona).toBe(encodePersona(BLUE));
      expect(stored.at(-1)).toEqual([encodePersona(BLUE), false]);
    });

    it("ignores a stale failure", async () => {
      const { sync, calls, failed } = harness();
      sync.done(FEMALE);
      sync.done(BLUE);
      calls[0]!.reject(new Error("offline"));
      await settled();
      expect(failed).not.toHaveBeenCalled();
      calls[1]!.resolve(shopWith(encodePersona(BLUE)));
      await settled();
      expect(sync.persona).toBe(encodePersona(BLUE));
    });
  });

  describe("without an account", () => {
    it("never calls the route", () => {
      const { sync, put, stored } = harness({ account: false });
      sync.done(FEMALE);
      sync.shop(shopWith(null));
      sync.shop(shopWith(encodePersona(BLUE)));
      expect(put).not.toHaveBeenCalled();
      expect(stored).toEqual([[encodePersona(FEMALE), false]]);
    });
  });
});
