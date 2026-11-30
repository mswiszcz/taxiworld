import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadView, nextView, saveView } from "./cameraView.ts";

function stubStorage(store = new Map<string, string>()) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  return store;
}

function stubBrokenStorage() {
  const fail = () => {
    throw new Error("denied");
  };
  vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
}

afterEach(() => vi.unstubAllGlobals());

describe("nextView", () => {
  it("wraps from cockpit back to close", () => {
    expect(nextView("cockpit")).toBe("close");
  });
});

describe("loadView", () => {
  describe("with a stored view", () => {
    beforeEach(() => stubStorage());

    it("returns the saved view", () => {
      saveView("hood");
      expect(loadView()).toBe("hood");
    });
  });

  describe("without a stored view", () => {
    beforeEach(() => stubStorage());

    it("defaults to close", () => {
      expect(loadView()).toBe("close");
    });
  });

  describe("with a garbage value", () => {
    beforeEach(() => stubStorage(new Map([["taxiworld.camera", '{"x":1}']])));

    it("defaults to close", () => {
      expect(loadView()).toBe("close");
    });
  });

  describe("when storage throws", () => {
    beforeEach(() => stubBrokenStorage());

    it("defaults to close", () => {
      expect(loadView()).toBe("close");
    });

    it("saves without throwing", () => {
      expect(() => saveView("far")).not.toThrow();
    });
  });

  describe("without storage at all", () => {
    it("defaults to close", () => {
      vi.stubGlobal("localStorage", undefined);
      expect(loadView()).toBe("close");
    });
  });
});
