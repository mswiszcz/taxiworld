import { describe, expect, it } from "vitest";
import { PARODY_CREATIVES, adCreativeUrl, parodyCreativeFor, type CreativeCatalog } from "./ads.ts";
import type { AdSlotKind } from "./city.ts";

const KINDS: readonly AdSlotKind[] = ["billboard", "post", "wall"];
const SLOT_IDS = Array.from({ length: 40 }, (_, id) => id);

describe("parodyCreativeFor", () => {
  it("picks the same creative for a slot", () => {
    expect(parodyCreativeFor("billboard", 7)).toBe(parodyCreativeFor("billboard", 7));
  });

  it("picks a creative of the slot's kind", () => {
    for (const kind of KINDS) {
      for (const id of SLOT_IDS)
        expect(PARODY_CREATIVES[kind]).toContain(parodyCreativeFor(kind, id));
    }
  });

  it("spreads creatives across slots", () => {
    const picks = new Set(SLOT_IDS.map((id) => parodyCreativeFor("post", id)));
    expect(picks.size).toBeGreaterThan(1);
  });

  describe("without creatives for a kind", () => {
    const catalog: CreativeCatalog = { ...PARODY_CREATIVES, wall: [] };

    it("leaves the slot without a creative", () => {
      expect(parodyCreativeFor("wall", 3, catalog)).toBeUndefined();
    });
  });
});

describe("adCreativeUrl", () => {
  it("serves an uploaded creative as png", () => {
    expect(adCreativeUrl("ad-0123456789abcdef01234567")).toBe(
      "/api/ads/creatives/ad-0123456789abcdef01234567.png",
    );
  });

  it("serves a shipped creative as webp", () => {
    expect(adCreativeUrl("parody-crack-on-wide")).toBe(
      "/api/ads/creatives/parody-crack-on-wide.webp",
    );
  });
});
