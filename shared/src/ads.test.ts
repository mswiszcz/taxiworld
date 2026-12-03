import { describe, expect, it } from "vitest";
import { HOUSE_CREATIVES, adCreativeUrl, houseCreativeFor, type CreativeCatalog } from "./ads.ts";
import type { AdSlotKind } from "./city.ts";

const KINDS: readonly AdSlotKind[] = ["billboard", "post", "wall"];
const SLOT_IDS = Array.from({ length: 40 }, (_, id) => id);

describe("houseCreativeFor", () => {
  it("picks the same creative for a slot", () => {
    expect(houseCreativeFor("billboard", 7)).toBe(houseCreativeFor("billboard", 7));
  });

  it("picks a creative of the slot's kind", () => {
    for (const kind of KINDS) {
      for (const id of SLOT_IDS)
        expect(HOUSE_CREATIVES[kind]).toContain(houseCreativeFor(kind, id));
    }
  });

  it("never picks a sell-your-ad promo", () => {
    const picks = KINDS.flatMap((kind) => SLOT_IDS.map((id) => houseCreativeFor(kind, id)));
    expect(picks.filter((id) => id?.startsWith("house-advertise-"))).toEqual([]);
  });

  it("spreads creatives across slots", () => {
    const picks = new Set(SLOT_IDS.map((id) => houseCreativeFor("post", id)));
    expect(picks.size).toBeGreaterThan(1);
  });

  describe("with only promos for a kind", () => {
    const catalog: CreativeCatalog = { ...HOUSE_CREATIVES, wall: ["house-advertise-mural"] };

    it("leaves the slot without a creative", () => {
      expect(houseCreativeFor("wall", 3, catalog)).toBeUndefined();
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
