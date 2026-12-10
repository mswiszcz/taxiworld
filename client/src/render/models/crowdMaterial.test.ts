import { Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crowdMaterial, loadFigureAtlas } from "./crowdMaterial.ts";

afterEach(() => {
  crowdMaterial.map = null;
  vi.restoreAllMocks();
});

describe("loadFigureAtlas", () => {
  describe("with the desktop quality", () => {
    it("maps the 1024 character atlas", async () => {
      const atlas = new Texture();
      const urls: string[] = [];
      await loadFigureAtlas({ packAtlas: 1024, anisotropy: 16 }, (url) => {
        urls.push(url);
        return Promise.resolve(atlas);
      });
      expect(urls).toEqual(["/textures/pack_characters-1024.ktx2"]);
      expect(crowdMaterial.map).toBe(atlas);
    });
  });

  describe("with the low quality", () => {
    it("maps the 512 character atlas", async () => {
      const urls: string[] = [];
      await loadFigureAtlas({ packAtlas: 512, anisotropy: 2 }, (url) => {
        urls.push(url);
        return Promise.resolve(new Texture());
      });
      expect(urls).toEqual(["/textures/pack_characters-512.ktx2"]);
    });
  });

  describe("when the atlas fails to load", () => {
    it("leaves the figures unmapped", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      await loadFigureAtlas({ packAtlas: 1024, anisotropy: 3 }, () =>
        Promise.reject(new Error("offline")),
      );
      expect(crowdMaterial.map).toBeNull();
    });
  });
});

describe("crowdMaterial", () => {
  it("enables vertex AO, stylized wrap, hero rim, and static shadows", () => {
    expect(crowdMaterial.defines).toMatchObject({
      USE_VERTEX_AO: "",
      USE_STYLIZED_WRAP: "",
      USE_HERO_RIM: "",
    });
    const cacheKey = crowdMaterial.customProgramCacheKey();
    expect(cacheKey).toContain("crowd-skinned");
    expect(cacheKey).toContain("static-shadow");
  });
});
