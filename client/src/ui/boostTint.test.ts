import { describe, expect, it, vi } from "vitest";
import { BoostTint, speedLineLevel } from "./boostTint.ts";

function fakeRoot() {
  const setProperty = vi.fn();
  return { root: { hidden: false, style: { setProperty } } as unknown as HTMLElement, setProperty };
}

describe("BoostTint", () => {
  describe("when the profile has no output pass", () => {
    it("is shown", () => {
      const { root } = fakeRoot();
      new BoostTint(true, root);
      expect(root.hidden).toBe(false);
    });
  });

  describe("when the shader grades the frame", () => {
    it("is hidden", () => {
      const { root } = fakeRoot();
      new BoostTint(false, root);
      expect(root.hidden).toBe(true);
    });
  });

  it("writes a changed grade", () => {
    const { root, setProperty } = fakeRoot();
    new BoostTint(true, root).set(0.5);
    expect(setProperty).toHaveBeenCalledWith("--grade", "0.50");
  });

  it("skips an identical grade", () => {
    const { root, setProperty } = fakeRoot();
    const tint = new BoostTint(true, root);
    tint.set(0.5);
    tint.set(0.5);
    tint.set(0.501);
    expect(setProperty).toHaveBeenCalledTimes(1);
  });

  it("skips the resting zero", () => {
    const { root, setProperty } = fakeRoot();
    new BoostTint(true, root).set(0);
    expect(setProperty).not.toHaveBeenCalled();
  });

  it("writes the return to zero", () => {
    const { root, setProperty } = fakeRoot();
    const tint = new BoostTint(true, root);
    tint.set(1);
    tint.set(0);
    expect(setProperty).toHaveBeenLastCalledWith("--grade", "0.00");
  });
});

describe("speedLineLevel", () => {
  it("keeps the lines the cab already shows", () => {
    expect(speedLineLevel(0.9, 0)).toBe(0.9);
  });

  it("lets the lines fade with the boost grade", () => {
    expect(speedLineLevel(0, 1)).toBeGreaterThan(speedLineLevel(0, 0.4));
    expect(speedLineLevel(0, 0.4)).toBeGreaterThan(0);
  });

  it("never beats the full lines of a held boost", () => {
    expect(speedLineLevel(1, 1)).toBe(1);
  });
});
