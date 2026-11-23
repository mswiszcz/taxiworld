import { describe, expect, it } from "vitest";
import type { CosmeticLoadout } from "@taxiworld/shared";
import { DEFAULT_LOOK, bodyLookKey, cabLook } from "./cabLook.ts";

describe("cabLook", () => {
  describe("with an empty loadout", () => {
    it("keeps the stock look", () => {
      expect(cabLook({})).toEqual(DEFAULT_LOOK);
    });
  });

  describe("without a loadout", () => {
    it("keeps the stock look", () => {
      expect(cabLook(undefined)).toEqual(DEFAULT_LOOK);
    });
  });

  it("resolves each kind to its colour", () => {
    const look = cabLook({
      paint: "paintRacingGreen",
      roofSign: "roofSignNeonPink",
      trail: "trailCyan",
      outfit: "outfitHiVis",
      horn: "hornDuck",
    });
    expect(look).toEqual({
      paint: "#1e5b3a",
      roofSign: "#ff2e9a",
      trail: "#22d3ee",
      outfit: "#e6ff00",
      horn: "duck",
    });
  });

  describe("with an item in the wrong slot", () => {
    it("ignores it", () => {
      const loadout = { paint: "trailCyan" } as CosmeticLoadout;
      expect(cabLook(loadout).paint).toBeUndefined();
    });
  });

  describe("with an unknown id", () => {
    it("ignores it", () => {
      const loadout = { horn: "hornKazoo", paint: "paintGlitter" } as unknown as CosmeticLoadout;
      expect(cabLook(loadout)).toEqual(DEFAULT_LOOK);
    });
  });
});

describe("bodyLookKey", () => {
  it("is empty-ish for the stock look", () => {
    expect(bodyLookKey(DEFAULT_LOOK)).toBe("||");
  });

  it("ignores trail and horn", () => {
    const look = cabLook({ trail: "trailLime", horn: "hornBus" });
    expect(bodyLookKey(look)).toBe(bodyLookKey(DEFAULT_LOOK));
  });

  it("differs per body colour", () => {
    expect(bodyLookKey(cabLook({ paint: "paintThamesTeal" }))).not.toBe(
      bodyLookKey(cabLook({ paint: "paintRacingGreen" })),
    );
  });
});
