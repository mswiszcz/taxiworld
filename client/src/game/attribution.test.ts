import { describe, expect, it } from "vitest";
import { shortAttribution } from "./format.ts";

describe("shortAttribution", () => {
  it("keeps the first credit and points to the menu", () => {
    expect(shortAttribution("© OpenStreetMap contributors, ODbL; Terrain: Mapzen; EA")).toBe(
      "© OpenStreetMap contributors, ODbL · more credits in the pause menu",
    );
  });

  describe("with a single credit", () => {
    it("shows it unchanged", () => {
      expect(shortAttribution("© OpenStreetMap contributors, ODbL")).toBe(
        "© OpenStreetMap contributors, ODbL",
      );
    });
  });
});
