import { describe, expect, it } from "vitest";
import type { Image } from "./imageDiff.ts";
import { checkSkinStamp, packSkins } from "./skinSheet.ts";

function texel(...rgb: number[]): Image {
  return { width: 1, height: 1, data: new Uint8Array([...rgb, 255]) };
}

function packed(...rgb: number[]): number[] {
  return [...packSkins(texel(...rgb)).data];
}

function decoded(byte: number): number {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

describe("packSkins", () => {
  it("keeps a grey as its shade with no second colour", () => {
    expect(packed(204, 204, 204)).toEqual([204, 0, 204, 255]);
  });

  it("turns a pure red into its shade, all second colour", () => {
    expect(packed(204, 0, 0)).toEqual([204, 255, 204, 255]);
  });

  it("stores a part share so that sRGB decoding gives it back", () => {
    expect(decoded(packed(200, 150, 150)[1]!)).toBeCloseTo(0.25, 2);
  });

  it("reads the share from the stronger of green and blue", () => {
    expect(packed(200, 200, 0)).toEqual([200, 0, 200, 255]);
  });

  it("gives black no second colour", () => {
    expect(packed(0, 0, 0)).toEqual([0, 0, 0, 255]);
  });
});

describe("checkSkinStamp", () => {
  const stamp = { source: "a", textures: { "skins-256.ktx2": "x", "skins-512.ktx2": "y" } };

  it("passes when nothing changed since the encode", () => {
    expect(checkSkinStamp("skins", stamp, structuredClone(stamp))).toEqual([]);
  });

  describe("with the sheet edited since", () => {
    it("asks for an encode", () => {
      expect(checkSkinStamp("skins", stamp, { ...stamp, source: "b" })).toEqual([
        "skins: the sheet changed since its textures were encoded; run art:skins -- encode",
      ]);
    });
  });

  describe("with one texture replaced since", () => {
    it("names it", () => {
      const current = { source: "a", textures: { ...stamp.textures, "skins-512.ktx2": "z" } };
      expect(checkSkinStamp("skins", stamp, current)).toEqual([
        "skins-512.ktx2: not the texture encoded from the sheet; run art:skins -- encode",
      ]);
    });
  });
});
