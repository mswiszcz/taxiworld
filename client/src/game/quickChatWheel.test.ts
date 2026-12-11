import { DEFAULT_QUICK_CHAT_WHEEL, type QuickChatId } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  QuickChatState,
  WHEEL_DEAD_ZONE_PX,
  WHEEL_SLOTS,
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
    expect(digitToSlot("KeyT")).toBeUndefined();
  });
});

describe("QuickChatState", () => {
  it("fires and closes when holding T, hovering a slice, and releasing T", () => {
    const state = new QuickChatState();
    state.onKeyDownT();
    expect(state.open).toBe(true);
    state.hover(3);
    expect(state.onKeyUpT()).toBe(DEFAULT_QUICK_CHAT_WHEEL[3]);
    expect(state.open).toBe(false);
  });

  it("latches open when T is tapped without hovering, then closes on pick or second T", () => {
    const state = new QuickChatState();
    state.onKeyDownT();
    expect(state.onKeyUpT()).toBeUndefined();
    expect(state.open).toBe(true);
    expect(state.latched).toBe(true);

    // Clicking or pressing digit picks and closes
    expect(state.pick(6)).toBe(DEFAULT_QUICK_CHAT_WHEEL[6]);
    expect(state.open).toBe(false);

    // Second T tap closes latched wheel
    state.onKeyDownT();
    state.onKeyUpT();
    expect(state.open).toBe(true);
    state.onKeyDownT();
    expect(state.open).toBe(false);
  });

  it("picks from custom 8-slot wheel loadouts and resolves ownership when available", () => {
    const custom: QuickChatId[] = ["cooked", "innit", "ez", "mvp", "goat", "rocket", "cash", "tea"];
    const state = new QuickChatState(custom);
    state.onKeyDownT();
    state.hover(0);
    expect(state.onKeyUpT()).toBe("cooked");
    expect(state.pick(1)).toBe("innit");

    expect(resolveQuickChatWheel(custom, new Set(["cooked"]))[0]).toBe("cooked");
    expect(resolveQuickChatWheel(custom, new Set(["cooked"]))).not.toContain("innit");
    expect(resolveQuickChatWheel(custom)).toEqual(custom);
  });
});
