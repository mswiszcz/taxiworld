import { describe, expect, it, vi } from "vitest";
import { LruCache } from "./lruCache.ts";

function cache(capacity = 2) {
  const evicted: string[] = [];
  return { evicted, lru: new LruCache<string, string>(capacity, (value) => evicted.push(value)) };
}

describe("LruCache", () => {
  it("makes a value once per key", () => {
    const { lru } = cache();
    const make = vi.fn(() => "a!");
    lru.get("a", make);
    expect(lru.get("a", make)).toBe("a!");
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("evicts the least recently used value", () => {
    const { lru, evicted } = cache();
    lru.get("a", () => "a!");
    lru.get("b", () => "b!");
    lru.get("a", () => "a?");
    lru.get("c", () => "c!");
    expect(evicted).toEqual(["b!"]);
  });

  it("makes an evicted value again", () => {
    const { lru } = cache(1);
    lru.get("a", () => "a!");
    lru.get("b", () => "b!");
    expect(lru.get("a", () => "a again")).toBe("a again");
  });

  describe("within capacity", () => {
    it("evicts nothing", () => {
      const { lru, evicted } = cache();
      lru.get("a", () => "a!");
      lru.get("b", () => "b!");
      expect(evicted).toEqual([]);
    });
  });
});
