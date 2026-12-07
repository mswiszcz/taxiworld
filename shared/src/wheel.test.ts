import { describe, expect, it } from "vitest";
import { WHEEL_SLICES, pickWheelSlice } from "./wheel.ts";

describe("pickWheelSlice", () => {
  it("picks the first slice at 0", () => {
    expect(pickWheelSlice(0)).toEqual({ index: 0, slice: WHEEL_SLICES[0] });
  });

  it("picks the last slice just under 1", () => {
    expect(pickWheelSlice(0.9999)).toEqual({
      index: WHEEL_SLICES.length - 1,
      slice: WHEEL_SLICES.at(-1),
    });
  });

  it("falls back to the first slice for out-of-range rolls", () => {
    expect(pickWheelSlice(-0.1).index).toBe(0);
    expect(pickWheelSlice(1).index).toBe(0);
    expect(pickWheelSlice(Number.NaN).index).toBe(0);
  });

  it("matches slice weights proportionally", () => {
    const total = WHEEL_SLICES.reduce((sum, slice) => sum + slice.weight, 0);
    let cursor = 0;
    WHEEL_SLICES.forEach((slice, index) => {
      const midpoint = (cursor + slice.weight / 2) / total;
      expect(pickWheelSlice(midpoint).index).toBe(index);
      cursor += slice.weight;
    });
  });
});
