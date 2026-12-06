import { Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadCrowdAtlas } from "./crowdMaterial.ts";

async function fetched(size: 1024 | 512 | 256): Promise<string[]> {
  const urls: string[] = [];
  await loadCrowdAtlas(size, (url) => {
    urls.push(url);
    return Promise.resolve(new Texture());
  });
  return urls;
}

describe("loadCrowdAtlas", () => {
  describe("with the desktop size", () => {
    it("fetches the full 1024 atlas", async () => {
      expect(await fetched(1024)).toEqual(["/textures/crowd-1024.ktx2"]);
    });
  });

  describe("with the phone size", () => {
    it("fetches the 512 atlas", async () => {
      expect(await fetched(512)).toEqual(["/textures/crowd-512.ktx2"]);
    });
  });

  describe("with the low size", () => {
    it("stays at 512 so faces still read", async () => {
      expect(await fetched(256)).toEqual(["/textures/crowd-512.ktx2"]);
    });
  });
});
