import type { Shortcut, ShortcutGate, Vec2 } from "@taxiworld/shared";
import { Sprite, type SpriteMaterial } from "three";
import { afterAll, describe, expect, it, vi } from "vitest";
import { ShortcutMarkers, shortcutLayout } from "./shortcutMarkers.ts";

const height = (x: number, y: number): number => x / 100 + y / 10;

function gateAt([x, y]: Vec2): ShortcutGate {
  return { left: [x, y + 3], right: [x, y - 3] };
}

function shortcut(name: string, stops: Vec2[]): Shortcut {
  return {
    id: name.toLowerCase().replace(" ", "-"),
    name,
    path: stops,
    gates: stops.map(gateAt),
    maxSeconds: 10,
  };
}

const dash = shortcut("Jubilee Dash", [
  [0, 0],
  [100, 0],
]);
const court = shortcut("Somerset Court", [
  [200, 50],
  [250, 50],
  [300, 50],
]);

describe("shortcutLayout", () => {
  describe("without shortcuts", () => {
    it("places nothing", () => {
      expect(shortcutLayout([], height)).toEqual({ signs: [], posts: [] });
    });
  });

  describe("with a two-gate shortcut", () => {
    const layout = shortcutLayout([dash], height);

    it("signs both ends with the name", () => {
      expect(layout.signs.map(({ title, x, y }) => [title, x, y])).toEqual([
        ["JUBILEE DASH", 0, 0],
        ["JUBILEE DASH", 100, 0],
      ]);
    });

    it("lifts each sign above its ground", () => {
      const [, far] = layout.signs;
      expect(far!.z).toBeGreaterThan(height(100, 0) + 4);
    });

    it("posts both ends of each gate", () => {
      expect(layout.posts.map(({ x, y, z }) => [x, y, z])).toEqual([
        [0, 3, height(0, 3)],
        [0, -3, height(0, -3)],
        [100, 3, height(100, 3)],
        [100, -3, height(100, -3)],
      ]);
    });
  });

  describe("with a checkpoint gate", () => {
    const layout = shortcutLayout([court], height);

    it("signs only the end gates", () => {
      expect(layout.signs.map(({ x }) => x)).toEqual([200, 300]);
    });

    it("posts the checkpoint too", () => {
      expect(layout.posts.map(({ x }) => x)).toEqual([200, 200, 250, 250, 300, 300]);
    });
  });

  describe("with a gate wider than its deck", () => {
    const deck = (x: number, y: number): number => (Math.abs(y) <= 1.5 ? 12 : height(x, y));
    const layout = shortcutLayout([dash], deck);

    it("stands the posts on the deck", () => {
      for (const { y, z } of layout.posts) {
        expect(Math.abs(y)).toBeLessThanOrEqual(1.5);
        expect(z).toBe(12);
      }
    });

    it("keeps each post on its own side", () => {
      expect(layout.posts.map(({ y }) => Math.sign(y))).toEqual([1, -1, 1, -1]);
    });
  });

  describe("with several shortcuts", () => {
    it("signs each by its own name", () => {
      const titles = shortcutLayout([dash, court], height).signs.map(({ title }) => title);
      expect(titles).toEqual(["JUBILEE DASH", "JUBILEE DASH", "SOMERSET COURT", "SOMERSET COURT"]);
    });
  });
});

describe("ShortcutMarkers", () => {
  const fakeContext = (): CanvasRenderingContext2D => {
    const context: unknown = new Proxy({}, { get: () => () => context, set: () => true });
    return context as CanvasRenderingContext2D;
  };

  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: fakeContext }),
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  describe("with several shortcuts", () => {
    const markers = new ShortcutMarkers([dash, court], height, new Map(), false);
    const signs = markers.root.children.filter((child): child is Sprite => child instanceof Sprite);
    const materials = [...new Set(signs.map((sign) => sign.material))];

    it("shares one sign material per shortcut", () => {
      expect(signs).toHaveLength(4);
      expect(materials).toHaveLength(2);
      expect(signs[0]!.material).toBe(signs[1]!.material);
    });

    it("disposes each material once", () => {
      const spies = materials.flatMap((material: SpriteMaterial) => [
        vi.spyOn(material, "dispose"),
        vi.spyOn(material.map!, "dispose"),
      ]);
      markers.dispose();
      for (const spy of spies) expect(spy).toHaveBeenCalledOnce();
    });
  });
});
