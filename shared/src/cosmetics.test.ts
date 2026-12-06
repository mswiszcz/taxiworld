import { describe, expect, it } from "vitest";
import {
  COSMETIC_IDS,
  COSMETICS,
  isCar,
  isShopItemId,
  isTuningPart,
  ownsCar,
  shopPrice,
} from "./cosmetics.ts";
import { PERSONA_PIECES } from "./persona.ts";
import { TUNING_PARTS, TUNING_PART_IDS } from "./tuning.ts";

describe("isTuningPart", () => {
  it("accepts a tuning part id", () => {
    expect(isTuningPart(TUNING_PART_IDS[0]!)).toBe(true);
  });

  it("refuses a cosmetic id", () => {
    expect(isTuningPart(COSMETIC_IDS[0]!)).toBe(false);
  });
});

describe("isCar", () => {
  it("accepts a cab id", () => {
    expect(isCar("tuktuk")).toBe(true);
  });

  it("refuses a cosmetic id", () => {
    expect(isCar("rimsWire")).toBe(false);
  });
});

describe("ownsCar", () => {
  it("owns a free cab without any purchase", () => {
    expect(ownsCar(new Set(), "cabbie")).toBe(true);
  });

  it("refuses a paid cab that was not bought", () => {
    expect(ownsCar(new Set(), "bus")).toBe(false);
  });

  it("owns a paid cab that is in the owned set", () => {
    expect(ownsCar(new Set(["bus"]), "bus")).toBe(true);
  });
});

describe("isShopItemId", () => {
  it("accepts a tuning part id", () => {
    expect(isShopItemId(TUNING_PART_IDS[0]!)).toBe(true);
  });

  it("accepts a cosmetic id", () => {
    expect(isShopItemId(COSMETIC_IDS[0]!)).toBe(true);
  });

  it("refuses an unknown id", () => {
    expect(isShopItemId("nope")).toBe(false);
  });

  it("refuses an empty string", () => {
    expect(isShopItemId("")).toBe(false);
  });
});

describe("shopPrice", () => {
  it("returns the price of a tuning part", () => {
    const id = TUNING_PART_IDS[0]!;
    expect(shopPrice(id)).toBe(TUNING_PARTS[id].price);
  });

  it("returns the price of a cosmetic", () => {
    const id = COSMETIC_IDS[0]!;
    expect(shopPrice(id)).toBe(COSMETICS[id].price);
  });

  it("returns the price of a cab", () => {
    expect(shopPrice("bus")).toBe(900);
  });

  it("returns the catalogue price of a persona piece", () => {
    expect(shopPrice("top_hoodie")).toBe(PERSONA_PIECES.top_hoodie.price);
  });
});
