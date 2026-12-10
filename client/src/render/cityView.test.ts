import { CompressedTexture, Group } from "three";
import { describe, expect, it, vi } from "vitest";
import { loadCityAssets } from "./cityView.ts";
import { loadKtx2 } from "./ktx2.ts";
import { selectQuality } from "./quality.ts";

vi.mock(import("./assets.ts"), async (original) => ({
  ...(await original()),
  loadModel: () => Promise.resolve(new Group()),
}));
vi.mock(import("./ktx2.ts"), async (original) => ({
  ...(await original()),
  loadKtx2: vi.fn((url: string) =>
    Promise.resolve(Object.assign(new CompressedTexture([], 1, 1), { name: url })),
  ),
}));

describe("loadCityAssets", () => {
  describe("with the phone profile", () => {
    it("loads the roof pack at its size", async () => {
      const assets = await loadCityAssets(
        selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 }),
        Infinity,
      );
      expect(vi.mocked(loadKtx2)).toHaveBeenCalledWith("/textures/surface/roofs-512.ktx2");
      expect(assets.roofSurfaces.name).toBe("/textures/surface/roofs-512.ktx2");
    });

    it("loads the facade maps at its tile", async () => {
      const assets = await loadCityAssets(
        selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 }),
        Infinity,
      );
      expect(assets.facadeMaps.name).toBe("/textures/facade/maps-256.ktx2");
    });

    it("loads the landmark atlas at twice the prop atlas size", async () => {
      const assets = await loadCityAssets(
        selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 }),
        Infinity,
      );
      expect(vi.mocked(loadKtx2)).toHaveBeenCalledWith("/textures/landmarks_atlas-1024.ktx2");
      expect(assets.landmarkAtlas.name).toBe("/textures/landmarks_atlas-1024.ktx2");
    });
  });

  describe("with the low profile", () => {
    it("loads the wall layers at 256", async () => {
      const assets = await loadCityAssets(
        selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 }),
        Infinity,
      );
      expect(assets.wallRelief.name).toBe("/textures/surface/walls-256.ktx2");
      expect(vi.mocked(loadKtx2)).not.toHaveBeenCalledWith("/textures/surface/wallrelief-256.ktx2");
      expect(assets.wallDetail.name).toBe("/textures/surface/walldetail-256.ktx2");
    });
  });

  describe("with a 4096 limit on desktop", () => {
    it("loads the 256 facade maps", async () => {
      const assets = await loadCityAssets(
        selectQuality({ coarsePointer: false, memoryGb: 8, cores: 8 }),
        4096,
      );
      expect(assets.facadeMaps.name).toBe("/textures/facade/maps-256.ktx2");
    });
  });
});

import type { Area } from "@taxiworld/shared";
import { isOpenGround } from "./cityView.ts";

describe("isOpenGround", () => {
  const square = (kind: Area["kind"], from: number, to: number): Area => ({
    kind,
    polygon: [
      [from, from],
      [to, from],
      [to, to],
      [from, to],
    ],
  });

  it("is open ground inside a park away from asphalt", () => {
    expect(isOpenGround([square("park", 0, 10)], () => false, 5, 5)).toBe(true);
  });

  it("is not open ground on asphalt inside a park", () => {
    expect(isOpenGround([square("park", 0, 10)], () => true, 5, 5)).toBe(false);
  });

  it("is not open ground on a plaza, in water or off every park", () => {
    const areas = [square("park", 0, 10), square("plaza", 20, 30), square("water", 40, 50)];
    expect(isOpenGround(areas, () => false, 25, 25)).toBe(false);
    expect(isOpenGround(areas, () => false, 45, 45)).toBe(false);
    expect(isOpenGround(areas, () => false, 5, 25)).toBe(false);
  });

  it("lets a plaza or water overlap win over a park", () => {
    const areas = [square("park", 0, 10), square("plaza", 0, 10)];
    expect(isOpenGround(areas, () => false, 5, 5)).toBe(false);
  });
});
