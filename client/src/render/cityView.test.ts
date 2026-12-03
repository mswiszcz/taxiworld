import {
  BoxGeometry,
  CompressedTexture,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { loadCityAssets, setInstanceMatrix } from "./cityView.ts";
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

describe("setInstanceMatrix", () => {
  describe("when one prop slot changes", () => {
    it("uploads only that instance", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      setInstanceMatrix(mesh, 3, new Matrix4().makeScale(0, 0, 0));
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 48, count: 16 }]);
      expect(mesh.instanceMatrix.version).toBe(1);
    });
  });
});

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
