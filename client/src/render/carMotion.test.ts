import { describe, expect, it } from "vitest";
import { DOOR_SECONDS, PUMP_SECONDS, armRaise, doorSwing } from "./carMotion.ts";

describe("armRaise", () => {
  it("rests the arm before a tip", () => {
    expect(armRaise(-0.1)).toBe(0);
  });

  it("raises the arm mid pump", () => {
    expect(armRaise(PUMP_SECONDS / 2)).toBeGreaterThan(1.4);
  });

  it("lowers the arm afterwards", () => {
    expect(armRaise(PUMP_SECONDS)).toBe(0);
  });
});

describe("doorSwing", () => {
  it("swings the door wide open", () => {
    expect(doorSwing(0.5)).toBeGreaterThan(1);
  });

  it("starts shut", () => {
    expect(doorSwing(0)).toBe(0);
  });

  it("shuts the door afterwards", () => {
    expect(doorSwing(DOOR_SECONDS)).toBe(0);
  });
});
