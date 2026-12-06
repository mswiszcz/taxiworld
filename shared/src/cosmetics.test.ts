import { describe, expect, it } from "vitest";
import { COSMETIC_IDS, COSMETICS, isShopItemId, isTuningPart, shopPrice } from "./cosmetics.ts";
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

describe("isShopItemId", () => {
  it("accepts a tuning part id", () => {
    expect(isShopItemId(TUNING_PART_IDS[0]!)).toBe(true);
  });

  it("accepts a cosmetic id", () => {
    expect(isShopItemId(COSMETIC_IDS[0]!)).toBe(true);
  });

  it("accepts a persona piece id", () => {
    expect(isShopItemId("top_hoodie")).toBe(true);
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

  it("returns the catalogue price of a persona piece", () => {
    expect(shopPrice("top_hoodie")).toBe(PERSONA_PIECES.top_hoodie.price);
  });
});
