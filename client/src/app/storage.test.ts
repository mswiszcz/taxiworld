import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPersona, encodePersona, personaSchema } from "@taxiworld/shared";
import {
  loadGps,
  loadGuideArrow,
  loadLoadout,
  loadMuted,
  saveGps,
  saveGuideArrow,
  saveLoadout,
  saveMuted,
} from "./storage.ts";

const validPersona = encodePersona(defaultPersona("female"));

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

    it("shows the arrow by default", () => {
      expect(loadGuideArrow()).toBe(true);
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

    it("shows the arrow by default", () => {
      expect(loadGuideArrow()).toBe(true);
    });
  });

  describe("when storage throws", () => {
    beforeEach(() => stubBrokenStorage());

    it("shows the arrow by default", () => {
      expect(loadGuideArrow()).toBe(true);
    });

    it("saves without throwing", () => {
      expect(() => saveGuideArrow(true)).not.toThrow();
    });
  });
});

describe("loadLoadout", () => {
  beforeEach(() => stubStorage());

  it("keeps the saved London body", () => {
    saveLoadout({ car: "cabbie", persona: validPersona, body: "london" });
    expect(loadLoadout().body).toBe("london");
  });

  describe("on a first visit", () => {
    it("returns a valid persona", () => {
      expect(personaSchema.safeParse(loadLoadout().persona).success).toBe(true);
    });

    it("returns the same persona on the next call", () => {
      expect(loadLoadout().persona).toBe(loadLoadout().persona);
    });
  });

  describe("with an unsaved persona", () => {
    it("keeps the mark", () => {
      saveLoadout({ car: "cabbie", persona: validPersona, body: "london", personaUnsaved: true });
      expect(loadLoadout().personaUnsaved).toBe(true);
    });

    it("drops a mark that is not true", () => {
      localStorage.setItem(
        "taxiworld.loadout",
        JSON.stringify({ car: "hatch", persona: validPersona, personaUnsaved: "yes" }),
      );
      expect(loadLoadout()).not.toHaveProperty("personaUnsaved");
    });
  });

  describe("with an old driver loadout", () => {
    beforeEach(() =>
      localStorage.setItem("taxiworld.loadout", JSON.stringify({ car: "hatch", driver: "ruby" })),
    );

    it("keeps the car", () => {
      expect(loadLoadout().car).toBe("hatch");
    });

    it("gains a valid persona", () => {
      expect(personaSchema.safeParse(loadLoadout().persona).success).toBe(true);
    });

    it("drops the driver", () => {
      expect(loadLoadout()).not.toHaveProperty("driver");
    });
  });

  describe("with an invalid persona", () => {
    beforeEach(() =>
      localStorage.setItem(
        "taxiworld.loadout",
        JSON.stringify({ car: "hatch", persona: "garbage" }),
      ),
    );

    it("replaces it with a valid one", () => {
      expect(personaSchema.safeParse(loadLoadout().persona).success).toBe(true);
    });
  });

  describe("with a valid persona", () => {
    beforeEach(() =>
      localStorage.setItem(
        "taxiworld.loadout",
        JSON.stringify({ car: "hatch", persona: validPersona }),
      ),
    );

    it("returns the persona untouched", () => {
      expect(loadLoadout().persona).toBe(validPersona);
    });

    it("writes nothing back", () => {
      const setItem = vi.spyOn(localStorage, "setItem");
      loadLoadout();
      expect(setItem).not.toHaveBeenCalled();
    });
  });

  describe("without a saved body", () => {
    it("uses the hackney", () => {
      localStorage.setItem(
        "taxiworld.loadout",
        JSON.stringify({ car: "hatch", persona: validPersona }),
      );
      expect(loadLoadout()).toEqual({ car: "hatch", persona: validPersona, body: "hackney" });
    });
  });

  describe("with an unknown body", () => {
    it("uses the hackney", () => {
      localStorage.setItem("taxiworld.loadout", JSON.stringify({ body: "limo" }));
      expect(loadLoadout().body).toBe("hackney");
    });
  });
});

describe("loadGps", () => {
  describe("without a saved choice", () => {
    beforeEach(() => stubStorage());

    it("keeps GPS on", () => {
      expect(loadGps()).toBe(true);
    });
  });

  describe("with a saved choice", () => {
    beforeEach(() => stubStorage());

    it("returns GPS off", () => {
      saveGps(false);
      expect(loadGps()).toBe(false);
    });

    it("returns it on again", () => {
      saveGps(false);
      saveGps(true);
      expect(loadGps()).toBe(true);
    });
  });

  describe("with a garbage value", () => {
    beforeEach(() => stubStorage(new Map([["taxiworld.gps", "{oops"]])));

    it("keeps GPS on", () => {
      expect(loadGps()).toBe(true);
    });
  });

  describe("when storage throws", () => {
    beforeEach(() => stubBrokenStorage());

    it("keeps GPS on", () => {
      expect(loadGps()).toBe(true);
    });

    it("saves without throwing", () => {
      expect(() => saveGps(false)).not.toThrow();
    });
  });
});
