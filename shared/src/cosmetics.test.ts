import { describe, expect, it } from "vitest";
import {
  COSMETIC_IDS,
  COSMETICS,
  isCosmeticId,
  isShopItemId,
  ownsCar,
  shopPrice,
} from "./cosmetics.ts";
import { PERSONA_ITEMS } from "./persona.ts";
import { QUICK_CHAT_MAP } from "./quickChat.ts";

describe("ownsCar", () => {
  it("owns a free cab without any purchase", () => {
    expect(ownsCar(new Set(), "cabbie")).toBe(true);
  });

  it("refuses a paid cab that was not bought", () => {
    expect(ownsCar(new Set(), "pickup")).toBe(false);
  });

  it("owns a paid cab that is in the owned set", () => {
    expect(ownsCar(new Set(["pickup"]), "pickup")).toBe(true);
  });
});

describe("isShopItemId", () => {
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
  it("returns the price of a cosmetic", () => {
    const id = COSMETIC_IDS[0]!;
    expect(shopPrice(id)).toBe(COSMETICS[id].price);
  });

  it("returns the price of a persona item", () => {
    expect(shopPrice("top_boss")).toBe(PERSONA_ITEMS.top_boss.price);
  });

  it("returns the price of an emote and distinguishes it from car cosmetics", () => {
    expect(isShopItemId("cooked")).toBe(true);
    expect(isCosmeticId("cooked")).toBe(false);
    expect(shopPrice("cooked")).toBe(QUICK_CHAT_MAP.cooked.price);
  });
});
