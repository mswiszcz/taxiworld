import { describe, expect, it } from "vitest";
import { COSMETIC_IDS, COSMETICS, isShopItemId, isTuningPart, shopPrice } from "./cosmetics.ts";
import { TUNING_PARTS, TUNING_PART_IDS } from "./tuning.ts";

describe("isTuningPart", () => {
  it("when given a tuning part id returns true", () => {
    expect(isTuningPart(TUNING_PART_IDS[0]!)).toBe(true);
  });

  it("when given a cosmetic id returns false", () => {
    expect(isTuningPart(COSMETIC_IDS[0]!)).toBe(false);
  });
});

describe("isShopItemId", () => {
  it("when given a tuning part id returns true", () => {
    expect(isShopItemId(TUNING_PART_IDS[0]!)).toBe(true);
  });

  it("when given a cosmetic id returns true", () => {
    expect(isShopItemId(COSMETIC_IDS[0]!)).toBe(true);
  });

  it("when given an unknown id returns false", () => {
    expect(isShopItemId("nope")).toBe(false);
  });

  it("when given an empty string returns false", () => {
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
});
