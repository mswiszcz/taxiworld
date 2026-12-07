import type { CoinSite } from "@taxiworld/shared";
import type { InstancedMesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoinView } from "./coinView.ts";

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
});
