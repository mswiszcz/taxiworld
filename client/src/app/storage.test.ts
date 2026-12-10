import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPersona, encodePersona, personaSchema } from "@taxiworld/shared";
import {
  loadAudioSettings,
  loadColorblind,
  loadGps,
  loadGuideArrow,
  loadLoadout,
  saveAudioSettings,
  saveColorblind,
  saveGps,
  saveGuideArrow,
  saveLoadout,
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

describe("loadAudioSettings", () => {
  describe("without a saved choice", () => {
    beforeEach(() => stubStorage());

    it("uses mutedByDefault for master only", () => {
      expect(loadAudioSettings(true)).toEqual({
        master: { enabled: false, volume: 1 },
        music: { enabled: true, volume: 1 },
        sfx: { enabled: true, volume: 1 },
        engine: { enabled: true, volume: 1 },
      });
      expect(loadAudioSettings(false)).toEqual({
        master: { enabled: true, volume: 1 },
        music: { enabled: true, volume: 1 },
        sfx: { enabled: true, volume: 1 },
        engine: { enabled: true, volume: 1 },
      });
    });
  });

  describe("with a saved choice", () => {
    beforeEach(() => stubStorage());

    it("round-trips per-channel settings", () => {
      const custom = {
        master: { enabled: true, volume: 0.8 },
        music: { enabled: false, volume: 0.45 },
        sfx: { enabled: true, volume: 0.6 },
        engine: { enabled: true, volume: 0.3 },
      };
      saveAudioSettings(custom);
      expect(loadAudioSettings(true)).toEqual(custom);
    });
  });

  describe("with a garbage value", () => {
    beforeEach(() => stubStorage(new Map([["taxiworld.audio", "{oops"]])));

    it("falls back to defaults", () => {
      expect(loadAudioSettings(false)).toEqual({
        master: { enabled: true, volume: 1 },
        music: { enabled: true, volume: 1 },
        sfx: { enabled: true, volume: 1 },
        engine: { enabled: true, volume: 1 },
      });
    });
  });

  describe("when storage throws", () => {
    beforeEach(() => stubBrokenStorage());

    it("returns defaults and saves without throwing", () => {
      expect(loadAudioSettings(false).master).toEqual({ enabled: true, volume: 1 });
      expect(() =>
        saveAudioSettings({
          master: { enabled: false, volume: 1 },
          music: { enabled: true, volume: 0.5 },
          sfx: { enabled: true, volume: 0.5 },
          engine: { enabled: true, volume: 0.5 },
        }),
      ).not.toThrow();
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

describe("loadColorblind", () => {
  describe("without a saved choice", () => {
    beforeEach(() => stubStorage());

    it("defaults to off", () => {
      expect(loadColorblind()).toBe(false);
    });
  });

  describe("with a saved choice", () => {
    beforeEach(() => stubStorage());

    it("round-trips true and false", () => {
      saveColorblind(true);
      expect(loadColorblind()).toBe(true);
      saveColorblind(false);
      expect(loadColorblind()).toBe(false);
    });
  });

  describe("with a garbage value", () => {
    beforeEach(() => stubStorage(new Map([["taxiworld.colorblind", "{oops"]])));

    it("falls back to off", () => {
      expect(loadColorblind()).toBe(false);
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
