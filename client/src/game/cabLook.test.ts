import { describe, expect, it } from "vitest";
import type { CabBuild, CosmeticLoadout } from "@taxiworld/shared";
import { DEFAULT_LOOK, LONDON_PAINT, bodyLookKey, cabLook, paintOnlyLook } from "./cabLook.ts";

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

  it("gives the chevron band its design", () => {
    expect(cabLook(build({ decalBand: "bandChevron" })).decals).toEqual([
      { design: "chevron", color: "#1b1b1f" },
    ]);
  });

  it.each([
    ["decalStripe", "stripeTwinGold", "twin", "#d4af37"],
    ["decalStripe", "stripeSide", "sweep", "#f5f5f5"],
    ["decalGraphic", "graphicUnionJack", "flag", "#ffffff"],
    ["decalGraphic", "graphicCheckers", "finish", "#1b1b1f"],
    ["decalGraphic", "graphicStars", "stars", "#ffd23f"],
  ] as const)("layers %s %s over the band", (kind, id, design, color) => {
    expect(cabLook(build({ [kind]: id })).decals).toEqual([
      { design: "checker", color: "#1b1b1f" },
      { design, color },
    ]);
  });

  it.each([
    ["hornChime", "chime"],
    ["hornTuk", "tuk"],
  ] as const)("plays %s as its own voice", (horn, voice) => {
    expect(cabLook(build({ horn })).horn).toBe(voice);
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

  it("ignores window tint and plain finishes", () => {
    const look = cabLook(build({ windowTint: "windowTintSmoke", finish: "finishMatte" }));
    expect(bodyLookKey(look)).toBe(bodyLookKey(DEFAULT_LOOK));
    expect(bodyLookKey(cabLook(build({ finish: "finishMetallic" })))).toBe(
      bodyLookKey(DEFAULT_LOOK),
    );
  });

  it("keeps the pearl sheen apart", () => {
    expect(bodyLookKey(cabLook(build({ finish: "finishPearl" })))).not.toBe(
      bodyLookKey(DEFAULT_LOOK),
    );
  });
});

describe("paintOnlyLook", () => {
  it("keeps the paint and drops the rest", () => {
    const full = cabLook(
      build({ paint: "paintThamesTeal", hood: "hoodScoop", decalStripe: "stripeSpeed" }),
    );
    const paintOnly = cabLook(build({ paint: "paintThamesTeal" }));
    expect(bodyLookKey(paintOnlyLook(full))).toBe(bodyLookKey(paintOnly));
  });

  it("leaves a stock look as it is", () => {
    expect(bodyLookKey(paintOnlyLook(DEFAULT_LOOK))).toBe(bodyLookKey(DEFAULT_LOOK));
  });

  describe("with the London body", () => {
    it("stays black without decals", () => {
      const london = cabLook(build({ hood: "hoodScoop" }, { body: "london" }));
      expect(paintOnlyLook(london)).toMatchObject({ paint: LONDON_PAINT, decals: [] });
    });
  });
});
