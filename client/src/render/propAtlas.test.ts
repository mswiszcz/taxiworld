import { SRGBColorSpace, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadPropAtlas } from "./propAtlas.ts";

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

describe("loadPropAtlas", () => {
  describe("with the desktop size", () => {
    it("fetches the full 1024 atlas", async () => {
      const { load, urls } = loader();
      await loadPropAtlas({ propAtlas: 1024, anisotropy: 16 }, load);
      expect(urls).toEqual(["/textures/props_atlas-1024.webp"]);
    });
  });

  describe("with a phone or low size", () => {
    it("fetches the downscaled atlas", async () => {
      const { load, urls } = loader();
      await loadPropAtlas({ propAtlas: 256, anisotropy: 2 }, load);
      expect(urls).toEqual(["/textures/props_atlas-256.webp"]);
    });
  });

  describe("when the atlas loads", () => {
    it("samples it with glTF uvs in sRGB", async () => {
      const { load } = loader();
      const texture = await loadPropAtlas({ propAtlas: 512, anisotropy: 4 }, load);
      expect(texture.flipY).toBe(false);
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      expect(texture.anisotropy).toBe(4);
    });
  });
});
