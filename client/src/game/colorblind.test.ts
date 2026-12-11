import { describe, expect, it, vi } from "vitest";
import {
  COLORBLIND_PASSENGER_HEX,
  applyColorblindClass,
  customerMarkerShape,
  minimapColors,
  passengerDotColor,
} from "./colorblind.ts";

describe("minimapColors", () => {
  it("uses green defaults and yellow/blue/magenta high-contrast hues when colorblind is on", () => {
    const normal = minimapColors(false);
    const cb = minimapColors(true);
    expect(normal.carrying).toBe("#3be37a");
    expect(normal.eventShut).toBe("#e5484d");
    expect(cb.carrying).toBe("#ffc21a");
    expect(cb.eventShut).toBe("#ff4db8");
    expect(cb.eventRoadworks).toBe("#38bdf8");
    expect(cb.revenge).toBe("#ff4db8");
  });
});

describe("passengerDotColor and customerMarkerShape", () => {
  it("returns fallback when off and distinct palette + shapes when on", () => {
    expect(passengerDotColor("regular", "#22c55e", false)).toBe("#22c55e");
    expect(passengerDotColor("regular", "#22c55e", true)).toBe(COLORBLIND_PASSENGER_HEX.regular);
    expect(customerMarkerShape("regular")).toBe("circle");
    expect(customerMarkerShape("impatient")).toBe("triangle");
    expect(customerMarkerShape("vip")).toBe("diamond");
    expect(customerMarkerShape("drifter")).toBe("square");
    expect(customerMarkerShape("menace")).toBe("square");
  });
});

describe("applyColorblindClass", () => {
  it("toggles the colorblind class on document.documentElement", () => {
    const toggle = vi.fn();
    vi.stubGlobal("document", { documentElement: { classList: { toggle } } });
    applyColorblindClass(true);
    applyColorblindClass(false);
    expect(toggle).toHaveBeenNthCalledWith(1, "colorblind", true);
    expect(toggle).toHaveBeenNthCalledWith(2, "colorblind", false);
    vi.unstubAllGlobals();
  });
});
