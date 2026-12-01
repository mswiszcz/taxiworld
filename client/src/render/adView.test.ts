import { afterEach, describe, expect, it, vi } from "vitest";
import { InstancedMesh, Texture } from "three";
import type { AdSlot } from "@taxiworld/shared";
import { AdView, type TextureLoad } from "./adView.ts";

const slots: AdSlot[] = [
  { id: 1, kind: "billboard", position: [0, 0], heading: 0 },
  { id: 2, kind: "post", position: [20, 0], heading: 0 },
  { id: 3, kind: "wall", position: [40, 0], heading: 0 },
];

const flat = () => 0;
const okLoad: TextureLoad = () => Promise.resolve(new Texture());

const countOf = (view: AdView, key: string): number | undefined => {
  const mesh = view.group.getObjectByName(key);
  return mesh instanceof InstancedMesh ? mesh.count : undefined;
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AdView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("with no assignments", () => {
    it("shows every slot on the placeholder face", () => {
      const view = new AdView(slots, flat, okLoad);
      expect(countOf(view, "billboard:")).toBe(1);
      expect(countOf(view, "post:")).toBe(2);
      expect(countOf(view, "wall:")).toBe(1);
    });
  });

  describe("when ads are applied", () => {
    it("puts each slot on its creative face", () => {
      const view = new AdView(slots, flat, okLoad);
      view.apply([
        [1, "neon"],
        [2, "neon"],
        [3, "bank"],
      ]);
      expect(countOf(view, "billboard:neon")).toBe(1);
      expect(countOf(view, "post:neon")).toBe(2);
      expect(countOf(view, "wall:bank")).toBe(1);
      expect(countOf(view, "billboard:")).toBeUndefined();
    });

    it("keeps slots missing from a partial update", () => {
      const view = new AdView(slots, flat, okLoad);
      view.apply([
        [1, "neon"],
        [3, "bank"],
      ]);
      view.apply([[1, "sun"]]);
      expect(countOf(view, "billboard:sun")).toBe(1);
      expect(countOf(view, "wall:bank")).toBe(1);
      expect(countOf(view, "billboard:neon")).toBeUndefined();
    });

    it("ignores unknown slot ids", () => {
      const view = new AdView(slots, flat, okLoad);
      view.apply([[99, "neon"]]);
      expect(countOf(view, "billboard:neon")).toBeUndefined();
      expect(countOf(view, "billboard:")).toBe(1);
    });

    it("ignores malformed creative ids", () => {
      const view = new AdView(slots, flat, okLoad);
      view.apply([[1, "Not A Creative"]]);
      expect(countOf(view, "billboard:Not A Creative")).toBeUndefined();
      expect(countOf(view, "billboard:")).toBe(1);
    });

    it("loads each creative once across applies", () => {
      const load = vi.fn(okLoad);
      const view = new AdView(slots, flat, load);
      view.apply([[1, "neon"]]);
      view.apply([[2, "neon"]]);
      view.apply([[1, "neon"]]);
      expect(load).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a creative fails to load", () => {
    it("keeps the placeholder face without throwing", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const failing: TextureLoad = () => Promise.reject(new Error("offline"));
      const view = new AdView(slots, flat, failing);
      expect(() => view.apply([[1, "neon"]])).not.toThrow();
      await flush();
      expect(countOf(view, "billboard:neon")).toBe(1);
    });
  });

  describe("when disposed", () => {
    it("empties the group", () => {
      const view = new AdView(slots, flat, okLoad);
      view.apply([[1, "neon"]]);
      view.dispose();
      expect(view.group.children).toHaveLength(0);
    });
  });
});
