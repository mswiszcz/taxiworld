import { afterEach, describe, expect, it, vi } from "vitest";

const loadAsync = vi.hoisted(() => vi.fn());

vi.mock("three", async (original) => ({
  ...(await original<typeof import("three")>()),
  ImageLoader: class {
    loadAsync = loadAsync;
  },
}));

describe("loadFacadeTiles", () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    loadAsync.mockReset();
  });

  describe("when a tile is missing", () => {
    it("still resolves and warns once", async () => {
      loadAsync.mockImplementation((url: string) =>
        url.endsWith("arched.png") ? Promise.reject(new Error("404")) : Promise.resolve({}),
      );
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { loadFacadeTiles } = await import("./facadeAtlas.ts");
      await loadFacadeTiles();
      await loadFacadeTiles();
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0]?.[0]).toContain('"arched"');
      expect(loadAsync).toHaveBeenCalledTimes(3);
    });
  });
});
