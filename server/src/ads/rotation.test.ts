import type { AdSlot, CityId, PublicCityId } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { changedAds, selectAds, type CreativeCatalog } from "./rotation.ts";
import type { ServableCampaign } from "./types.ts";

function slot(id: number, kind: AdSlot["kind"]): AdSlot {
  return { id, kind, position: [0, 0], heading: 0 };
}

function campaign(overrides: Partial<ServableCampaign> & { id: string }): ServableCampaign {
  return {
    advertiserId: `adv-${overrides.id}`,
    cpmPence: 200,
    markets: [],
    creatives: { billboard: ["c-b"], post: ["c-p"], wall: ["c-w"] },
    ...overrides,
  };
}

function billboards(count: number): AdSlot[] {
  return Array.from({ length: count }, (_, id) => slot(id, "billboard"));
}

const TWO_CREATIVES: CreativeCatalog = {
  billboard: ["b-1", "b-2"],
  post: ["p-1", "p-2"],
  wall: ["w-1", "w-2"],
};

const LONDON: CityId = "london";

function pick(
  slots: readonly AdSlot[],
  campaigns: readonly ServableCampaign[],
  round = 0,
  map: CityId = LONDON,
) {
  return selectAds(slots, campaigns, TWO_CREATIVES, map, round);
}

describe("selectAds", () => {
  describe("when no campaigns are given", () => {
    it("returns one assignment per slot in slot order", () => {
      const slots = [slot(7, "post"), slot(2, "billboard"), slot(5, "wall")];
      const { ads } = pick(slots, []);
      expect(ads.map(([slotId]) => slotId)).toEqual([7, 2, 5]);
    });

    it("picks creatives of the slot's own kind", () => {
      const { ads } = pick([slot(0, "billboard"), slot(0, "wall")], []);
      expect(ads).toEqual([
        [0, "b-1"],
        [0, "w-1"],
      ]);
    });

    it("omits slots whose kind has no creatives", () => {
      const catalog: CreativeCatalog = { ...TWO_CREATIVES, post: [] };
      const { ads } = selectAds([slot(1, "post"), slot(2, "billboard")], [], catalog, LONDON, 0);
      expect(ads).toEqual([[2, "b-1"]]);
    });

    it("assigns no campaigns to slots", () => {
      expect(pick([slot(0, "billboard")], []).campaignBySlot.size).toBe(0);
    });
  });

  describe("when the round advances", () => {
    it("changes every slot with two creatives", () => {
      const slots = [slot(0, "billboard"), slot(1, "billboard"), slot(2, "billboard")];
      const before = pick(slots, [], 4).ads;
      const after = pick(slots, [], 5).ads;
      for (const [index, [, creativeId]] of before.entries()) {
        expect(after[index]![1]).not.toBe(creativeId);
      }
    });

    it("gives neighbouring slots different creatives", () => {
      const [first, second] = pick([slot(3, "post"), slot(4, "post")], [], 9).ads;
      expect(first![1]).not.toBe(second![1]);
    });

    it("wraps around the creative list", () => {
      const slots = [slot(0, "billboard")];
      expect(pick(slots, [], 2).ads).toEqual(pick(slots, [], 0).ads);
    });
  });

  describe("when a campaign targets another market", () => {
    it("ignores the campaign", () => {
      const paris = campaign({ id: "a", markets: ["paris" as PublicCityId] });
      const { ads, campaignBySlot } = pick(billboards(1), [paris]);
      expect(campaignBySlot.size).toBe(0);
      expect(ads).toEqual([[0, "b-1"]]);
    });
  });

  describe("when a campaign has no markets", () => {
    it("serves every market", () => {
      const open = campaign({ id: "a", markets: [] });
      const { campaignBySlot } = pick(billboards(1), [open], 0, "london-soho");
      expect(campaignBySlot.get(0)).toBe("a");
    });
  });

  describe("when the map is a party map of a public market", () => {
    it("serves the campaign of that market", () => {
      const london = campaign({ id: "a", markets: ["london"] });
      const { campaignBySlot } = pick(billboards(1), [london], 0, "london-soho");
      expect(campaignBySlot.get(0)).toBe("a");
    });
  });

  describe("when one advertiser has more campaigns than its share", () => {
    it("caps its slots of a kind and fills the rest with house ads", () => {
      const campaigns = [
        campaign({ id: "a1", advertiserId: "adv", cpmPence: 300 }),
        campaign({ id: "a2", advertiserId: "adv", cpmPence: 300 }),
      ];
      const { campaignBySlot, ads } = pick(billboards(10), campaigns);
      expect(campaignBySlot.size).toBe(3);
      expect(ads).toHaveLength(10);
    });
  });

  describe("when a kind has two slots", () => {
    it("still lets one slot go to the advertiser", () => {
      const { campaignBySlot } = pick(billboards(2), [campaign({ id: "a" })]);
      expect(campaignBySlot.size).toBe(1);
    });
  });

  describe("when a campaign has no creatives of the slot kind", () => {
    it("does not use the campaign for that kind", () => {
      const postOnly = campaign({ id: "a", creatives: { billboard: [], post: ["p"], wall: [] } });
      const { campaignBySlot, ads } = pick(billboards(1), [postOnly]);
      expect(campaignBySlot.size).toBe(0);
      expect(ads).toEqual([[0, "b-1"]]);
    });
  });

  describe("when paid and house slots are mixed", () => {
    it("records campaigns only for the paid slots", () => {
      const billboardOnly = (id: string) =>
        campaign({
          id,
          advertiserId: `adv-${id}`,
          creatives: { billboard: ["c-b"], post: [], wall: [] },
        });
      const slots = [...billboards(3), slot(3, "post")];
      const { campaignBySlot } = pick(slots, [
        billboardOnly("a"),
        billboardOnly("b"),
        billboardOnly("c"),
      ]);
      expect([...campaignBySlot.keys()].sort((x, y) => x - y)).toEqual([0, 1, 2]);
    });
  });

  describe("when the campaign list is reordered", () => {
    it("selects the same ads", () => {
      const campaigns = [
        campaign({ id: "a", advertiserId: "one", cpmPence: 200 }),
        campaign({ id: "b", advertiserId: "two", cpmPence: 900 }),
        campaign({ id: "c", advertiserId: "three", cpmPence: 400 }),
      ];
      const slots = billboards(10);
      const shuffled = [campaigns[2]!, campaigns[0]!, campaigns[1]!];
      expect(pick(slots, shuffled, 3)).toEqual(pick(slots, campaigns, 3));
    });
  });

  describe("when the same inputs repeat", () => {
    it("selects the same ads", () => {
      const campaigns = [campaign({ id: "a" })];
      expect(pick(billboards(4), campaigns, 7)).toEqual(pick(billboards(4), campaigns, 7));
    });
  });

  describe("when campaigns compete for one slot", () => {
    it("picks the higher CPM about three times in four", () => {
      const cheap = campaign({ id: "cheap", advertiserId: "one", cpmPence: 100 });
      const dear = campaign({ id: "dear", advertiserId: "two", cpmPence: 300 });
      let dearWins = 0;
      const rounds = 2000;
      for (let round = 0; round < rounds; round++) {
        if (pick(billboards(1), [cheap, dear], round).campaignBySlot.get(0) === "dear") dearWins++;
      }
      expect(dearWins / rounds).toBeGreaterThanOrEqual(0.65);
      expect(dearWins / rounds).toBeLessThanOrEqual(0.85);
    });

    it("weighs three campaigns by their CPM", () => {
      const campaigns = [
        campaign({ id: "a", advertiserId: "one", cpmPence: 100 }),
        campaign({ id: "b", advertiserId: "two", cpmPence: 100 }),
        campaign({ id: "c", advertiserId: "three", cpmPence: 200 }),
      ];
      let heavyWins = 0;
      const rounds = 2000;
      for (let round = 0; round < rounds; round++) {
        if (pick(billboards(1), campaigns, round).campaignBySlot.get(0) === "c") heavyWins++;
      }
      expect(heavyWins / rounds).toBeGreaterThanOrEqual(0.4);
      expect(heavyWins / rounds).toBeLessThanOrEqual(0.6);
    });
  });
});

describe("changedAds", () => {
  describe("when some slots keep their creative", () => {
    it("returns only the slots whose creative differs", () => {
      const previous: [number, string][] = [
        [0, "b-1"],
        [1, "b-2"],
      ];
      const next: [number, string][] = [
        [0, "b-1"],
        [1, "b-1"],
      ];
      expect(changedAds(previous, next)).toEqual([[1, "b-1"]]);
    });
  });

  describe("when a slot is new", () => {
    it("includes the slot", () => {
      expect(
        changedAds(
          [[0, "b-1"]],
          [
            [0, "b-1"],
            [5, "w-2"],
          ],
        ),
      ).toEqual([[5, "w-2"]]);
    });
  });

  describe("when a slot only existed before", () => {
    it("ignores the slot", () => {
      expect(
        changedAds(
          [
            [0, "b-1"],
            [9, "w-1"],
          ],
          [[0, "b-1"]],
        ),
      ).toEqual([]);
    });
  });

  describe("when next is in a different order", () => {
    it("keeps the order of next", () => {
      const previous: [number, string][] = [
        [0, "b-1"],
        [1, "b-1"],
      ];
      const next: [number, string][] = [
        [1, "b-2"],
        [0, "b-2"],
      ];
      expect(changedAds(previous, next)).toEqual([
        [1, "b-2"],
        [0, "b-2"],
      ]);
    });
  });
});
