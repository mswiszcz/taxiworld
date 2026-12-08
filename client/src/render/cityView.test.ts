import {
  BoxGeometry,
  type BufferAttribute,
  CompressedTexture,
  Group,
  MeshBasicMaterial,
  Sphere,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { buildBatchedLayer } from "./cityPack.ts";
import { loadCityAssets, releaseStaticCpuData } from "./cityView.ts";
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
  });

  describe("with the low profile", () => {
    it("loads the wall layers at 256", async () => {
      const assets = await loadCityAssets(
        selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 }),
        Infinity,
      );
      expect(assets.wallRelief.name).toBe("/textures/surface/wallrelief-256.ktx2");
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

describe("releaseStaticCpuData", () => {
  it("keeps batch bounds after the upload", () => {
    const far = new BoxGeometry(2, 2, 2).translate(100, 0, 0);
    const batch = buildBatchedLayer([new BoxGeometry(2, 2, 2), far], new MeshBasicMaterial());
    releaseStaticCpuData(batch);
    const position = batch.geometry.getAttribute("position") as BufferAttribute;
    position.onUploadCallback.call(position);
    const sphere = new Sphere();
    expect(batch.getBoundingSphereAt(1, sphere)!.center.x).toBeCloseTo(100);
    expect(sphere.radius).toBeCloseTo(Math.sqrt(3));
  });
});
