import { describe, expect, it } from "vitest";
import type { CreativeCatalog } from "@taxiworld/shared";
import { drawnCreative } from "./houseAds.ts";

const catalog: CreativeCatalog = {
  billboard: ["house-parties-wide", "house-shop-wide", "house-advertise-wide"],
  post: ["house-advertise-tall"],
  wall: ["house-shop-mural"],
};

describe("drawnCreative", () => {
  describe("without house-only", () => {
    it("draws the assigned creative", () => {
      expect(drawnCreative("billboard", 4, "acme-wide", false, catalog)).toBe("acme-wide");
    });

    it("draws an assigned promo", () => {
      expect(drawnCreative("billboard", 4, "house-advertise-wide", false, catalog)).toBe(
        "house-advertise-wide",
      );
    });
  });

  describe("with house-only", () => {
    it("keeps an assigned house creative", () => {
      expect(drawnCreative("billboard", 4, "house-shop-wide", true, catalog)).toBe(
        "house-shop-wide",
      );
    });

    it("swaps a sell-your-ad promo for a house one", () => {
      expect(drawnCreative("billboard", 0, "house-advertise-wide", true, catalog)).toBe(
        "house-parties-wide",
      );
      expect(drawnCreative("billboard", 1, "house-advertise-wide", true, catalog)).toBe(
        "house-shop-wide",
      );
    });

    it("blanks a promo with no house swap", () => {
      expect(drawnCreative("post", 3, "house-advertise-tall", true, catalog)).toBe("");
    });

    it("swaps a paid creative for a house one", () => {
      expect(drawnCreative("billboard", 0, "acme-wide", true, catalog)).toBe("house-parties-wide");
      expect(drawnCreative("billboard", 1, "acme-wide", true, catalog)).toBe("house-shop-wide");
    });

    it("picks the same swap for a slot", () => {
      expect(drawnCreative("billboard", 7, "acme-wide", true, catalog)).toBe(
        drawnCreative("billboard", 7, "other-wide", true, catalog),
      );
    });

    it("never swaps in a sell-your-ad promo", () => {
      for (let slot = 0; slot < 6; slot++) {
        expect(drawnCreative("billboard", slot, "acme-wide", true, catalog)).not.toMatch(
          /^house-advertise-/,
        );
      }
    });

    it("leaves the slot blank with no house swap", () => {
      expect(drawnCreative("post", 3, "acme-tall", true, catalog)).toBe("");
    });

    it("rejects a house id of another kind", () => {
      expect(drawnCreative("wall", 0, "house-parties-wide", true, catalog)).toBe(
        "house-shop-mural",
      );
    });

    it("leaves an unassigned slot blank", () => {
      expect(drawnCreative("wall", 0, "", true, catalog)).toBe("");
    });
  });
});
