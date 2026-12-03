import { EquirectangularReflectionMapping, LinearFilter, SRGBColorSpace, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadSky } from "./sky.ts";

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

describe("loadSky", () => {
  describe("with the desktop size", () => {
    it("fetches the 4096 panorama", async () => {
      const { load, urls } = loader();
      await loadSky({ skyTexture: 4096 }, load);
      expect(urls).toEqual(["/textures/sky-4096.ktx2"]);
    });
  });

  describe("with a phone or low size", () => {
    it("fetches the 2048 panorama", async () => {
      const { load, urls } = loader();
      await loadSky({ skyTexture: 2048 }, load);
      expect(urls).toEqual(["/textures/sky-2048.ktx2"]);
    });
  });

  describe("when the panorama loads", () => {
    it("maps it as an sRGB equirect", async () => {
      const { load } = loader();
      const texture = await loadSky({ skyTexture: 2048 }, load);
      expect(texture.mapping).toBe(EquirectangularReflectionMapping);
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      expect(texture.flipY).toBe(false);
      expect(texture.minFilter).toBe(LinearFilter);
    });
  });
});
