import { describe, expect, it } from "vitest";
import { tabForKey } from "./menuTabs.ts";

describe("tabForKey", () => {
  it("moves right to the next tab", () => {
    expect(tabForKey("howTo", "ArrowRight")).toBe("controls");
  });

  it("wraps right from the last tab", () => {
    expect(tabForKey("settings", "ArrowRight")).toBe("howTo");
  });

  it("wraps left from the first tab", () => {
    expect(tabForKey("howTo", "ArrowLeft")).toBe("settings");
  });

  it("jumps to the ends with Home and End", () => {
    expect(tabForKey("controls", "Home")).toBe("howTo");
    expect(tabForKey("controls", "End")).toBe("settings");
  });

  describe("with any other key", () => {
    it("stays put", () => {
      expect(tabForKey("controls", "Enter")).toBeUndefined();
    });
  });
});
