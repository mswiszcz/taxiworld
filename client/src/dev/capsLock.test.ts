import { describe, expect, it } from "vitest";
import { CapsLockToggle } from "./capsLock.ts";

function ev(
  code: string,
  opts: {
    mod?: boolean;
    repeat?: boolean;
    altKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
  } = {},
) {
  return {
    code,
    repeat: opts.repeat ?? false,
    altKey: opts.altKey ?? false,
    ctrlKey: opts.ctrlKey ?? false,
    metaKey: opts.metaKey ?? false,
    getModifierState: (key: string) => (key === "CapsLock" ? Boolean(opts.mod) : false),
  };
}

describe("CapsLockToggle", () => {
  it("toggles once per press on macOS (keydown on engage, keyup-only on release)", () => {
    const toggle = new CapsLockToggle();

    // 1st press: macOS turns CapsLock ON -> fires keydown(mod=true), no keyup.
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true }))).toBe(true);

    // 2nd press: macOS turns CapsLock OFF -> fires ONLY keyup(mod=false).
    expect(toggle.onKeyUp(ev("CapsLock", { mod: false }))).toBe(true);

    // 3rd press: ON again -> keydown(mod=true).
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true }))).toBe(true);
  });

  it("toggles once per press on Windows/Linux (keydown + keyup pair)", () => {
    const toggle = new CapsLockToggle();

    // Modern Windows/Linux: keydown(mod=true) then keyup(mod=true).
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true }))).toBe(true);
    expect(toggle.onKeyUp(ev("CapsLock", { mod: true }))).toBe(false);

    // Legacy Windows/Chromium: keydown(mod=false) then keyup(mod=true), then keydown(mod=true) + keyup(mod=false).
    expect(toggle.onKeyDown(ev("CapsLock", { mod: false }))).toBe(true);
    expect(toggle.onKeyUp(ev("CapsLock", { mod: true }))).toBe(false);
  });

  it("handles starting when CapsLock was already engaged on macOS", () => {
    const toggle = new CapsLockToggle();
    // User starts with CapsLock already ON; first press turns it OFF -> keyup-only(mod=false).
    expect(toggle.onKeyUp(ev("CapsLock", { mod: false }))).toBe(true);
    // Next press turns it ON -> keydown(mod=true).
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true }))).toBe(true);
  });

  it("ignores repeats, non-CapsLock keys, and modifier combinations", () => {
    const toggle = new CapsLockToggle();
    expect(toggle.onKeyDown(ev("KeyW", { mod: false }))).toBe(false);
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true, repeat: true }))).toBe(false);
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true, altKey: true }))).toBe(false);
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true, ctrlKey: true }))).toBe(false);
    expect(toggle.onKeyDown(ev("CapsLock", { mod: true, metaKey: true }))).toBe(false);
    expect(toggle.onKeyUp(ev("KeyW", { mod: false }))).toBe(false);
  });
});
