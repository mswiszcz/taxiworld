import { RepeatWrapping, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadSurfacePack } from "./groundDetail.ts";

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

describe("loadSurfacePack", () => {
  describe("with a desktop ground size", () => {
    it("caps the pack at 512", async () => {
      const { load, urls } = loader();
      await loadSurfacePack("walls", { groundTexture: 1024, anisotropy: 16 }, load);
      expect(urls).toEqual(["/textures/surface/walls-512.ktx2"]);
    });
  });

  describe("with the low ground size", () => {
    it("fetches the 256 pack", async () => {
      const { load, urls } = loader();
      await loadSurfacePack("ground", { groundTexture: 256, anisotropy: 2 }, load);
      expect(urls).toEqual(["/textures/surface/ground-256.ktx2"]);
    });
  });

  describe("when the pack loads", () => {
    it("tiles it and keeps anisotropy", async () => {
      const { load } = loader();
      const texture = await loadSurfacePack("ground", { groundTexture: 512, anisotropy: 4 }, load);
      expect(texture.wrapS).toBe(RepeatWrapping);
      expect(texture.wrapT).toBe(RepeatWrapping);
      expect(texture.anisotropy).toBe(4);
    });
  });
});
