import { describe, expect, it } from "vitest";
import { Color, SRGBColorSpace } from "three";
import type { Building, Vec2 } from "@taxiworld/shared";
import {
  ATLAS_ROWS,
  MANSION_HEIGHT,
  NO_ATLAS,
  STUCCO_STACK,
  SIGN_COLORS,
  TALL_GLASS_HEIGHT,
  WALL_SURFACE,
  blankLineGlsl,
  encodeBlankLine,
  facadeStyle,
  flatRoof,
  groundRow,
  jitterWall,
  readGroundBand,
  roofSurface,
  stuccoQuarter,
} from "./facades.ts";

function block(x: number, y: number, size: number, height: number): Building {
  const footprint: Vec2[] = [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
  return { height, base: 0, footprint };
}

const sample = (size: number, height: number) =>
  Array.from({ length: 60 }, (_, i) => facadeStyle(block(i * 37, i * 11, size, height)));

describe("facadeStyle", () => {
  it("is stable for the same footprint", () => {
    expect(facadeStyle(block(5, 5, 10, 12))).toEqual(facadeStyle(block(5, 5, 10, 12)));
  });

  describe("with tall buildings", () => {
    it("uses glass or office kinds", () => {
      const kinds = new Set(sample(30, TALL_GLASS_HEIGHT + 5).map((style) => style.kind));
      expect([...kinds].sort()).toEqual(["glass", "office"]);
    });

    it("never gets shops on glass", () => {
      const glass = sample(30, 60).filter((style) => style.kind === "glass");
      expect(glass.every((style) => !style.shops)).toBe(true);
    });
  });

  describe("with small low footprints", () => {
    it("mixes townhouse, brick and stucco", () => {
      const kinds = new Set(sample(12, 12).map((style) => style.kind));
      expect([...kinds].sort()).toEqual(["brick", "stucco", "townhouse"]);
    });

    it("puts chimneys on townhouses", () => {
      const houses = sample(12, 12).filter((style) => style.kind === "townhouse");
      expect(houses.every((style) => style.roofDetail === "chimneys")).toBe(true);
    });
  });

  describe("with large mid-rise footprints", () => {
    it("mixes civic stone with brick", () => {
      const kinds = new Set(sample(50, 20).map((style) => style.kind));
      expect(kinds).toContain("civic");
      expect(kinds).toContain("brick");
    });

    it("never pitches their roofs", () => {
      expect(sample(50, 20).some((style) => style.roofShape === "pitched")).toBe(false);
    });
  });

  describe("with ordinary street buildings", () => {
    it("gives most of them shopfronts", () => {
      const shops = sample(12, 12).filter((style) => style.shops);
      expect(shops.length).toBeGreaterThan(40);
    });

    it("mixes roof shapes on townhouses", () => {
      const houses = sample(12, 12).filter((style) => style.kind !== "stucco");
      const shapes = new Set(houses.map((style) => style.roofShape));
      expect([...shapes].sort()).toEqual(["flat", "mansard", "pitched"]);
    });
  });

  describe("with civic, glass and office", () => {
    it("keeps flat roofs", () => {
      const big = [...sample(50, 20), ...sample(30, 60)].filter(
        (style) => style.kind !== "brick" && style.kind !== "stucco",
      );
      expect(big.every((style) => style.roofShape === "flat")).toBe(true);
    });
  });

  describe("with flat roofs", () => {
    it("varies their tone", () => {
      const flat = sample(30, 20).filter((style) => style.roofShape === "flat");
      expect(new Set(flat.map((style) => style.roof)).size).toBeGreaterThan(3);
    });

    it("greens only big roofs", () => {
      const units = Array.from({ length: 50 }, (_, i) => i / 50);
      const green = flatRoof(5000, 0);
      expect(units.some((unit) => flatRoof(5000, unit) !== green)).toBe(true);
      expect(units.map((unit) => flatRoof(200, unit))).not.toContain(green);
    });

    it("keeps slate off big mansards", () => {
      const mansards = sample(40, 20).filter((style) => style.roofShape === "mansard");
      expect(mansards.length).toBeGreaterThan(0);
      expect(mansards.map((style) => style.roof)).not.toContain(flatRoof(200, 0));
    });

    it("keeps slate off big roofs", () => {
      const units = Array.from({ length: 50 }, (_, i) => i / 50);
      expect(units.map((unit) => flatRoof(5000, unit))).not.toContain(flatRoof(200, 0));
    });
  });

  describe("with the stucco quarter", () => {
    const styles = (stucco: boolean) =>
      Array.from({ length: 300 }, (_, i) =>
        facadeStyle(block(i * 37, i * 11, 12, 12), undefined, stucco),
      );

    it("renders the west's houses in stucco", () => {
      const houses = styles(true).filter((style) => !style.shops);
      expect(houses.map((style) => style.kind)).not.toContain("townhouse");
    });

    it("keeps west shop terraces in brick", () => {
      const shops = styles(true).filter((style) => style.shops);
      expect(shops.map((style) => style.kind)).toContain("townhouse");
    });

    it("keeps stucco out of the east", () => {
      expect(styles(false).map((style) => style.kind)).not.toContain("stucco");
    });

    it("stacks most stucco terraces", () => {
      const stucco = sample(12, 12).filter((style) => style.kind === "stucco");
      expect(stucco.filter((style) => style.windows === STUCCO_STACK).length).toBeGreaterThan(
        stucco.length / 2,
      );
    });
  });

  describe("with tall brick", () => {
    it("uses the mansion row", () => {
      const brick = sample(50, MANSION_HEIGHT).filter((style) => style.kind === "brick");
      expect(brick.length).toBeGreaterThan(0);
      expect(brick.every((style) => style.windows === ATLAS_ROWS.mansion)).toBe(true);
    });

    it("keeps lower brick off it", () => {
      const brick = sample(12, MANSION_HEIGHT - 1).filter((style) => style.kind === "brick");
      expect(brick.map((style) => style.windows)).not.toContain(ATLAS_ROWS.mansion);
    });
  });

  describe("with an override", () => {
    it("uses gothic windows without shops", () => {
      const style = facadeStyle(block(0, 0, 40, 25), "gothic");
      expect(style.windows).toBe(ATLAS_ROWS.gothic);
      expect(style.shops).toBe(false);
    });
  });
});

describe("stuccoQuarter", () => {
  const origin = { lat: 51.5, lon: -0.13 };
  const at = (x: number) => ({ footprint: block(x, 0, 10, 10).footprint });

  it("takes buildings west of the line", () => {
    expect(stuccoQuarter(origin, at(-700))).toBe(true);
  });

  it("leaves buildings east of it", () => {
    expect(stuccoQuarter(origin, at(-200))).toBe(false);
  });
});

describe("jitterWall", () => {
  const hsl = (hex: string) => {
    const out = { h: 0, s: 0, l: 0 };
    new Color(hex).getHSL(out, SRGBColorSpace);
    return out;
  };

  it("keeps the colour at the middle roll", () => {
    expect(hsl(jitterWall("#FFEDA8", 0.5, 0.5)).l).toBeCloseTo(hsl("#FFEDA8").l, 2);
  });

  it("stays in the palette family at the extremes", () => {
    for (const [hue, light] of [
      [0, 0],
      [1, 1],
      [0, 1],
      [1, 0],
    ] as const) {
      const base = hsl("#C9EBDB");
      const out = hsl(jitterWall("#C9EBDB", hue, light));
      expect(Math.abs(out.h - base.h)).toBeLessThan(0.02);
      expect(Math.abs(out.l - base.l)).toBeLessThan(0.05);
    }
  });

  it("separates neighbours in one palette", () => {
    expect(jitterWall("#FFEDA8", 0.1, 0.9)).not.toBe(jitterWall("#FFEDA8", 0.9, 0.1));
  });

  it("gives same-kind buildings more tones than the palette", () => {
    const stucco = sample(300, 12).filter((style) => style.kind === "stucco");
    expect(new Set(stucco.map((style) => style.wall)).size).toBeGreaterThan(7);
  });
});

describe("groundRow", () => {
  const shop = facadeStyle(block(5, 5, 10, 12));

  it("encodes the shopfront row and sign", () => {
    const style = { ...shop, shops: true, sign: 3 };
    const row = groundRow(style);
    expect(Math.floor(row)).toBe(ATLAS_ROWS.shopfront);
    expect(Math.floor((row % 1) * SIGN_COLORS.length)).toBe(3);
  });

  describe("without shops", () => {
    it("leaves the ground floor plain", () => {
      expect(groundRow({ ...shop, shops: false })).toBe(NO_ATLAS);
    });
  });
});

describe("roofSurface", () => {
  it.each(["#9A4A3A", "#C8553D", "#B03050"])("tiles %s roofs in clay", (roof) => {
    expect(roofSurface(roof)).toBe(WALL_SURFACE.clay);
  });

  it.each(["#5A6272", "#6B5E57", "#7D6B58", "#4E8A3A"])("slates %s roofs", (roof) => {
    expect(roofSurface(roof)).toBe(WALL_SURFACE.slate);
  });
});

describe("readGroundBand", () => {
  it("reads a shop row with its sign", () => {
    const sign = 2;
    const value = ATLAS_ROWS.shopfront + (sign + 0.5) / SIGN_COLORS.length;
    expect(readGroundBand(value)).toEqual({ kind: "ground", row: ATLAS_ROWS.shopfront });
  });

  it("reads a stretched window row", () => {
    expect(readGroundBand(ATLAS_ROWS.sash)).toEqual({ kind: "ground", row: ATLAS_ROWS.sash });
  });

  it("reads no ground band", () => {
    expect(readGroundBand(NO_ATLAS)).toEqual({ kind: "none" });
  });

  it("reads a blank line back", () => {
    expect(readGroundBand(encodeBlankLine(10.5))).toEqual({ kind: "blank", below: 10.5 });
  });

  it("reads a blank line at v = 0", () => {
    expect(readGroundBand(encodeBlankLine(0))).toEqual({ kind: "blank", below: 0 });
  });

  it("keeps blank lines clear of the other bands", () => {
    expect(encodeBlankLine(0)).toBeLessThan(NO_ATLAS - 0.5);
  });

  it("rejects a negative blank line", () => {
    expect(() => encodeBlankLine(-0.5)).toThrow();
  });
});

describe("blankLineGlsl", () => {
  const glsl = (value: number) =>
    Function(`"use strict"; return ${blankLineGlsl(String(value))};`)() as number;

  for (const [name, value, line] of [
    ["a shop row", groundRow({ ...facadeStyle(block(0, 0, 10, 12)), shops: true, sign: 1 }), 0],
    ["no ground band", NO_ATLAS, 0],
    ["a blank line", encodeBlankLine(7), 7],
    ["a blank line at v = 0", encodeBlankLine(0), 0],
  ] as const) {
    it(`matches the geometry for ${name}`, () => {
      expect(glsl(value)).toBeCloseTo(line);
    });
  }
});
