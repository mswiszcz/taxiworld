import { describe, expect, it } from "vitest";
import { MATCH_MENU, SCHOOL_MENU, arrowHold, controlRows, menuSettings } from "./menuContext.ts";

const actions = (rows: [string, string][]) => rows.map(([action]) => action);

describe("controlRows", () => {
  describe("with the match menu", () => {
    it("lists every match key", () => {
      const rows = controlRows(MATCH_MENU, false);
      expect(actions(rows)).toEqual([
        "Drive",
        "Drift / Air stunt",
        "Nitro",
        "Bash / Yoink",
        "Use item",
        "Quick chat",
        "Next shift",
        "Menu",
        "Camera view",
        "Guide arrow",
        "Minimap mode",
        "Full map",
      ]);
      expect(Object.fromEntries(rows)).toMatchObject({
        "Bash / Yoink": "F · A",
        "Use item": "E · Y",
        "Quick chat": "Hold Q",
      });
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
        "Drift / Air stunt",
        "Nitro",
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
        "Brake / reverse",
        "Drift / Air stunt",
        "Nitro",
        "Menu",
      ]);
    });
  });
});

describe("menuSettings", () => {
  it("offers GPS, the arrow, and colorblind mode in a match", () => {
    expect(menuSettings(MATCH_MENU)).toEqual(["view", "gps", "guideArrow", "colorblind", "sound"]);
  });

  it("hides GPS and the arrow in the school while keeping colorblind mode", () => {
    expect(menuSettings(SCHOOL_MENU)).toEqual(["view", "colorblind", "sound"]);
  });

  it("adds the touch layout only for touch", () => {
    expect(menuSettings(MATCH_MENU, true)).toContain("touchLayout");
    expect(menuSettings(MATCH_MENU)).not.toContain("touchLayout");
    expect(menuSettings(MATCH_MENU, false)).not.toContain("touchLayout");
  });
});

describe("arrowHold", () => {
  it("holds nothing with GPS on for the party and the player", () => {
    expect(arrowHold({ gps: true, partyGpsOff: false })).toBeUndefined();
  });

  it("holds the arrow when the player's GPS is off", () => {
    expect(arrowHold({ gps: false, partyGpsOff: false })).toBe("Needs GPS");
  });

  it("holds the arrow when the party has GPS off", () => {
    expect(arrowHold({ gps: true, partyGpsOff: true })).toBe("Off for this party");
  });

  it("names the party when both GPS switches are off", () => {
    expect(arrowHold({ gps: false, partyGpsOff: true })).toBe("Off for this party");
  });
});
