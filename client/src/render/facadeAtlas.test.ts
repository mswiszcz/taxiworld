import { readdirSync } from "node:fs";
import { Texture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFacadeMaps } from "./facadeAtlas.ts";

const fetchTile =
  vi.fn<(url: string) => Promise<{ ok: boolean; status: number; blob: () => Promise<Blob> }>>();
const SHIPPED_TILES = readdirSync(new URL("../../public/textures/facade/", import.meta.url))
  .filter((file) => file.endsWith(".webp"))
  .sort();
const decode = vi.fn<(blob: Blob, options: ImageBitmapOptions) => Promise<object>>();

describe("loadFacadeTiles", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchTile);
    vi.stubGlobal("createImageBitmap", decode);
    decode.mockResolvedValue({});
    fetchTile.mockImplementation((url) =>
      Promise.resolve({ ok: true, status: 200, blob: () => Promise.resolve(new Blob([url])) }),
    );
  });

  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchTile.mockReset();
    decode.mockReset();
  });

  it("fetches every shipped tile", async () => {
    const { loadFacadeTiles } = await import("./facadeAtlas.ts");
    await loadFacadeTiles(256);
    const fetched = fetchTile.mock.calls.map(([url]) => url.split("/").pop()).sort();
    expect(fetched).toEqual(SHIPPED_TILES);
  });

  it("decodes each tile at the tile size", async () => {
    const { loadFacadeTiles } = await import("./facadeAtlas.ts");
    await loadFacadeTiles(256);
    expect(decode).toHaveBeenCalledTimes(SHIPPED_TILES.length);
    for (const [, options] of decode.mock.calls) {
      expect(options).toMatchObject({ resizeWidth: 256, resizeHeight: 256 });
    }
  });

  it("loads once per session", async () => {
    const { loadFacadeTiles } = await import("./facadeAtlas.ts");
    await loadFacadeTiles(512);
    await loadFacadeTiles(512);
    expect(fetchTile).toHaveBeenCalledTimes(SHIPPED_TILES.length);
  });

  describe("when a tile is missing", () => {
    it("still resolves and warns once", async () => {
      fetchTile.mockImplementation((url) =>
        Promise.resolve({
          ok: !url.endsWith("arched.webp"),
          status: url.endsWith("arched.webp") ? 404 : 200,
          blob: () => Promise.resolve(new Blob([url])),
        }),
      );
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { loadFacadeTiles } = await import("./facadeAtlas.ts");
      await loadFacadeTiles(128);
      await loadFacadeTiles(128);
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0]?.[0]).toContain('"arched"');
      expect(decode).toHaveBeenCalledTimes(SHIPPED_TILES.length - 1);
    });
  });
});

describe("loadFacadeMaps", () => {
  describe("with the phone tile size", () => {
    it("fetches the 256 maps", async () => {
      const load = vi.fn((url: string) =>
        Promise.resolve(Object.assign(new Texture(), { name: url })),
      );
      const maps = await loadFacadeMaps({ facadeTile: 256, anisotropy: 4 }, load);
      expect(load).toHaveBeenCalledExactlyOnceWith("/textures/facade/maps-256.ktx2");
      expect(maps.name).toBe("/textures/facade/maps-256.ktx2");
      expect(maps.anisotropy).toBe(4);
    });
  });

  describe("with the desktop tile size", () => {
    it("fetches the 512 maps", async () => {
      const load = vi.fn(() => Promise.resolve(new Texture()));
      await loadFacadeMaps({ facadeTile: 512, anisotropy: 16 }, load);
      expect(load).toHaveBeenCalledExactlyOnceWith("/textures/facade/maps-512.ktx2");
    });
  });
});
