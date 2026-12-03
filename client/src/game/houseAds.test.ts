import { describe, expect, it } from "vitest";
import type { CreativeCatalog } from "@taxiworld/shared";
import { drawnCreative } from "./houseAds.ts";

const parodies: CreativeCatalog = {
  billboard: ["parody-tea-wide", "parody-gym-wide"],
  post: ["parody-pigeon-tall"],
  wall: [],
};

const catalog: CreativeCatalog = {
  billboard: ["house-parties-wide", "house-shop-wide", "house-advertise-wide"],
  post: ["house-advertise-tall"],
  wall: ["house-shop-mural"],
};

describe("drawnCreative", () => {
  describe("with paid billboards", () => {
    it("draws the assigned creative", () => {
      expect(drawnCreative("billboard", 4, "acme-wide", "paid", catalog)).toBe("acme-wide");
    });

    it("draws an assigned promo", () => {
      expect(drawnCreative("billboard", 4, "house-advertise-wide", "paid", catalog)).toBe(
        "house-advertise-wide",
      );
    });
  });

  describe("with house billboards", () => {
    it("keeps an assigned house creative", () => {
      expect(drawnCreative("billboard", 4, "house-shop-wide", "house", catalog)).toBe(
        "house-shop-wide",
      );
    });

    it("swaps a sell-your-ad promo for a house one", () => {
      expect(drawnCreative("billboard", 0, "house-advertise-wide", "house", catalog)).toBe(
        "house-parties-wide",
      );
      expect(drawnCreative("billboard", 1, "house-advertise-wide", "house", catalog)).toBe(
        "house-shop-wide",
      );
    });

    it("blanks a promo with no house swap", () => {
      expect(drawnCreative("post", 3, "house-advertise-tall", "house", catalog)).toBe("");
    });

    it("swaps a paid creative for a house one", () => {
      expect(drawnCreative("billboard", 0, "acme-wide", "house", catalog)).toBe(
        "house-parties-wide",
      );
      expect(drawnCreative("billboard", 1, "acme-wide", "house", catalog)).toBe("house-shop-wide");
    });

    it("picks the same swap for a slot", () => {
      expect(drawnCreative("billboard", 7, "acme-wide", "house", catalog)).toBe(
        drawnCreative("billboard", 7, "other-wide", "house", catalog),
      );
    });

    it("never swaps in a sell-your-ad promo", () => {
      for (let slot = 0; slot < 6; slot++) {
        expect(drawnCreative("billboard", slot, "acme-wide", "house", catalog)).not.toMatch(
          /^house-advertise-/,
        );
      }
    });

    it("leaves the slot blank with no house swap", () => {
      expect(drawnCreative("post", 3, "acme-tall", "house", catalog)).toBe("");
    });

    it("rejects a house id of another kind", () => {
      expect(drawnCreative("wall", 0, "house-parties-wide", "house", catalog)).toBe(
        "house-shop-mural",
      );
    });

    it("leaves an unassigned slot blank", () => {
      expect(drawnCreative("wall", 0, "", "house", catalog)).toBe("");
    });
  });

  describe("with parody billboards", () => {
    it("swaps a paid creative for a parody", () => {
      expect(drawnCreative("billboard", 0, "acme-wide", "parody", parodies)).toBe(
        "parody-tea-wide",
      );
      expect(drawnCreative("billboard", 1, "acme-wide", "parody", parodies)).toBe(
        "parody-gym-wide",
      );
    });

    it("swaps a house creative for a parody", () => {
      expect(drawnCreative("post", 2, "house-parties-tall", "parody", parodies)).toBe(
        "parody-pigeon-tall",
      );
    });

    it("fills an unassigned slot", () => {
      expect(drawnCreative("billboard", 3, "", "parody", parodies)).toBe("parody-gym-wide");
    });

    it("blanks a kind with no parody", () => {
      expect(drawnCreative("wall", 0, "acme-mural", "parody", parodies)).toBe("");
    });
  });
});
