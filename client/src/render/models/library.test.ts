import { CAR_IDS } from "@taxiworld/shared";
import { Object3D } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QualityProfile } from "../quality.ts";

vi.mock("../assets.ts", () => ({ loadModel: vi.fn() }));

const quality: Pick<QualityProfile, "packAtlas" | "anisotropy"> = {
  packAtlas: 1024,
  anisotropy: 1,
};

let library: typeof import("./library.ts");
let loadModelMock: ReturnType<typeof vi.mocked<(typeof import("../assets.ts"))["loadModel"]>>;

beforeEach(async () => {
  vi.resetModules();
  const assets = await import("../assets.ts");
  loadModelMock = vi.mocked(assets.loadModel);
  loadModelMock.mockImplementation(() => Promise.resolve(new Object3D()));
  library = await import("./library.ts");
});

function loadedFiles(): string[] {
  return loadModelMock.mock.calls.map(([file]) => file);
}

describe("loadLibrary", () => {
  describe("with a car list", () => {
    it("loads only the listed cars plus shared models", async () => {
      await library.loadLibrary(quality, ["cabbie"]);

      expect(loadedFiles()).toContain("cabbie");
      expect(loadedFiles()).toContain("traffic");
      expect(loadedFiles()).toContain("traffic_pack");
      expect(loadedFiles()).toContain("crowd_anims");
      for (const part of library.CROWD_PARTS) {
        expect(loadedFiles()).toContain(part);
        expect(loadedFiles()).toContain(`${part}_far`);
      }
      expect(loadedFiles()).not.toContain("limo");
      expect(loadedFiles()).not.toContain("pickup");
      expect(library.isModelLoaded("cabbie")).toBe(true);
      expect(library.isModelLoaded("limo")).toBe(false);
    });
  });

  describe("without a car list", () => {
    it("loads every car model", async () => {
      await library.loadLibrary(quality);

      expect(library.CAR_MODEL_FILES).toHaveLength(CAR_IDS.length);
      for (const car of library.CAR_MODEL_FILES) {
        expect(loadedFiles()).toContain(car);
        expect(library.isModelLoaded(car)).toBe(true);
      }
    });
  });

  describe("on a subsequent call", () => {
    it("reuses the shared load and loads the new car", async () => {
      await library.loadLibrary(quality, ["cabbie"]);
      const carFiles: readonly string[] = library.CAR_MODEL_FILES;
      const sharedCalls = loadedFiles().filter((file) => !carFiles.includes(file));
      expect(sharedCalls.length).toBeGreaterThan(0);

      await library.loadLibrary(quality, ["limo"]);

      expect(loadedFiles()).toContain("limo");
      expect(library.isModelLoaded("limo")).toBe(true);
      for (const file of sharedCalls) {
        expect(loadedFiles().filter((loaded) => loaded === file)).toHaveLength(1);
      }
    });
  });
});
