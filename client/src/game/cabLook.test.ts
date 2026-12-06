import { describe, expect, it } from "vitest";
import type { CabBuild, CosmeticLoadout } from "@taxiworld/shared";
import { DEFAULT_LOOK, LONDON_PAINT, bodyLookKey, cabLook } from "./cabLook.ts";

function build(cosmetics: CosmeticLoadout, overrides: Partial<CabBuild> = {}): CabBuild {
  return { body: "hackney", cosmetics, plate: undefined, ...overrides };
}

describe("cabLook", () => {
  describe("with an empty build", () => {
    it("keeps the stock look", () => {
      expect(cabLook(build({}))).toEqual(DEFAULT_LOOK);
    });
  });

  describe("without a build", () => {
    it("keeps the stock look", () => {
      expect(cabLook(undefined)).toEqual(DEFAULT_LOOK);
    });
  });

  it("resolves each style kind to its value", () => {
    const look = cabLook(
      build({
        paint: "paintRacingGreen",
        roofSign: "roofSignNeonPink",
        trail: "trailCyan",
        outfit: "outfitHiVis",
        horn: "hornDuck",
        finish: "finishMatte",
        windowTint: "windowTintSmoke",
        lightTint: "lightTintIce",
      }),
    );
    expect(look).toMatchObject({
      paint: "#1e5b3a",
      roofSign: "#ff2e9a",
      trail: "#22d3ee",
      outfit: "#e6ff00",
      horn: "duck",
      finish: "matte",
      windowTint: "#050608",
      lightTint: "#cfe6ff",
    });
  });

  it("turns parts into variant indices", () => {
    const look = cabLook(build({ spoiler: "spoilerDelete", rims: "rimsDish" }));
    expect(look.parts).toMatchObject({ spoiler: 2, rims: 1, hood: 0 });
  });

  it("layers band, stripe and graphic", () => {
    const look = cabLook(build({ decalGraphic: "graphicFlames", decalStripe: "stripeSpeed" }));
    expect(look.decals).toEqual([
      { design: "checker", color: "#1b1b1f" },
      { design: "speed", color: "#1b1b1f" },
      { design: "flames", color: "#ff6a00" },
    ]);
  });

  it("drops the band when it is switched off", () => {
    expect(cabLook(build({ decalBand: "bandOff" })).decals).toEqual([]);
  });

  describe("with the London body", () => {
    it("paints black with no decals", () => {
      const look = cabLook(build({}, { body: "london" }));
      expect(look.paint).toBe(LONDON_PAINT);
      expect(look.decals).toEqual([]);
    });
  });

  describe("with an item in the wrong slot", () => {
    it("ignores it", () => {
      expect(cabLook(build({ paint: "trailCyan" })).paint).toBeUndefined();
    });
  });

  describe("with an unknown id", () => {
    it("ignores it", () => {
      const cosmetics = { horn: "hornKazoo", paint: "paintGlitter" } as unknown as CosmeticLoadout;
      expect(cabLook(build(cosmetics))).toEqual(DEFAULT_LOOK);
    });
  });
});

describe("bodyLookKey", () => {
  it("ignores trail, horn and plate", () => {
    const look = cabLook(build({ trail: "trailLime", horn: "hornBus" }, { plate: "CAB 1" }));
    expect(bodyLookKey(look)).toBe(bodyLookKey(DEFAULT_LOOK));
  });

  it("differs per body colour", () => {
    expect(bodyLookKey(cabLook(build({ paint: "paintThamesTeal" })))).not.toBe(
      bodyLookKey(cabLook(build({ paint: "paintRacingGreen" }))),
    );
  });

  it("differs per part variant", () => {
    expect(bodyLookKey(cabLook(build({ hood: "hoodScoop" })))).not.toBe(bodyLookKey(DEFAULT_LOOK));
  });
});
