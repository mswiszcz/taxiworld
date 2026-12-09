import { DataTexture, RepeatWrapping, Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  garageLights,
  loadGarage2Pack,
  loadGarageMarkingsPack,
  loadGaragePack,
  rimSpot,
} from "./showroomRoom.ts";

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

  describe("with the second garage pack", () => {
    it("fetches garage2 at the capped size", async () => {
      const { load, urls } = loader();
      await loadGarage2Pack({ groundTexture: 1024, anisotropy: 16 }, load);
      expect(urls).toEqual(["/textures/surface/garage2-512.ktx2"]);
    });
  });

  describe("with the markings pack", () => {
    it("fetches garage_markings at the capped size", async () => {
      const { load, urls } = loader();
      await loadGarageMarkingsPack({ groundTexture: 1024, anisotropy: 16 }, load);
      expect(urls).toEqual(["/textures/surface/garage_markings-512.ktx2"]);
    });
  });
});

function casting(shadows: boolean): string[] {
  return Object.entries(garageLights(shadows))
    .filter(([, light]) => light.castShadow)
    .map(([name]) => name);
}

describe("garageLights", () => {
  describe("with shadows", () => {
    it("casts from the bay key only", () => {
      expect(casting(true)).toEqual(["key"]);
    });
  });

  describe("without shadows", () => {
    it("casts from no light", () => {
      expect(casting(false)).toEqual([]);
    });
  });
});

describe("rimSpot", () => {
  describe("with the eye east of the car", () => {
    it("sits west of the car, raised", () => {
      const spot = rimSpot(new Vector3(6, 2, 0), new Vector3());
      expect([Math.sign(spot.x), spot.y > 0, Math.abs(spot.z)]).toEqual([-1, true, 0]);
    });
  });

  describe("with the eye on a diagonal", () => {
    it("mirrors the eye through the car", () => {
      const spot = rimSpot(new Vector3(3, 2, 4), new Vector3());
      expect(spot.x / spot.z).toBeCloseTo(3 / 4);
      expect(spot.x).toBeLessThan(0);
    });
  });

  describe("with the eye straight above the car", () => {
    it("falls back to a fixed raised spot", () => {
      const spot = rimSpot(new Vector3(0, 5, 0), new Vector3());
      expect([Number.isFinite(spot.x), spot.y > 0]).toEqual([true, true]);
    });
  });
});
