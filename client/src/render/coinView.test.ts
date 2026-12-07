import type { CoinSite } from "@taxiworld/shared";
import type { InstancedMesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoinView } from "./coinView.ts";
import { FxDirector } from "./vfx/fxDirector.ts";

const site = {
  index: 0,
  kind: "major",
  anchor: [0, 0],
  heading: 0,
  coins: [{ x: 1, y: 2, z: 1 }],
} as unknown as CoinSite;

function coinMatrix(reducedMotion: boolean, time: number): number[] {
  const view = new CoinView([site], reducedMotion);
  view.update({ time, groups: [{ site: 0, mask: 1 }], hidden: () => false });
  const mesh = view.root.children.find((child) => (child as InstancedMesh).isInstancedMesh);
  const matrix = Array.from((mesh as InstancedMesh).instanceMatrix.array.slice(0, 16));
  view.dispose();
  return matrix;
}

describe("CoinView", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("with full motion", () => {
    it("spins and bobs over time", () => {
      expect(coinMatrix(false, 0)).not.toEqual(coinMatrix(false, 0.7));
    });
  });

  describe("with reduced motion", () => {
    it("holds the coin still", () => {
      expect(coinMatrix(true, 0)).toEqual(coinMatrix(true, 0.7));
    });
  });

  describe("with the eye at distance", () => {
    const row = (x: number, count = 40): CoinSite =>
      ({
        index: 1,
        kind: "major",
        anchor: [x, 0],
        heading: 0,
        coins: Array.from({ length: count }, (_, i) => ({ x: x + i * 0.1, y: 0, z: 1 })),
      }) as unknown as CoinSite;

    const drawn = (view: CoinView): number =>
      (
        view.root.children.find(
          (child) => (child as InstancedMesh).isInstancedMesh,
        ) as InstancedMesh
      ).count;

    const frame = {
      time: 0,
      groups: [{ site: 0, mask: 2 ** 40 - 1 }],
      hidden: () => false,
      eye: { x: 0, y: 0, z: 0 },
    };

    it("draws every coin close by", () => {
      const view = new CoinView([row(10)], false);
      view.update(frame);
      expect(drawn(view)).toBe(40);
    });

    it("thins the coins further out", () => {
      const view = new CoinView([row(200)], false);
      view.update(frame);
      expect(drawn(view)).toBeGreaterThan(0);
      expect(drawn(view)).toBeLessThan(40);
    });

    it("drops the coins out of sight", () => {
      const view = new CoinView([row(500)], false);
      view.update(frame);
      expect(drawn(view)).toBe(0);
    });

    describe("under a spent effect budget", () => {
      it("still draws every coin within 150 m", () => {
        const view = new CoinView([row(140)], false);
        const director = new FxDirector({ calls: 0, triangles: 0 }, false);
        director.measure(view.root, "coins");
        view.update(frame);
        director.resolve();
        view.update(frame);
        expect(drawn(view)).toBe(40);
      });
    });
  });

  describe("without shadows", () => {
    const casts = (shadows: boolean): boolean[] => {
      const view = new CoinView([site], false, 1, shadows);
      return view.root.children
        .filter((child) => (child as InstancedMesh).isInstancedMesh)
        .map((child) => child.castShadow);
    };

    it("casts none", () => {
      expect(casts(false).every((cast) => !cast)).toBe(true);
    });

    it("casts from the coins with them", () => {
      expect(casts(true)).toContain(true);
    });
  });
});
