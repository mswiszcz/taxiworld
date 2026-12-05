import { readdirSync } from "node:fs";
import { Texture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FLOOR_METRES,
  GOTHIC_STOREY_METRES,
  atlasTile,
  loadFacadeMaps,
  storeyMetres,
} from "./facadeAtlas.ts";
import { ATLAS_ROWS } from "./facades.ts";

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

  it("preserves the tile size per bay", async () => {
    const { loadFacadeTiles } = await import("./facadeAtlas.ts");
    await loadFacadeTiles(256);
    expect(decode).toHaveBeenCalledTimes(SHIPPED_TILES.length);
    for (const [image, options] of decode.mock.calls) {
      const size = (await image.text()).includes("/london-shopfronts") ? 384 : 256;
      expect(options).toMatchObject({ resizeWidth: size, resizeHeight: size });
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
      const maps = await loadFacadeMaps({ facadeTile: 256, anisotropy: 4 }, Infinity, load);
      expect(load).toHaveBeenCalledExactlyOnceWith("/textures/facade/maps-256.ktx2");
      expect(maps.name).toBe("/textures/facade/maps-256.ktx2");
      expect(maps.anisotropy).toBe(4);
    });
  });

  describe("with the desktop tile size", () => {
    it("fetches the 512 maps", async () => {
      const load = vi.fn(() => Promise.resolve(new Texture()));
      await loadFacadeMaps({ facadeTile: 512, anisotropy: 16 }, Infinity, load);
      expect(load).toHaveBeenCalledExactlyOnceWith("/textures/facade/maps-512.ktx2");
    });
  });
});

describe("storeyMetres", () => {
  describe("with the rooftop rows", () => {
    it("tiles rows 8 and 9 at 2.8 m", () => {
      expect([ATLAS_ROWS.dormer, ATLAS_ROWS.louvre]).toEqual([8, 9]);
      expect(storeyMetres(8)).toBe(2.8);
      expect(storeyMetres(9)).toBe(2.8);
    });
  });

  describe("with the storey rows", () => {
    it("keeps gothic tall and the rest 3.5 m", () => {
      const storeys = Array.from({ length: ATLAS_ROWS.dormer }, (_, row) => storeyMetres(row));
      const expected = storeys.map((_, row) =>
        row === ATLAS_ROWS.gothic ? GOTHIC_STOREY_METRES : FLOOR_METRES,
      );
      expect(storeys).toEqual(expected);
    });
  });
});

describe("atlasTile", () => {
  describe("with a 4096 texture limit", () => {
    it("steps 512 down to 256 for 10 rows", () => {
      expect(atlasTile(512, 4096)).toBe(256);
    });
  });

  describe("with an 8192 texture limit", () => {
    it("keeps the 512 tile", () => {
      expect(atlasTile(512, 8192)).toBe(512);
    });
  });
});
