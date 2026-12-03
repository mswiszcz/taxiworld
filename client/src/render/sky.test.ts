import { Color, SRGBColorSpace, Texture } from "three";
import { describe, expect, it } from "vitest";
import { horizonFog, loadSky, neutralToneMapped } from "./sky.ts";

function loader(): { load: (url: string) => Promise<Texture>; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    load: (url) => {
      urls.push(url);
      return Promise.resolve(new Texture());
    },
  };
}

describe("loadSky", () => {
  describe("with the desktop size", () => {
    it("fetches the 4096 panorama", async () => {
      const { load, urls } = loader();
      await loadSky({ skyTexture: 4096 }, load);
      expect(urls).toEqual(["/textures/sky-4096.ktx2"]);
    });
  });

  describe("with a phone or low size", () => {
    it("fetches the 2048 panorama", async () => {
      const { load, urls } = loader();
      await loadSky({ skyTexture: 2048 }, load);
      expect(urls).toEqual(["/textures/sky-2048.ktx2"]);
    });
  });

  describe("when the panorama loads", () => {
    it("reads it as unflipped sRGB", async () => {
      const { load } = loader();
      const texture = await loadSky({ skyTexture: 2048 }, load);
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      expect(texture.flipY).toBe(false);
    });
  });
});

const SCREEN_SKY_AT_HORIZON = new Color("#7EC8F0");
const SCREEN_TOLERANCE = 4 / 255;
const PANORAMA_HORIZON = new Color("#8CD6FE");

function srgb(color: Color): number[] {
  const { r, g, b } = color.clone().convertLinearToSRGB();
  return [r, g, b];
}

function srgbGap(a: Color, b: Color): number {
  const [x, y] = [srgb(a), srgb(b)];
  return Math.max(...x.map((value, i) => Math.abs(value - y[i]!)));
}

describe("neutralToneMapped", () => {
  describe("with white", () => {
    it("compresses it below the peak", () => {
      const mapped = neutralToneMapped(new Color(1, 1, 1));
      expect(Math.max(mapped.r, mapped.g, mapped.b)).toBeLessThan(0.9);
    });
  });

  describe("with the panorama horizon", () => {
    it("matches the sky shown on screen", () => {
      const shown = neutralToneMapped(PANORAMA_HORIZON);
      expect(srgbGap(shown, SCREEN_SKY_AT_HORIZON)).toBeLessThan(SCREEN_TOLERANCE);
    });
  });
});

describe("horizonFog", () => {
  describe("with post processing", () => {
    it("is the panorama horizon colour", () => {
      expect(horizonFog("full").getHexString()).toBe("8cd6fe");
    });
  });

  describe("without post processing", () => {
    it("matches the sky shown on screen", () => {
      expect(srgbGap(horizonFog("off"), SCREEN_SKY_AT_HORIZON)).toBeLessThan(SCREEN_TOLERANCE);
    });
  });
});
