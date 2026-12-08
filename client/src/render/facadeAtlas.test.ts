import { readdirSync } from "node:fs";
import { Texture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BAY_METRES,
  FLOOR_METRES,
  GOTHIC_STOREY_METRES,
  MAX_BAY_METRES,
  MIN_BAY_METRES,
  atlasTile,
  bayEdge,
  bayLayout,
  loadFacadeMaps,
  storeyMetres,
  wallU,
} from "./facadeAtlas.ts";
import { ATLAS_ROWS } from "./facades.ts";

const fetchTile =
  vi.fn<(url: string) => Promise<{ ok: boolean; status: number; blob: () => Promise<Blob> }>>();
const SHIPPED_TILES = readdirSync(new URL("../../public/textures/facade/", import.meta.url))
  .filter((file) => file.endsWith(".webp"))
  .sort();
const decode = vi.fn<(blob: Blob, options: ImageBitmapOptions) => Promise<object>>();

describe("bayLayout", () => {
  it("keeps every bay within 15 % of its width", () => {
    for (let length = MIN_BAY_METRES; length < 80; length += 0.01) {
      const { bays, width } = bayLayout(length);
      expect(bays).toBeGreaterThan(0);
      expect(width).toBeGreaterThanOrEqual(MIN_BAY_METRES - 1e-9);
      expect(width).toBeLessThanOrEqual(MAX_BAY_METRES + 1e-9);
    }
  });

  it("centres the bays between plain ends", () => {
    const layout = (length: number) => {
      const { bays, width, margin } = bayLayout(length);
      return [bays, +width.toFixed(6), +margin.toFixed(6)];
    };
    expect([6.4, 10.1, 8, 4.4].map(layout)).toEqual([
      [1, 4, 1.2],
      [2, 4, 1.05],
      [2, 4, 0],
      [1, 4.4, 0],
    ]);
  });

  describe("with a wall under 3.4 m", () => {
    it("lays no bay", () => {
      expect(bayLayout(3.3).bays).toBe(0);
    });

    it("crops one bay around a window", () => {
      const layout = bayLayout(2.2, ATLAS_ROWS.sash);
      expect({ ...layout, margin: +layout.margin.toFixed(9) }).toEqual({
        length: 2.2,
        bays: 1,
        width: 4,
        margin: 0.1,
      });
    });

    it("keeps a facet too short plain", () => {
      expect(bayLayout(1.6, ATLAS_ROWS.sash).bays).toBe(0);
    });

    it("snaps a near-zero crop margin", () => {
      expect(bayLayout(2.06, ATLAS_ROWS.sash).margin).toBe(0);
    });

    it("centres a wider crop on the bay", () => {
      expect(bayLayout(3, ATLAS_ROWS.sash)).toEqual({ length: 3, bays: 1, width: 4, margin: -0.5 });
    });

    it("crops no row without a centred window", () => {
      expect(bayLayout(3, ATLAS_ROWS.gothic).bays).toBe(0);
    });
  });

  it("maps the first bay edge to u = 0", () => {
    const layout = bayLayout(6.4);
    expect(wallU(layout, bayEdge(layout, 0))).toBeCloseTo(0, 9);
    expect(wallU(layout, bayEdge(layout, 1))).toBeCloseTo(BAY_METRES, 9);
  });
});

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
  describe("with the rooftop row", () => {
    it("tiles row 8 at 2.8 m", () => {
      expect(ATLAS_ROWS.dormer).toBe(8);
      expect(storeyMetres(8)).toBe(2.8);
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
    it("steps 512 down to 256 for 9 rows", () => {
      expect(atlasTile(512, 4096)).toBe(256);
    });
  });

  describe("with an 8192 texture limit", () => {
    it("keeps the 512 tile", () => {
      expect(atlasTile(512, 8192)).toBe(512);
    });
  });
});
