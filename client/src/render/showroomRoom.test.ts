import { DataTexture, RepeatWrapping, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadGaragePack } from "./showroomRoom.ts";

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

describe("loadGaragePack", () => {
  describe("with a desktop ground size", () => {
    it("caps the pack at 512", async () => {
      const { load, urls } = loader();
      await loadGaragePack({ groundTexture: 1024, anisotropy: 16 }, load);
      expect(urls).toEqual(["/textures/surface/garage-512.ktx2"]);
    });
  });

  describe("with the low ground size", () => {
    it("fetches the 256 pack", async () => {
      const { load, urls } = loader();
      await loadGaragePack({ groundTexture: 256, anisotropy: 2 }, load);
      expect(urls).toEqual(["/textures/surface/garage-256.ktx2"]);
    });
  });

  describe("when the pack loads", () => {
    it("tiles it with the profile filtering", async () => {
      const { load } = loader();
      const pack = await loadGaragePack({ groundTexture: 512, anisotropy: 4 }, load);
      expect([pack.wrapS, pack.wrapT, pack.anisotropy]).toEqual([
        RepeatWrapping,
        RepeatWrapping,
        4,
      ]);
    });
  });

  describe("when the pack fails to load", () => {
    it("falls back to a mid-grey texel", async () => {
      const pack = await loadGaragePack({ groundTexture: 512, anisotropy: 4 }, () =>
        Promise.reject(new Error("offline")),
      );
      expect(pack).toBeInstanceOf(DataTexture);
      expect([...(pack.image as { data: Uint8Array }).data]).toEqual([128, 128, 128, 128]);
    });
  });
});
