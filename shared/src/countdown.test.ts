import { describe, expect, it } from "vitest";
import {
  FINAL_COUNTDOWN_EXTRA_SECONDS,
  FINAL_COUNTDOWN_REAL_DURATIONS,
  FINAL_COUNTDOWN_REAL_TOTAL,
  FINAL_COUNTDOWN_SECONDS,
  countdownClockRate,
  displaySecondsRemaining,
  realSecondsRemaining,
  stepCountdownClock,
} from "./countdown.ts";

describe("countdown", () => {
  it("inverts realSecondsRemaining and displaySecondsRemaining across all ranges", () => {
    for (const display of [0, 0.25, 0.8, 1, 1.5, 2.5, 3.2, 4.99, 5, 10, 180]) {
      expect(displaySecondsRemaining(realSecondsRemaining(display))).toBeCloseTo(display, 9);
    }
    expect(realSecondsRemaining(-1)).toBe(0);
    expect(displaySecondsRemaining(-1)).toBe(0);
  });

  it("stretches the final 5 displayed seconds progressively to 7.0 real seconds", () => {
    expect(realSecondsRemaining(FINAL_COUNTDOWN_SECONDS)).toBeCloseTo(
      FINAL_COUNTDOWN_REAL_TOTAL,
      9,
    );
    expect(realSecondsRemaining(1)).toBeCloseTo(FINAL_COUNTDOWN_REAL_DURATIONS[0], 9);
    expect(realSecondsRemaining(5) - realSecondsRemaining(4)).toBeCloseTo(1.15, 9);
    expect(realSecondsRemaining(4) - realSecondsRemaining(3)).toBeCloseTo(1.25, 9);
    expect(realSecondsRemaining(3) - realSecondsRemaining(2)).toBeCloseTo(1.4, 9);
    expect(realSecondsRemaining(2) - realSecondsRemaining(1)).toBeCloseTo(1.55, 9);
    expect(realSecondsRemaining(1) - realSecondsRemaining(0)).toBeCloseTo(1.65, 9);
    expect(realSecondsRemaining(180)).toBeCloseTo(180 + FINAL_COUNTDOWN_EXTRA_SECONDS, 9);
  });

  it("steps smoothly across the 6 -> 5 -> 0 seam with matching clock rates", () => {
    expect(countdownClockRate(6)).toBe(1);
    expect(countdownClockRate(5)).toBeCloseTo(1 / 1.15, 9);
    expect(countdownClockRate(1)).toBeCloseTo(1 / 1.65, 9);

    let timeLeft = 6;
    const dt = 1 / 30;
    let ticks = 0;
    while (timeLeft > 1e-9) {
      const next = stepCountdownClock(timeLeft, dt);
      expect(next).toBeLessThan(timeLeft);
      timeLeft = next;
      ticks++;
    }
    // 1.0 real s from 6 -> 5, plus 7.0 real s from 5 -> 0 = 8.0 s (240 ticks at 30 Hz).
    expect(ticks).toBe(240);
  });
});
