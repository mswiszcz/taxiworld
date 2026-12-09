import { describe, expect, it } from "vitest";
import { Spring1D, springFrames } from "./spring.ts";

describe("Spring1D", () => {
  it("settles onto a target over repeated 60Hz steps", () => {
    const spring = new Spring1D(0, 210, 15);
    for (let i = 0; i < 120; i++) spring.step(100, 1 / 60);
    expect(Math.abs(spring.value - 100)).toBeLessThan(0.05);
    expect(Math.abs(spring.vel)).toBeLessThan(0.5);
  });

  it("stays finite and bounded under huge dt spikes", () => {
    const spring = new Spring1D(135, 210, 15);
    const next = spring.step(270, 5);
    expect(Number.isFinite(next)).toBe(true);
    expect(Number.isFinite(spring.vel)).toBe(true);
    expect(next).toBeGreaterThanOrEqual(135);
    expect(next).toBeLessThanOrEqual(270);
  });

  it("overshoots after an impulse before converging back to target", () => {
    const spring = new Spring1D(100, 210, 15);
    spring.impulse(60);
    let peak = 100;
    for (let i = 0; i < 60; i++) {
      peak = Math.max(peak, spring.step(100, 1 / 60));
    }
    for (let i = 0; i < 120; i++) spring.step(100, 1 / 60);
    expect(peak).toBeGreaterThan(101.5);
    expect(Math.abs(spring.value - 100)).toBeLessThan(0.05);
  });
});

describe("springFrames", () => {
  it("emits steps + 1 frames, ends at x = 1, and overshoots with arcade tuning", () => {
    const xs: number[] = [];
    const frames = springFrames(18, 280, 15, (x) => {
      xs.push(x);
      return { transform: `scale(${x})` };
    });
    expect(frames).toHaveLength(19);
    expect(xs[xs.length - 1]).toBe(1);
    expect(Math.max(...xs)).toBeGreaterThan(1.05);
  });
});
