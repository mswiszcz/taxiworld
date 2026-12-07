import { Texture } from "three";
import type { CityData, CollisionWorld } from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CityAssets } from "../render/cityView.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { selectQuality } from "../render/quality.ts";
import { LevelScene, type LoadedLevel } from "./levelScene.ts";

vi.mock("../render/stage.ts", () => ({
  Stage: class {
    readonly renderer = { capabilities: { maxTextureSize: 4096 } };
    readonly camera = {};
    readonly scene = { add: () => undefined };
    setSky(): void {}
    dispose(): void {}
  },
}));

vi.mock("../render/cityView.ts", () => ({
  CityView: class {
    readonly root = {};
    readonly cameraObstacles = [];
    readonly surface = { surfaceHeight: () => 0 };
    dispose(): void {}
  },
}));

vi.mock("../render/cameraDirector.ts", () => ({
  CameraDirector: class {
    dispose(): void {}
  },
}));

vi.mock("../game/cameraView.ts", () => ({ loadView: () => undefined }));

vi.mock("../render/worldView.ts", () => ({
  WorldView: class {
    readonly root = {};
    readonly particles = { expire: () => undefined };
    dispose(): void {}
  },
}));

vi.mock("../render/vfx/cabEffects.ts", () => ({
  CabEffects: class {
    dispose(): void {}
  },
}));

vi.mock("../render/vfx/comicWords.ts", () => ({
  ComicWords: class {
    dispose(): void {}
  },
}));

vi.mock("../render/passTimer.ts", () => ({ PassTimer: { create: () => undefined } }));

vi.mock("../ui/dom.ts", () => ({ el: () => ({}) }));

function level(vehicleAtlas: Texture): LoadedLevel {
  return {
    city: {} as CityData,
    events: [],
    assets: { sky: new Texture() } as unknown as CityAssets,
    vehicleAtlas,
    quality: selectQuality({ coarsePointer: false, memoryGb: undefined, cores: undefined }),
  };
}

function build(vehicleAtlas: Texture): LevelScene {
  return new LevelScene(level(vehicleAtlas), {} as CollisionWorld, {} as PersonaKit);
}

beforeEach(() => {
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: false }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LevelScene.dispose", () => {
  describe("when the level is disposed", () => {
    it("releases the vehicle atlas", () => {
      const atlas = new Texture();
      const release = vi.spyOn(atlas, "dispose");
      build(atlas).dispose();
      expect(release).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the level is disposed twice", () => {
    it("releases the vehicle atlas only once", () => {
      const atlas = new Texture();
      const release = vi.spyOn(atlas, "dispose");
      const scene = build(atlas);
      scene.dispose();
      scene.dispose();
      expect(release).toHaveBeenCalledTimes(1);
    });
  });
});
