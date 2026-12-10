import { describe, expect, it } from "vitest";
import { FpsGuardrail } from "./fpsGuardrail.ts";

function feed(guard: FpsGuardrail, frameMs: number, count: number): (string | undefined)[] {
  return Array.from({ length: count }, () => guard.sample(frameMs));
}

describe("FpsGuardrail", () => {
  it("waits for 30 frames and >= 5000 ms of sustained >28 ms p95 before disabling post", () => {
    const guard = new FpsGuardrail({ hasPost: true, hasShadows: true });
    // First 29 frames populate window: no action yet
    expect(feed(guard, 40, 29).every((a) => a === undefined)).toBe(true);

    // Frame 30 starts accumulating at 40 ms -> needs 125 hot frames (= 5000 ms)
    const actions = feed(guard, 40, 124);
    expect(actions.every((a) => a === undefined)).toBe(true);
    expect(guard.sample(40)).toBe("disablePost");
  });

  it("resets the hot streak when frame times drop below threshold", () => {
    const guard = new FpsGuardrail({ hasPost: true, hasShadows: true });
    feed(guard, 40, 30);
    feed(guard, 40, 100); // 4040 ms hot
    // Recover below 28 ms across the window
    feed(guard, 16, 30);
    // Heating up again must require a fresh 5000 ms
    expect(feed(guard, 50, 50).every((a) => a === undefined)).toBe(true);
  });

  it("escalates from disablePost to disableShadows on sustained slow frames", () => {
    const guard = new FpsGuardrail({ hasPost: true, hasShadows: true });
    feed(guard, 50, 29);
    expect(feed(guard, 50, 100)).toContain("disablePost");
    expect(feed(guard, 50, 100)).toContain("disableShadows");
    expect(feed(guard, 50, 200).every((a) => a === undefined)).toBe(true);
  });

  it("emits disableShadows immediately on first trigger when post is already off", () => {
    const guard = new FpsGuardrail({ hasPost: false, hasShadows: true });
    feed(guard, 50, 29);
    expect(feed(guard, 50, 100)).toContain("disableShadows");
  });
});
