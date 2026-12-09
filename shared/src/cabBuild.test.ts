import { describe, expect, it } from "vitest";
import {
  cabBody,
  cabBuild,
  cabBuildSchema,
  encodeBuild,
  plateError,
  slotItems,
} from "./cabBuild.ts";
import type { CosmeticLoadout } from "./cosmetics.ts";

const FULL: CosmeticLoadout = {
  paint: "paintPillarBoxRed",
  finish: "finishPearl",
  roofSign: "roofSignLime",
  horn: "hornDuck",
  decalGraphic: "graphicFlames",
  windowTint: "windowTintSmoke",
  hood: "hoodScoop",
  rims: "rimsSplit",
};

describe("plateError", () => {
  it.each(["CAB 42", "TXW-01", "AB", "LONDON 1"])("accepts %s", (plate) => {
    expect(plateError(plate)).toBeUndefined();
  });

  it.each([
    ["one character", "A"],
    ["nine characters", "ABCDEFGHI"],
    ["lower case", "cab"],
    ["a leading space", " CAB"],
    ["a trailing hyphen", "CAB-"],
    ["symbols", "CA$H"],
  ])("rejects %s", (_case, plate) => {
    expect(plateError(plate)).toBe("Use 2–8 letters, digits, spaces or hyphens.");
  });

  it.each(["AB12 CDE", "AB12CDE"])("rejects the UK format %s", (plate) => {
    expect(plateError(plate)).toMatch(/real number plate/);
  });

  it("rejects offensive text", () => {
    expect(plateError("FUCK")).toBe("Pick a different plate.");
  });
});

describe("cabBody", () => {
  it("keeps the London body on the cab", () => {
    expect(cabBody("cabbie", "london")).toBe("london");
  });

  describe("with another car", () => {
    it("uses the hackney", () => {
      expect(cabBody("roadster", "london")).toBe("hackney");
    });
  });

  it("without a body uses the hackney", () => {
    expect(cabBody("cabbie", undefined)).toBe("hackney");
  });
});

describe("cabBuild", () => {
  it("keeps every slot on the hackney cab", () => {
    expect(cabBuild("cabbie", "hackney", FULL, "CAB 1").cosmetics).toEqual(FULL);
  });

  it("keeps only London kinds on London", () => {
    expect(cabBuild("cabbie", "london", FULL, undefined)).toEqual({
      body: "london",
      cosmetics: { roofSign: "roofSignLime", horn: "hornDuck" },
      plate: undefined,
    });
  });

  it("keeps plateBg and plateBorder on London body as well as hackney", () => {
    const plateCosmetics: CosmeticLoadout = {
      ...FULL,
      plateBg: "plateBgYellow",
      plateBorder: "plateBorderGold",
    };
    expect(cabBuild("cabbie", "london", plateCosmetics, undefined).cosmetics).toEqual({
      roofSign: "roofSignLime",
      horn: "hornDuck",
      plateBg: "plateBgYellow",
      plateBorder: "plateBorderGold",
    });
    expect(cabBuild("cabbie", "hackney", plateCosmetics, undefined).cosmetics).toEqual(
      plateCosmetics,
    );
  });

  it("keeps universal body parts and decals on every car", () => {
    const { cosmetics } = cabBuild("hatch", "hackney", FULL, undefined);
    expect(cosmetics.hood).toBe("hoodScoop");
    expect(cosmetics.rims).toBe("rimsSplit");
    expect(cosmetics.decalGraphic).toBe("graphicFlames");
    expect(cosmetics.paint).toBe("paintPillarBoxRed");
  });

  it("drops an item worn in the wrong kind", () => {
    const { cosmetics } = cabBuild("cabbie", "hackney", { paint: "hornDuck" }, undefined);
    expect(cosmetics).toEqual({});
  });
});

describe("encodeBuild", () => {
  it("round-trips through the schema", () => {
    const build = cabBuild("cabbie", "hackney", FULL, undefined);
    expect(cabBuildSchema.parse(encodeBuild(build))).toEqual(build);
  });

  it("round-trips a London build", () => {
    const build = cabBuild("cabbie", "london", FULL, undefined);
    expect(cabBuildSchema.parse(encodeBuild(build))).toEqual(build);
  });

  it("round-trips a new paint and decal", () => {
    const cosmetics: CosmeticLoadout = {
      paint: "paintMint",
      decalGraphic: "graphicStars",
      decalWrap: "wrapMwHero",
      decalColor: "decalCyan",
    };
    const build = cabBuild("cabbie", "hackney", cosmetics, undefined);
    expect(cabBuildSchema.parse(encodeBuild(build)).cosmetics).toEqual(cosmetics);
  });

  it("round-trips plateBg and plateBorder", () => {
    const cosmetics: CosmeticLoadout = {
      plateBg: "plateBgNavy",
      plateBorder: "plateBorderCyan",
    };
    const build = cabBuild("cabbie", "hackney", cosmetics, undefined);
    expect(cabBuildSchema.parse(encodeBuild(build)).cosmetics).toEqual(cosmetics);
  });

  it("leaves the plate off the wire", () => {
    const build = cabBuild("cabbie", "hackney", FULL, "CAB 42");
    expect(cabBuildSchema.parse(encodeBuild(build)).plate).toBeUndefined();
  });

  it("packs a stock build into a short string", () => {
    const text = encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined });
    expect(text).toMatch(/^2h0+$/);
    expect(text.length).toBeLessThanOrEqual(32);
  });
});

describe("cabBuildSchema", () => {
  const stock = encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined });

  it("decodes a build string", () => {
    expect(cabBuildSchema.parse("2h2202210001000102000").cosmetics).toEqual({
      paint: "paintPillarBoxRed",
      finish: "finishPearl",
      roofSign: "roofSignLime",
      horn: "hornDuck",
      decalGraphic: "graphicFlames",
      windowTint: "windowTintSmoke",
      hood: "hoodScoop",
      rims: "rimsSplit",
    });
  });

  describe("with an unknown index", () => {
    it("falls back to stock for that slot", () => {
      const decoded = cabBuildSchema.parse(`2hz${stock.slice(3)}`);
      expect(decoded.cosmetics.paint).toBeUndefined();
    });
  });

  describe("with slots from a newer server", () => {
    it("ignores the extra slots", () => {
      expect(cabBuildSchema.parse(`${stock}1111`).cosmetics).toEqual({});
    });
  });

  describe("with slots from an older server", () => {
    it("treats the missing slots as stock", () => {
      expect(cabBuildSchema.parse("2l2").cosmetics).toEqual({ paint: "paintPillarBoxRed" });
    });
  });

  describe("with a version-1 build", () => {
    it("refuses the old string", () => {
      expect(cabBuildSchema.safeParse("1h").success).toBe(false);
    });
  });

  it.each([
    ["an unknown version", `3${stock.slice(1)}`],
    ["a build without a version", stock.slice(1)],
    ["an unknown body", stock.replace("h", "x")],
    ["an upper-case slot", `${stock}A`],
    ["an overlong slot list", `${stock}${"0".repeat(64)}`],
  ])("rejects %s", (_case, text) => {
    expect(cabBuildSchema.safeParse(text).success).toBe(false);
  });
});

describe("slotItems", () => {
  const kindOf = (id: string) => id.charAt(0);

  it("groups ids by kind in list order", () => {
    expect(slotItems(["a", "b"], ["a1", "b1", "a2"], kindOf)).toEqual({
      a: ["a1", "a2"],
      b: ["b1"],
    });
  });

  it("fits 35 ids in a kind", () => {
    const ids = Array.from({ length: 35 }, (_, i) => `a${i}`);
    expect(slotItems(["a"], ids, kindOf).a).toHaveLength(35);
  });

  describe("with 36 ids in a kind", () => {
    it("throws", () => {
      const ids = Array.from({ length: 36 }, (_, i) => `a${i}`);
      expect(() => slotItems(["a"], ids, kindOf)).toThrow("Cosmetic kind a has 36 items");
    });
  });
});
