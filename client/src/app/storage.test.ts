import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadGuideArrow,
  loadLoadout,
  loadMuted,
  saveGuideArrow,
  saveLoadout,
  saveMuted,
} from "./storage.ts";

function stubStorage(store = new Map<string, string>()) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
}

function stubBrokenStorage() {
  const fail = () => {
    throw new Error("denied");
  };
  vi.stubGlobal("localStorage", { getItem: fail, setItem: fail, removeItem: fail });
}

afterEach(() => vi.unstubAllGlobals());

describe("loadMuted", () => {
  beforeEach(() => stubStorage());

  describe("without a saved choice", () => {
    it("uses the fallback", () => {
      expect(loadMuted(true)).toBe(true);
      expect(loadMuted(false)).toBe(false);
    });
  });

  describe("with a saved choice", () => {
    it("overrides the fallback", () => {
      saveMuted(false);
      expect(loadMuted(true)).toBe(false);
    });
  });
});

describe("loadGuideArrow", () => {
  describe("without a saved choice", () => {
    beforeEach(() => stubStorage());

    it("keeps the arrow hidden", () => {
      expect(loadGuideArrow()).toBe(false);
    });
  });

  describe("with a saved choice", () => {
    beforeEach(() => stubStorage());

    it("returns the arrow when shown", () => {
      saveGuideArrow(true);
      expect(loadGuideArrow()).toBe(true);
    });

    it("returns it hidden again", () => {
      saveGuideArrow(true);
      saveGuideArrow(false);
      expect(loadGuideArrow()).toBe(false);
    });
  });

  describe("with a garbage value", () => {
    beforeEach(() => stubStorage(new Map([["taxiworld.guideArrow", "{oops"]])));

    it("keeps the arrow hidden", () => {
      expect(loadGuideArrow()).toBe(false);
    });
  });

  describe("when storage throws", () => {
    beforeEach(() => stubBrokenStorage());

    it("keeps the arrow hidden", () => {
      expect(loadGuideArrow()).toBe(false);
    });

    it("saves without throwing", () => {
      expect(() => saveGuideArrow(true)).not.toThrow();
    });
  });
});

describe("loadLoadout", () => {
  beforeEach(() => stubStorage());

  it("keeps the saved London body", () => {
    saveLoadout({ car: "cabbie", driver: "dex", body: "london" });
    expect(loadLoadout().body).toBe("london");
  });

  describe("without a saved body", () => {
    it("uses the hackney", () => {
      localStorage.setItem("taxiworld.loadout", JSON.stringify({ car: "hatch", driver: "dex" }));
      expect(loadLoadout()).toEqual({ car: "hatch", driver: "dex", body: "hackney" });
    });
  });

  describe("with an unknown body", () => {
    it("uses the hackney", () => {
      localStorage.setItem("taxiworld.loadout", JSON.stringify({ body: "limo" }));
      expect(loadLoadout().body).toBe("hackney");
    });
  });
});
