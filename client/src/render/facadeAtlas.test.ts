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
  layoutShopName,
  loadFacadeMaps,
  shopfrontAtlas,
  storeyMetres,
  wallU,
} from "./facadeAtlas.ts";
import { ATLAS_ROWS, SHOPS } from "./facades.ts";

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
      const sheet = (await image.text()).endsWith("/shops.webp");
      expect(options).toMatchObject(
        sheet ? { resizeWidth: 1024, resizeHeight: 512 } : { resizeWidth: 256, resizeHeight: 256 },
      );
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

const EM = 0.62;
const measure = (text: string, size: number) => text.length * size * EM;

describe("layoutShopName", () => {
  it("keeps a short name on one line", () => {
    expect(layoutShopName(measure, "Odd Bean", 220, 38)).toEqual({ lines: ["Odd Bean"], size: 30 });
  });

  describe("with a name too wide for one line", () => {
    it("wraps at the middle space", () => {
      expect(layoutShopName(measure, "Frame by Frame Studio", 120, 38).lines).toEqual([
        "Frame by",
        "Frame Studio",
      ]);
    });
  });

  describe("with one word too wide at any size", () => {
    it("falls to the smallest size", () => {
      expect(layoutShopName(measure, "Supercalifragilistic", 60, 38)).toEqual({
        lines: ["Supercalifragilistic"],
        size: 19,
      });
    });
  });

  it.each([256, 128])("fits every shop in a %i px cell", (cell) => {
    const width = cell * 0.86;
    const height = (cell / 6) * 0.9;
    for (const { name } of SHOPS) {
      const { lines, size } = layoutShopName(measure, name, width, height);
      expect(lines.join(" ")).toBe(name);
      expect(lines.length * size).toBeLessThanOrEqual(height);
      for (const line of lines) expect(measure(line, size)).toBeLessThanOrEqual(width);
    }
  });
});

describe("shopfrontAtlas", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubCanvas(context: object | null) {
    const canvas = { width: 0, height: 0, getContext: () => context };
    vi.stubGlobal("document", { createElement: () => canvas });
    return canvas;
  }

  describe("without a 2D canvas", () => {
    it("returns a blank texture and warns", () => {
      stubCanvas(null);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const texture = shopfrontAtlas(512, 4);
      expect(texture.image).toMatchObject({ width: 1, height: 1 });
      expect(warn).toHaveBeenCalledOnce();
    });
  });

  describe("with a 2D canvas", () => {
    it("writes every name inside its cell", () => {
      const written: { text: string; x: number; y: number; max: number }[] = [];
      const context = {
        font: "",
        fillStyle: "",
        textAlign: "",
        textBaseline: "",
        measureText(text: string) {
          return { width: measure(text, Number.parseFloat(this.font)) };
        },
        fillText: (text: string, x: number, y: number, max: number) =>
          written.push({ text, x, y, max }),
        drawImage: vi.fn(),
      };
      const canvas = stubCanvas(context);
      shopfrontAtlas(512, 4);
      expect(canvas).toMatchObject({ width: 1024, height: 896 });
      for (const [i, { name }] of SHOPS.entries()) {
        const left = (i % 4) * 256;
        const top = 512 + (Math.floor(i / 4) * 256) / 6;
        const lines = written.filter(
          ({ x, y }) => x > left && x < left + 256 && y > top && y < top + 256 / 6,
        );
        expect(lines.map(({ text }) => text).join(" ")).toBe(name);
        for (const { max } of lines) expect(max).toBeLessThan(256);
      }
    });
  });
});
