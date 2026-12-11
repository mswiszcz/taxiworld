import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUICK_CHAT_WHEEL,
  PODIUM_EMOTE_COOLDOWN_SECONDS,
  QUICK_CHAT_COOLDOWN_SECONDS,
  QUICK_CHAT_EMOTES,
  QUICK_CHAT_IDS,
  QUICK_CHAT_WHEEL_SIZE,
  SHOP_ITEM_IDS,
  gameplayMessageSchema,
  ownsQuickChat,
  sanitiseQuickChatWheel,
  shopPrice,
} from "./index.ts";

describe("quickChat", () => {
  it("defines 29 unique emotes (8 free starters + 21 paid unlockables) with valid metadata", () => {
    expect(QUICK_CHAT_EMOTES).toHaveLength(29);
    expect(QUICK_CHAT_IDS).toHaveLength(29);
    expect(new Set(QUICK_CHAT_IDS).size).toBe(29);
    expect(new Set(QUICK_CHAT_EMOTES.map((e) => e.label)).size).toBe(29);
    expect(new Set(SHOP_ITEM_IDS).size).toBe(SHOP_ITEM_IDS.length);

    const free = QUICK_CHAT_EMOTES.filter((e) => e.price === 0);
    const paid = QUICK_CHAT_EMOTES.filter((e) => e.price > 0);
    expect(free).toHaveLength(8);
    expect(paid).toHaveLength(21);
    expect(PODIUM_EMOTE_COOLDOWN_SECONDS).toBeGreaterThan(0);
    expect(PODIUM_EMOTE_COOLDOWN_SECONDS).toBeLessThan(QUICK_CHAT_COOLDOWN_SECONDS);
    expect(DEFAULT_QUICK_CHAT_WHEEL).toHaveLength(QUICK_CHAT_WHEEL_SIZE);
    expect(DEFAULT_QUICK_CHAT_WHEEL.every((id) => shopPrice(id) === 0)).toBe(true);

    for (const emote of QUICK_CHAT_EMOTES) {
      expect(emote.label.length).toBeGreaterThan(0);
      expect(emote.accent).toMatch(/^#[0-9a-f]{6}$/i);
      expect(shopPrice(emote.id)).toBe(emote.price);
    }
  });

  it("sanitises custom wheels by enforcing ownership and uniqueness", () => {
    const empty = new Set<string>();
    expect(sanitiseQuickChatWheel(undefined, empty)).toEqual(DEFAULT_QUICK_CHAT_WHEEL);
    expect(ownsQuickChat("yoink", empty)).toBe(true);
    expect(ownsQuickChat("cooked", empty)).toBe(false);

    // Unowned paid emotes and duplicates fall back to unused free starters
    const sanitised = sanitiseQuickChatWheel(
      ["cooked", "yoink", "yoink", "innit", "tea", "crown", "fire", "beep"],
      new Set(["cooked"]),
    );
    expect(sanitised).toHaveLength(QUICK_CHAT_WHEEL_SIZE);
    expect(new Set(sanitised).size).toBe(QUICK_CHAT_WHEEL_SIZE);
    expect(sanitised[0]).toBe("cooked");
    expect(sanitised[1]).toBe("yoink");
    expect(sanitised).not.toContain("innit");
  });

  it("validates emote gameplay messages and rejects unknown ids", () => {
    for (const id of QUICK_CHAT_IDS) {
      expect(gameplayMessageSchema.safeParse({ t: "emote", emote: id }).success).toBe(true);
    }
    expect(gameplayMessageSchema.safeParse({ t: "emote", emote: "dance" }).success).toBe(false);
    expect(gameplayMessageSchema.safeParse({ t: "emote" }).success).toBe(false);
  });
});
