import { DEFAULT_QUICK_CHAT_WHEEL, type QuickChatId } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  QuickChatState,
  WHEEL_DEAD_ZONE_PX,
  WHEEL_SLOTS,
  WHEEL_VIRTUAL_RADIUS_PX,
  advanceVirtualPointer,
  digitToSlot,
  resolveQuickChatWheel,
  slotFromOffset,
  slotPosition,
} from "./quickChatWheel.ts";

describe("quickChatWheel geometry", () => {
  it("returns undefined inside the dead zone", () => {
    expect(slotFromOffset(0, 0)).toBeUndefined();
    expect(slotFromOffset(WHEEL_DEAD_ZONE_PX - 1, 0)).toBeUndefined();
  });

  it("maps directions clockwise starting at 12 o'clock", () => {
    expect(WHEEL_SLOTS).toBe(8);
    expect(slotFromOffset(0, -80)).toBe(0);
    expect(slotFromOffset(80, -80)).toBe(1);
    expect(slotFromOffset(80, 0)).toBe(2);
    expect(slotFromOffset(80, 80)).toBe(3);
    expect(slotFromOffset(0, 80)).toBe(4);
    expect(slotFromOffset(-80, 80)).toBe(5);
    expect(slotFromOffset(-80, 0)).toBe(6);
    expect(slotFromOffset(-80, -80)).toBe(7);
  });

  it("places slot 0 at top center and slots around the ring", () => {
    const top = slotPosition(0, 100);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-100);

    const right = slotPosition(2, 100);
    expect(right.x).toBeCloseTo(100);
    expect(right.y).toBeCloseTo(0);
  });

  it("maps digits 1..8 and numpad 1..8 to slots 0..7", () => {
    expect(digitToSlot("Digit1")).toBe(0);
    expect(digitToSlot("Digit8")).toBe(7);
    expect(digitToSlot("Numpad5")).toBe(4);
    expect(digitToSlot("Digit9")).toBeUndefined();
    expect(digitToSlot("KeyQ")).toBeUndefined();
  });

  it("clamps the virtual pointer to the virtual radius for quick reversals", () => {
    const clamped = advanceVirtualPointer(0, 0, 500, 0);
    expect(clamped.x).toBeCloseTo(WHEEL_VIRTUAL_RADIUS_PX);
    expect(clamped.y).toBeCloseTo(0);

    // A short flick back left moves cleanly back toward center instead of fighting 500 px of overshoot.
    const reversed = advanceVirtualPointer(clamped.x, clamped.y, -80, 0);
    expect(reversed.x).toBeCloseTo(WHEEL_VIRTUAL_RADIUS_PX - 80);
    expect(slotFromOffset(reversed.x, reversed.y)).toBe(6);
  });
});

describe("QuickChatState", () => {
  it("fires and closes when holding Q, moving past the dead zone, and releasing Q", () => {
    const state = new QuickChatState();
    state.onKeyDown();
    expect(state.open).toBe(true);
    expect(state.vx).toBe(0);
    expect(state.vy).toBe(0);

    expect(state.moveDelta(24, 24)).toBe(3);
    expect(state.onKeyUp()).toBe(DEFAULT_QUICK_CHAT_WHEEL[3]);
    expect(state.open).toBe(false);
    expect(state.vx).toBe(0);
    expect(state.vy).toBe(0);
  });

  it("closes immediately without latching when Q is tapped without selecting a slice", () => {
    const state = new QuickChatState();
    state.onKeyDown();
    expect(state.moveDelta(4, 4)).toBeUndefined();
    expect(state.onKeyUp()).toBeUndefined();
    expect(state.open).toBe(false);
  });

  it("reverses cleanly across center after a wide sweep and supports click/digit picks", () => {
    const state = new QuickChatState();
    state.onKeyDown();
    expect(state.moveDelta(400, 0)).toBe(2);
    expect(state.moveDelta(-100, 0)).toBe(6);
    expect(state.pickHovered()).toBe(DEFAULT_QUICK_CHAT_WHEEL[6]);
    expect(state.open).toBe(false);

    state.onKeyDown();
    expect(state.pick(4)).toBe(DEFAULT_QUICK_CHAT_WHEEL[4]);
    expect(state.open).toBe(false);
  });

  it("picks from custom 8-slot wheel loadouts and resolves ownership when available", () => {
    const custom: QuickChatId[] = ["cooked", "innit", "ez", "mvp", "goat", "rocket", "cash", "tea"];
    const state = new QuickChatState(custom);
    state.onKeyDown();
    state.moveDelta(0, -30);
    expect(state.onKeyUp()).toBe("cooked");
    expect(state.pick(1)).toBe("innit");

    expect(resolveQuickChatWheel(custom, new Set(["cooked"]))[0]).toBe("cooked");
    expect(resolveQuickChatWheel(custom, new Set(["cooked"]))).not.toContain("innit");
    expect(resolveQuickChatWheel(custom)).toEqual(custom);
  });
});
