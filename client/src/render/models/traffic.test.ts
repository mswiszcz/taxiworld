import { describe, expect, it } from "vitest";
import { trafficLook } from "./traffic.ts";

const looks = Array.from({ length: 900 }, (_, id) => trafficLook(id));

describe("trafficLook", () => {
  it("is stable for a car", () => {
    expect(trafficLook(17)).toEqual(trafficLook(17));
  });

  it("keeps buses rare", () => {
    const buses = looks.filter((look) => look.variant === "bus").length;
    expect(buses / looks.length).toBeLessThan(0.15);
  });

  it("mixes body styles and colours", () => {
    expect(new Set(looks.map((look) => look.variant)).size).toBe(7);
    expect(new Set(looks.map((look) => look.color)).size).toBeGreaterThanOrEqual(6);
  });

  it("paints black cabs black", () => {
    const cabs = looks.filter((look) => look.variant === "blackcab");
    expect(new Set(cabs.map((look) => look.color))).toEqual(new Set(["#1b1b1f"]));
  });
});
