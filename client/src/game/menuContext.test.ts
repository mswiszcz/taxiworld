import { describe, expect, it } from "vitest";
import { MATCH_MENU, SCHOOL_MENU, controlRows, menuSettings } from "./menuContext.ts";

const actions = (rows: [string, string][]) => rows.map(([action]) => action);

describe("controlRows", () => {
  describe("with the match menu", () => {
    it("lists every match key", () => {
      expect(actions(controlRows(MATCH_MENU, false))).toEqual([
        "Drive",
        "Handbrake",
        "Crazy Dash",
        "Use item",
        "Next shift",
        "Menu",
        "Camera view",
        "Guide arrow",
        "Map size",
      ]);
    });

    it("lists the item button on touch", () => {
      expect(actions(controlRows(MATCH_MENU, true))).toContain("Use item");
    });

    it("has no next shift row on touch", () => {
      expect(actions(controlRows(MATCH_MENU, true))).not.toContain("Next shift");
    });
  });

  describe("with the school menu", () => {
    it("lists only school keys", () => {
      expect(actions(controlRows(SCHOOL_MENU, false))).toEqual([
        "Drive",
        "Handbrake",
        "Crazy Dash",
        "Retry lesson",
        "Menu",
        "Camera view",
      ]);
    });

    it("has no retry row on touch", () => {
      expect(actions(controlRows(SCHOOL_MENU, true))).not.toContain("Retry lesson");
    });

    it("drops the item button on touch", () => {
      expect(actions(controlRows(SCHOOL_MENU, true))).toEqual([
        "Drive",
        "Handbrake",
        "Crazy Dash",
        "Menu",
      ]);
    });
  });
});

describe("menuSettings", () => {
  it("offers the guide arrow in a match", () => {
    expect(menuSettings(MATCH_MENU)).toEqual(["view", "guideArrow", "sound"]);
  });

  it("hides the guide arrow in the school", () => {
    expect(menuSettings(SCHOOL_MENU)).toEqual(["view", "sound"]);
  });
});
