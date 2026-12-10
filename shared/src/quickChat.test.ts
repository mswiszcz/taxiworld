import { describe, expect, it } from "vitest";
import {
  QUICK_CHAT_EMOTES,
  QUICK_CHAT_IDS,
  gameplayMessageSchema,
  quickChatGlyph,
} from "./index.ts";

describe("quickChat", () => {
  it("defines 8 unique quick-chat emotes with unique glyphs", () => {
    expect(QUICK_CHAT_EMOTES).toHaveLength(8);
    expect(QUICK_CHAT_IDS).toHaveLength(8);
    expect(new Set(QUICK_CHAT_IDS).size).toBe(8);
    expect(new Set(QUICK_CHAT_EMOTES.map((e) => e.glyph)).size).toBe(8);
    for (const id of QUICK_CHAT_IDS) {
      expect(quickChatGlyph(id).length).toBeGreaterThan(0);
    }
  });

  it("validates emote gameplay messages and rejects unknown ids", () => {
    for (const id of QUICK_CHAT_IDS) {
      expect(gameplayMessageSchema.safeParse({ t: "emote", emote: id }).success).toBe(true);
    }
    expect(gameplayMessageSchema.safeParse({ t: "emote", emote: "dance" }).success).toBe(false);
    expect(gameplayMessageSchema.safeParse({ t: "emote" }).success).toBe(false);
  });
});
