import { SRGBColorSpace, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadVehicleAtlas } from "./vehicleAtlas.ts";

function loader(): { load: (url: string) => Promise<Texture>; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    load: (url) => {
      urls.push(url);
      return Promise.resolve(new Texture());
    },
  };
}

describe("loadVehicleAtlas", () => {
  describe("with the desktop and phone size", () => {
    it("fetches the 512 atlas", async () => {
      const { load, urls } = loader();
      await loadVehicleAtlas({ vehicleAtlas: 512, anisotropy: 16 }, load);
      expect(urls).toEqual(["/textures/vehicles-512.ktx2"]);
    });
  });

  describe("with the low size", () => {
    it("fetches the 256 atlas", async () => {
      const { load, urls } = loader();
      await loadVehicleAtlas({ vehicleAtlas: 256, anisotropy: 2 }, load);
      expect(urls).toEqual(["/textures/vehicles-256.ktx2"]);
    });
  });

  describe("when the atlas loads", () => {
    it("samples it with glTF uvs in sRGB", async () => {
      const { load } = loader();
      const texture = await loadVehicleAtlas({ vehicleAtlas: 512, anisotropy: 4 }, load);
      expect(texture.flipY).toBe(false);
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      expect(texture.anisotropy).toBe(4);
    });
  });

  describe("when the load fails", () => {
    it("rejects with the same error", async () => {
      const failure = new Error("network");
      const load = () => Promise.reject(failure);
      await expect(loadVehicleAtlas({ vehicleAtlas: 512, anisotropy: 4 }, load)).rejects.toBe(
        failure,
      );
    });
  });
});
