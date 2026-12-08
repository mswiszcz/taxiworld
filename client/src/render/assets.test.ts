import { Group } from "three";
import { describe, expect, it, vi } from "vitest";
import { loadModel } from "./assets.ts";

const loadAsync = vi.hoisted(() => vi.fn());

vi.mock(import("three/examples/jsm/loaders/GLTFLoader.js"), () => ({
  GLTFLoader: class {
    loadAsync = loadAsync;
  } as never,
}));

describe("loadModel", () => {
  it("loads a model once", async () => {
    const scene = new Group();
    loadAsync.mockResolvedValueOnce({ scene, userData: {} });
    expect(await loadModel("cached")).toBe(scene);
    expect(await loadModel("cached")).toBe(scene);
    expect(loadAsync).toHaveBeenCalledOnce();
  });

  describe("with a file that packs clip keys", () => {
    it("hands the keys and their list over with the scene", async () => {
      const keys = new ArrayBuffer(8);
      const clips = [{ name: "idle_a", seconds: 1, keys: 1 }];
      const getDependency = vi.fn().mockResolvedValue(keys);
      loadAsync.mockResolvedValueOnce({
        scene: new Group(),
        userData: { clips, clipKeys: 3 },
        parser: { getDependency },
      });
      expect((await loadModel("clips")).userData).toEqual({ clips, clipKeys: keys });
      expect(getDependency).toHaveBeenCalledWith("bufferView", 3);
    });
  });

  describe("when a load fails", () => {
    it("retries on the next request", async () => {
      const scene = new Group();
      loadAsync
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce({ scene, userData: {} });
      await expect(loadModel("flaky")).rejects.toThrow("offline");
      expect(await loadModel("flaky")).toBe(scene);
    });
  });
});
