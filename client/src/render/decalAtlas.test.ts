import { SRGBColorSpace, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadDecalAtlas } from "./decalAtlas.ts";

describe("loadDecalAtlas", () => {
  describe("when the atlas loads", () => {
    it("fetches the one shared 512 page", async () => {
      const urls: string[] = [];
      await loadDecalAtlas({ anisotropy: 8 }, (url) => {
        urls.push(url);
        return Promise.resolve(new Texture());
      });
      expect(urls).toEqual(["/textures/decals_atlas-512.ktx2"]);
    });

    it("samples it with glTF uvs in sRGB at the profile's anisotropy", async () => {
      const texture = await loadDecalAtlas({ anisotropy: 4 }, () => Promise.resolve(new Texture()));
      expect(texture.flipY).toBe(false);
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      expect(texture.anisotropy).toBe(4);
    });
  });
});
