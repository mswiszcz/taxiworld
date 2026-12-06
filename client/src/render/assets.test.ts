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
    loadAsync.mockResolvedValueOnce({ scene, asset: { extras: { zones: { top: "#cc1717" } } } });
    expect(await loadModel("cached")).toBe(scene);
    expect(await loadModel("cached")).toBe(scene);
    expect(scene.userData.extras).toEqual({ zones: { top: "#cc1717" } });
    expect(loadAsync).toHaveBeenCalledOnce();
  });

  describe("when a load fails", () => {
    it("retries on the next request", async () => {
      const scene = new Group();
      loadAsync
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce({ scene, asset: {} });
      await expect(loadModel("flaky")).rejects.toThrow("offline");
      expect(await loadModel("flaky")).toBe(scene);
    });
  });
});
