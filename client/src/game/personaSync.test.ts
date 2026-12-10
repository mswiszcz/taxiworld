import {
  defaultPersona,
  encodePersona,
  EMPTY_PROGRESS,
  type Persona,
  type ShopState,
} from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { PersonaSession, PersonaSync, type PersonaSyncOptions } from "./personaSync.ts";

const MALE = defaultPersona("male");
const FEMALE = defaultPersona("female");
const BLUE: Persona = { ...MALE, skin: 5 };
const BOMBER: Persona = { ...MALE, wear: { ...MALE.wear, top: "top_boss" } };
const TANK: Persona = { ...MALE, wear: { ...MALE.wear, top: "top_gym" } };

function shopWith(persona: string | null): ShopState {
  return {
    balance: 100,
    owned: [],
    tuning: {
      cabbie: {},
      roadster: {},
      cruiser: {},
      hatch: {},
      float: {},
      cart: {},
      tuktuk: {},
      icecream: {},
      ecar: {},
      cabrio: {},
      limo: {},
      pickup: {},
    },
    cosmetics: {
      cabbie: {},
      roadster: {},
      cruiser: {},
      hatch: {},
      float: {},
      cart: {},
      tuktuk: {},
      icecream: {},
      ecar: {},
      cabrio: {},
      limo: {},
      pickup: {},
    },
    parts: {
      cabbie: {},
      roadster: {},
      cruiser: {},
      hatch: {},
      float: {},
      cart: {},
      tuktuk: {},
      icecream: {},
      ecar: {},
      cabrio: {},
      limo: {},
      pickup: {},
    },
    plate: null,
    persona,
    progress: EMPTY_PROGRESS,
  };
}

interface Call {
  persona: string;
  resolve(shop: ShopState): void;
  reject(error: Error): void;
}

interface HarnessOptions {
  owner?: string | false;
  unsaved?: boolean;
  persona?: Persona;
  session?: PersonaSession;
}

function harness(options: HarnessOptions = {}) {
  const calls: Call[] = [];
  const put = vi.fn(
    (persona: string) =>
      new Promise<ShopState>((resolve, reject) => calls.push({ persona, resolve, reject })),
  );
  const stored: [string, boolean][] = [];
  const shown: string[] = [];
  const failed = vi.fn();
  const replaced = vi.fn();
  const session = options.session ?? new PersonaSession();
  const owner = options.owner ?? "driver-1";
  const sync: PersonaSyncOptions = {
    persona: encodePersona(options.persona ?? MALE),
    unsaved: options.unsaved ?? false,
    owner: owner === false ? undefined : { id: owner, put },
    session,
    store: (persona, unsaved) => stored.push([persona, unsaved]),
    show: (persona) => shown.push(persona),
    failed,
    replaced,
  };
  return { sync: new PersonaSync(sync), calls, put, stored, shown, failed, replaced, session };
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

    describe("when a save runs", () => {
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

  describe("when saved in this session", () => {
    it("ignores a late shop state", async () => {
      const { sync, calls, put, shown } = harness();
      sync.done(FEMALE);
      calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
      await settled();
      sync.shop(shopWith(encodePersona(MALE)));
      expect(sync.persona).toBe(encodePersona(FEMALE));
      expect(shown).toEqual([encodePersona(FEMALE)]);
      expect(put).toHaveBeenCalledOnce();
    });

    it("ignores a buy that ran alongside", async () => {
      const { sync, calls, session } = harness();
      sync.done(FEMALE);
      calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
      await settled();
      const garage = harness({ session, persona: FEMALE });
      garage.sync.shop(shopWith(encodePersona(MALE)));
      expect(garage.sync.persona).toBe(encodePersona(FEMALE));
      expect(garage.stored).toEqual([]);
    });

    it("still retries an unsaved persona", async () => {
      const { sync, calls, put } = harness();
      sync.done(FEMALE);
      calls[0]!.reject(new Error("offline"));
      await settled();
      sync.shop(shopWith(encodePersona(MALE)));
      expect(put).toHaveBeenLastCalledWith(encodePersona(FEMALE));
    });

    describe("when another account signs in", () => {
      it("adopts that account's persona", () => {
        const { sync, session } = harness();
        sync.done(FEMALE);
        const other = harness({ session, owner: "driver-2", persona: FEMALE });
        other.sync.shop(shopWith(encodePersona(BLUE)));
        expect(other.sync.persona).toBe(encodePersona(BLUE));
      });
    });

    describe("when the account signs out and back", () => {
      it("adopts the account's persona", () => {
        const { sync, session } = harness();
        sync.done(FEMALE);
        harness({ session, owner: false, persona: FEMALE });
        const back = harness({ session, persona: FEMALE });
        back.sync.shop(shopWith(encodePersona(BLUE)));
        expect(back.sync.persona).toBe(encodePersona(BLUE));
      });
    });
  });

  describe("when a session starts after editing", () => {
    function signedIn(server: Persona | null) {
      const guest = harness({ owner: false });
      guest.sync.done(FEMALE);
      const account = harness({ session: guest.session, persona: FEMALE });
      account.sync.shop(shopWith(server && encodePersona(server)));
      return account;
    }

    it("takes the account's persona and tells", () => {
      const { sync, replaced } = signedIn(BLUE);
      expect(sync.persona).toBe(encodePersona(BLUE));
      expect(replaced).toHaveBeenCalledOnce();
    });

    it("tells nothing when they match", () => {
      expect(signedIn(FEMALE).replaced).not.toHaveBeenCalled();
    });

    it("uploads it to a new account", () => {
      const { put, replaced } = signedIn(null);
      expect(put).toHaveBeenCalledWith(encodePersona(FEMALE));
      expect(replaced).not.toHaveBeenCalled();
    });

    it("tells only once", () => {
      const { sync, replaced } = signedIn(BLUE);
      sync.shop(shopWith(encodePersona(MALE)));
      expect(replaced).toHaveBeenCalledOnce();
    });

    it("tells after the screen re-renders", () => {
      const guest = harness({ owner: false });
      guest.sync.done(FEMALE);
      harness({ session: guest.session, persona: FEMALE });
      const again = harness({ session: guest.session, persona: FEMALE });
      again.sync.shop(shopWith(encodePersona(BLUE)));
      expect(again.replaced).toHaveBeenCalledOnce();
    });
  });

  describe("when the account changes during a put", () => {
    function switched(to: string | false) {
      const before = harness({ persona: BOMBER });
      before.sync.done(FEMALE);
      const after = harness({ session: before.session, owner: to, persona: FEMALE });
      return { before, after };
    }

    it("ignores a success after sign-out", async () => {
      const { before, after } = switched(false);
      before.stored.length = 0;
      before.calls[0]!.resolve(shopWith(encodePersona(BLUE)));
      await settled();
      expect(before.stored).toEqual([]);
      expect(before.shown).toEqual([encodePersona(FEMALE)]);
      expect(after.stored).toEqual([]);
    });

    it("ignores a failure after sign-out", async () => {
      const { before } = switched(false);
      before.stored.length = 0;
      before.calls[0]!.reject(new Error("offline"));
      await settled();
      expect(before.stored).toEqual([]);
      expect(before.failed).not.toHaveBeenCalled();
    });

    it("ignores a response after A to B", async () => {
      const { before } = switched("driver-2");
      before.stored.length = 0;
      before.calls[0]!.reject(new Error("offline"));
      await settled();
      expect(before.stored).toEqual([]);
      expect(before.put).toHaveBeenCalledOnce();
    });

    it("sends no queued save", async () => {
      const before = harness();
      before.sync.done(FEMALE);
      before.sync.done(BLUE);
      harness({ session: before.session, owner: false });
      before.calls[0]!.resolve(shopWith(encodePersona(FEMALE)));
      await settled();
      expect(before.put).toHaveBeenCalledOnce();
    });

    it("ignores a late shop state", () => {
      const before = harness();
      harness({ session: before.session, owner: false });
      before.sync.shop(shopWith(encodePersona(BLUE)));
      expect(before.stored).toEqual([]);
      expect(before.put).not.toHaveBeenCalled();
    });
  });

  describe("when a session starts without editing", () => {
    it("takes the account's persona quietly", () => {
      const guest = harness({ owner: false });
      const account = harness({ session: guest.session });
      account.sync.shop(shopWith(encodePersona(BLUE)));
      expect(account.sync.persona).toBe(encodePersona(BLUE));
      expect(account.replaced).not.toHaveBeenCalled();
    });
  });

  describe("with a guest session", () => {
    it("keeps a guest's bought pieces", () => {
      const { sync, stored } = harness({ owner: "guest-1", persona: BOMBER });
      expect(sync.persona).toBe(encodePersona(BOMBER));
      expect(stored).toEqual([]);
    });

    it("saves a guest's persona", () => {
      const { sync, put } = harness({ owner: "guest-1" });
      sync.done(BOMBER);
      expect(put).toHaveBeenCalledWith(encodePersona(BOMBER));
    });

    describe("when the guest signs in after editing", () => {
      it("takes the account's persona and tells", () => {
        const guest = harness({ owner: "guest-1" });
        guest.sync.done(FEMALE);
        const account = harness({ session: guest.session, persona: FEMALE });
        account.sync.shop(shopWith(encodePersona(BLUE)));
        expect(account.sync.persona).toBe(encodePersona(BLUE));
        expect(account.replaced).toHaveBeenCalledOnce();
      });
    });
  });

  describe("without a session", () => {
    it("keeps local edits without a session", () => {
      const { sync, put, stored } = harness({ owner: false });
      sync.done(FEMALE);
      sync.shop(shopWith(null));
      sync.shop(shopWith(encodePersona(BLUE)));
      expect(put).not.toHaveBeenCalled();
      expect(stored).toEqual([[encodePersona(FEMALE), false]]);
    });

    it("stores the default for a paid top", () => {
      const { sync, stored } = harness({ owner: false, persona: BOMBER });
      expect(sync.persona).toBe(encodePersona(MALE));
      expect(stored).toEqual([[encodePersona(MALE), false]]);
    });

    it("keeps a guest's free pieces", () => {
      const { sync, stored } = harness({ owner: false, persona: TANK });
      expect(sync.persona).toBe(encodePersona(TANK));
      expect(stored).toEqual([]);
    });

    it("drops the account's unsaved mark", () => {
      const { stored } = harness({ owner: false, persona: TANK, unsaved: true });
      expect(stored).toEqual([[encodePersona(TANK), false]]);
    });
  });
});
