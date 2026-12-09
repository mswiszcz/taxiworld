import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORLD_RANGE,
  distanceCue,
  FAR_CUTOFF,
  MAX_PAN,
  NEAR_CUTOFF,
  spatialCue,
} from "./spatial.ts";

describe("spatialCue", () => {
  it("returns undefined at or beyond maxDistance", () => {
    expect(spatialCue(DEFAULT_WORLD_RANGE, 0, 1, 0)).toBeUndefined();
    expect(spatialCue(60, 0, 1, 0)).toBeUndefined();
    expect(spatialCue(NaN, 0, 1, 0)).toBeUndefined();
  });

  it("holds full gain and open cutoff inside the near radius", () => {
    expect(spatialCue(0, 5, 0, 1)).toEqual({ gain: 1, pan: 0, cutoff: NEAR_CUTOFF });
  });

  it("applies quadratic rolloff and lowers cutoff with distance", () => {
    const mid = spatialCue(0, 29, 0, 1);
    expect(mid).toBeDefined();
    expect(mid!.gain).toBeCloseTo(0.25);
    expect(mid!.cutoff).toBeCloseTo((NEAR_CUTOFF + FAR_CUTOFF) / 2);
  });

  it("pans right positive and left negative relative to heading", () => {
    const east = spatialCue(20, 0, 0, 1);
    const west = spatialCue(-20, 0, 0, 1);
    expect(east?.pan).toBeCloseTo(MAX_PAN);
    expect(west?.pan).toBeCloseTo(-MAX_PAN);
  });

  it("centers pan in distanceCue", () => {
    expect(distanceCue(29)).toMatchObject({ pan: 0, gain: 0.25 });
  });
});
