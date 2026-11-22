import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMuted, saveMuted } from "./storage.ts";

describe("loadMuted", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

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
