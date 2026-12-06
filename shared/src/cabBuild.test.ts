import { describe, expect, it } from "vitest";
import { cabBody, cabBuild, cabBuildSchema, encodeBuild, plateError } from "./cabBuild.ts";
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

  it("when on another car uses the hackney", () => {
    expect(cabBody("roadster", "london")).toBe("hackney");
  });

  it("without a body uses the hackney", () => {
    expect(cabBody("cabbie", undefined)).toBe("hackney");
  });
});

describe("cabBuild", () => {
  it("keeps every slot on the hackney cab", () => {
    expect(cabBuild("cabbie", "hackney", FULL, "CAB 1").cosmetics).toEqual(FULL);
  });

  it("when London keeps only sign, trail, horn", () => {
    expect(cabBuild("cabbie", "london", FULL, undefined)).toEqual({
      body: "london",
      cosmetics: { roofSign: "roofSignLime", horn: "hornDuck" },
      plate: undefined,
    });
  });

  it("drops parts that don't fit the car", () => {
    const { cosmetics } = cabBuild("hatch", "hackney", FULL, undefined);
    expect(cosmetics.hood).toBeUndefined();
    expect(cosmetics.rims).toBeUndefined();
    expect(cosmetics.paint).toBe("paintPillarBoxRed");
  });

  it("drops an item worn in the wrong kind", () => {
    const { cosmetics } = cabBuild("cabbie", "hackney", { paint: "hornDuck" }, undefined);
    expect(cosmetics).toEqual({});
  });
});

describe("encodeBuild", () => {
  it("round-trips through the schema", () => {
    const build = cabBuild("cabbie", "hackney", FULL, "CAB 42");
    expect(cabBuildSchema.parse(encodeBuild(build))).toEqual(build);
  });

  it("round-trips a London build", () => {
    const build = cabBuild("cabbie", "london", FULL, undefined);
    expect(cabBuildSchema.parse(encodeBuild(build))).toEqual(build);
  });

  it("packs a stock build into a short string", () => {
    const text = encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined });
    expect(text).toMatch(/^0+h$/);
    expect(text.length).toBeLessThanOrEqual(24);
  });
});

describe("cabBuildSchema", () => {
  const stock = encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined });

  it("when an index is unknown falls back to stock", () => {
    const decoded = cabBuildSchema.parse(`z${stock.slice(1)}`);
    expect(decoded.cosmetics.paint).toBeUndefined();
  });

  it("when the plate is a real format drops it", () => {
    expect(cabBuildSchema.parse(`${stock}AB12 CDE`).plate).toBeUndefined();
  });

  it.each([
    ["a short slot list", "000h"],
    ["an unknown body", stock.replace("h", "x")],
    ["a long plate", `${stock}ABCDEFGHI`],
    ["a lower-case plate", `${stock}cab`],
  ])("rejects %s", (_case, text) => {
    expect(cabBuildSchema.safeParse(text).success).toBe(false);
  });
});
