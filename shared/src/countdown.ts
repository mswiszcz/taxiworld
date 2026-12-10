export const FINAL_COUNTDOWN_SECONDS = 5;

/** Real-time duration (seconds) of each displayed final second `[i, i + 1]` (`1->0` .. `5->4`). */
export const FINAL_COUNTDOWN_REAL_DURATIONS = [1.65, 1.55, 1.4, 1.25, 1.15] as const;

export const FINAL_COUNTDOWN_REAL_TOTAL = 7.0;
export const FINAL_COUNTDOWN_EXTRA_SECONDS = FINAL_COUNTDOWN_REAL_TOTAL - FINAL_COUNTDOWN_SECONDS;

const BUCKET_EPSILON = 1e-9;

/** Clock advance rate (`displaySeconds / realSecond`) at the given displayed time left. */
export function countdownClockRate(displayTimeLeft: number): number {
  if (displayTimeLeft > FINAL_COUNTDOWN_SECONDS) return 1;
  if (displayTimeLeft <= 0) return 1 / FINAL_COUNTDOWN_REAL_DURATIONS[0];
  const bucket = Math.min(
    FINAL_COUNTDOWN_SECONDS - 1,
    Math.max(0, Math.floor(displayTimeLeft - BUCKET_EPSILON)),
  );
  return 1 / FINAL_COUNTDOWN_REAL_DURATIONS[bucket]!;
}

/** Exact real seconds remaining until `0` from the given displayed time left. */
export function realSecondsRemaining(displayTimeLeft: number): number {
  if (displayTimeLeft <= 0) return 0;
  if (displayTimeLeft >= FINAL_COUNTDOWN_SECONDS) {
    return displayTimeLeft + FINAL_COUNTDOWN_EXTRA_SECONDS;
  }
  const whole = Math.min(FINAL_COUNTDOWN_SECONDS - 1, Math.floor(displayTimeLeft));
  let real = 0;
  for (let i = 0; i < whole; i++) {
    real += FINAL_COUNTDOWN_REAL_DURATIONS[i]!;
  }
  return real + (displayTimeLeft - whole) * FINAL_COUNTDOWN_REAL_DURATIONS[whole]!;
}

/** Inverse of `realSecondsRemaining`: displayed clock seconds for `realRemaining` real seconds left. */
export function displaySecondsRemaining(realRemaining: number): number {
  if (realRemaining <= 0) return 0;
  if (realRemaining >= FINAL_COUNTDOWN_REAL_TOTAL) {
    return realRemaining - FINAL_COUNTDOWN_EXTRA_SECONDS;
  }
  let remaining = realRemaining;
  for (let i = 0; i < FINAL_COUNTDOWN_REAL_DURATIONS.length; i++) {
    const duration = FINAL_COUNTDOWN_REAL_DURATIONS[i]!;
    if (remaining <= duration) {
      return i + remaining / duration;
    }
    remaining -= duration;
  }
  return FINAL_COUNTDOWN_SECONDS;
}

/** Advances a displayed clock by `dt` real seconds without bucket-boundary drift. */
export function stepCountdownClock(displayTimeLeft: number, dt: number): number {
  if (displayTimeLeft <= 0) return 0;
  const elapsed = Math.max(0, dt);
  if (elapsed === 0) return displayTimeLeft;
  return displaySecondsRemaining(Math.max(0, realSecondsRemaining(displayTimeLeft) - elapsed));
}
