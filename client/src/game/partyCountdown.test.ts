import { describe, expect, it } from "vitest";
import { GO } from "./ceremony.ts";
import { countdownBeat, isBenched, secondsToGo } from "./partyCountdown.ts";

describe("secondsToGo", () => {
  it("counts ticks left at the tick rate", () => {
    expect(secondsToGo(300, 240, 0, 30)).toBe(2);
  });

  it("subtracts time since the snapshot", () => {
    expect(secondsToGo(300, 240, 500, 30)).toBe(1.5);
  });

  it("goes negative after GO", () => {
    expect(secondsToGo(300, 330, 0, 30)).toBe(-1);
  });
});

describe("countdownBeat", () => {
  it("shows whole seconds left", () => {
    expect(countdownBeat(2.4, 3)).toEqual({ index: 0, label: "3", go: false });
    expect(countdownBeat(2, 3)).toEqual({ index: 1, label: "2", go: false });
    expect(countdownBeat(0.1, 3)).toEqual({ index: 2, label: "1", go: false });
  });

  it("clamps a late start to the first beat", () => {
    expect(countdownBeat(3.4, 3)).toEqual({ index: 0, label: "3", go: false });
  });

  it("holds GO briefly", () => {
    expect(countdownBeat(0, 3)).toEqual({ index: 3, label: GO, go: true });
    expect(countdownBeat(-0.7, 3)).toMatchObject({ go: true });
  });

  it("ends after the GO hold", () => {
    expect(countdownBeat(-0.75, 3)).toBeUndefined();
  });
});

describe("isBenched", () => {
  it("marks a parked cab off shift", () => {
    expect(isBenched({ parked: true, onShift: false })).toBe(true);
  });

  it("keeps a parked cab on shift", () => {
    expect(isBenched({ parked: true, onShift: true })).toBe(false);
    expect(isBenched({ parked: false, onShift: false })).toBe(false);
  });
});
