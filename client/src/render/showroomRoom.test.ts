import { DataTexture, RepeatWrapping, Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  garageLights,
  lampPools,
  loadGarage2Pack,
  loadGarageMarkingsPack,
  loadGaragePack,
  rimSpot,
  type Fitting,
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

describe("lampPools", () => {
  const westLamp: Fitting = {
    item: "wall_lamp",
    spot: [-12.75, 3.7, 2],
    turn: Math.PI / 2,
    warm: false,
  };

  describe("with a lamp on the west wall", () => {
    it("bakes a wall pool just inside the wall", () => {
      const { wall } = lampPools([westLamp]);
      expect(wall).toHaveLength(1);
      expect(wall[0]!.at[0]).toBeCloseTo(-12.98, 4);
      expect(wall[0]!.at[1]).toBeCloseTo(3.55, 4);
      expect(wall[0]!.at[2]).toBeCloseTo(2, 4);
      expect(wall[0]!.yaw).toBeCloseTo(Math.PI / 2, 6);
      expect(wall[0]!.warm).toBe(false);
    });

    it("bakes a floor pool out from the wall", () => {
      const { floor } = lampPools([westLamp]);
      expect(floor).toHaveLength(1);
      expect(floor[0]!.at[0]).toBeCloseTo(-12.1, 4);
      expect(floor[0]!.at[1]).toBe(0.004);
      expect(floor[0]!.yaw).toBeCloseTo(0, 6);
    });
  });

  describe("with a lamp on the back wall", () => {
    it("bakes pools against that wall", () => {
      const back: Fitting = { item: "wall_lamp", spot: [2, 3.7, -10.75], turn: 0, warm: true };
      const { wall, floor } = lampPools([back]);
      expect(wall[0]!.at[2]).toBeCloseTo(-10.98, 4);
      expect(wall[0]!.warm).toBe(true);
      expect(floor[0]!.at[2]).toBeCloseTo(-10.1, 4);
      expect(floor[0]!.yaw).toBeCloseTo(-Math.PI / 2, 6);
    });
  });

  describe("with a strip light fitting", () => {
    it("bakes no pools", () => {
      const strip: Fitting = { item: "strip_light", spot: [0, 5.2, 0], turn: 0, warm: false };
      expect(lampPools([strip])).toEqual({ wall: [], floor: [] });
    });
  });
});
