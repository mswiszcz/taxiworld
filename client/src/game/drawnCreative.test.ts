import { describe, expect, it } from "vitest";
import type { CreativeCatalog } from "@taxiworld/shared";
import { drawnCreative } from "./drawnCreative.ts";

const parodies: CreativeCatalog = {
  billboard: ["parody-tea-wide", "parody-gym-wide"],
  post: ["parody-pigeon-tall"],
  wall: [],
};

describe("drawnCreative", () => {
  describe("with paid billboards", () => {
    it("draws the assigned creative", () => {
      expect(drawnCreative("billboard", 4, "acme-wide", "paid", parodies)).toBe("acme-wide");
    });

    it("draws an assigned promo", () => {
      expect(drawnCreative("billboard", 4, "house-advertise-wide", "paid", parodies)).toBe(
        "house-advertise-wide",
      );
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
