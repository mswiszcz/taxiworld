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

const PHONE = { name: "phone", groundTexture: 512, anisotropy: 4 } as const;

describe("loadSurfacePack", () => {
  describe("with a desktop ground size", () => {
    it("caps the pack at 512", async () => {
      const { load, urls } = loader();
      await loadSurfacePack(
        "walls",
        { name: "desktop", groundTexture: 1024, anisotropy: 16 },
        load,
      );
      expect(urls).toEqual(["/textures/surface/walls-512.ktx2"]);
    });
  });

  describe("with the low ground size", () => {
    it("fetches the 256 pack", async () => {
      const { load, urls } = loader();
      await loadSurfacePack("ground", { name: "low", groundTexture: 256, anisotropy: 2 }, load);
      expect(urls).toEqual(["/textures/surface/ground-256.ktx2"]);
    });
  });

  describe("when the pack loads", () => {
    it("tiles it", async () => {
      const { load } = loader();
      const texture = await loadSurfacePack("ground", PHONE, load);
      expect(texture.wrapS).toBe(RepeatWrapping);
      expect(texture.wrapT).toBe(RepeatWrapping);
    });

    it("sharpens the phone ground only", async () => {
      const { load } = loader();
      const ground = await loadSurfacePack("ground", PHONE, load);
      const walls = await loadSurfacePack("walls", PHONE, load);
      expect([ground.anisotropy, walls.anisotropy]).toEqual([8, 4]);
    });

    it("keeps the low anisotropy", async () => {
      const { load } = loader();
      const ground = await loadSurfacePack(
        "ground",
        { name: "low", groundTexture: 256, anisotropy: 2 },
        load,
      );
      expect(ground.anisotropy).toBe(2);
    });
  });
});
