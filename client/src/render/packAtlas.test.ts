import { SRGBColorSpace, Texture } from "three";
import { describe, expect, it } from "vitest";
import { loadPackAtlas } from "./packAtlas.ts";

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

describe("loadPackAtlas", () => {
  it("fetches the set at the profile size", async () => {
    const { load, urls } = loader();
    await loadPackAtlas("vehicles", { packAtlas: 1024, anisotropy: 8 }, load);
    expect(urls).toEqual(["/textures/pack_vehicles-1024.ktx2"]);
  });

  it("prepares the texture for glTF UVs", async () => {
    const { load } = loader();
    const texture = await loadPackAtlas("props", { packAtlas: 512, anisotropy: 2 }, load);
    expect([texture.colorSpace, texture.flipY, texture.anisotropy]).toEqual([
      SRGBColorSpace,
      false,
      2,
    ]);
  });

  describe("with a repeated request", () => {
    it("loads the file once", async () => {
      const { load, urls } = loader();
      const quality = { packAtlas: 1024, anisotropy: 4 } as const;
      await Promise.all([
        loadPackAtlas("characters", quality, load),
        loadPackAtlas("characters", quality, load),
      ]);
      expect(urls).toHaveLength(1);
    });
  });

  describe("when the load fails", () => {
    it("retries on the next request", async () => {
      const quality = { packAtlas: 512, anisotropy: 1 } as const;
      const failure = new Error("network");
      await expect(loadPackAtlas("vehicles", quality, () => Promise.reject(failure))).rejects.toBe(
        failure,
      );
      const { load, urls } = loader();
      await loadPackAtlas("vehicles", quality, load);
      expect(urls).toEqual(["/textures/pack_vehicles-512.ktx2"]);
    });
  });
});
