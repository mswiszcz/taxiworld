import { describe, expect, it } from "vitest";
import {
  EMPTY_PROGRESS,
  type ChallengeView,
  type PassportResponse,
  type ShopState,
} from "@taxiworld/shared";
import {
  challengeRow,
  endsIn,
  formatCoins,
  itemView,
  passportView,
  styleLock,
  tryOn,
} from "./garage.ts";

function shop(overrides: Partial<ShopState> = {}): ShopState {
  return {
    balance: 250,
    owned: [],
    cosmetics: {
      cabbie: {},
      roadster: {},
      cruiser: {},
      hatch: {},
      float: {},
      cart: {},
      tuktuk: {},
      icecream: {},
      ecar: {},
      cabrio: {},
      limo: {},
      pickup: {},
    },
    parts: {
      cabbie: {},
      roadster: {},
      cruiser: {},
      hatch: {},
      float: {},
      cart: {},
      tuktuk: {},
      icecream: {},
      ecar: {},
      cabrio: {},
      limo: {},
      pickup: {},
    },
    plate: null,
    persona: null,
    progress: EMPTY_PROGRESS,
    ...overrides,
  };
}

describe("itemView", () => {
  describe("with an affordable item", () => {
    it("offers to buy", () => {
      expect(itemView(shop(), "paintRacingGreen", "cabbie")).toMatchObject({
        action: "buy",
        status: "",
        price: "200 Cab Coins",
        unlock: { unlocked: true },
      });
    });
  });

  describe("with a tier-locked item", () => {
    it("reports locked with badge and requirements", () => {
      const state = shop({ balance: 5000 });
      const view = itemView(state, "frontBumperGT", "cabbie");
      expect(view.action).toBe("locked");
      expect(view.status).toBe("T3");
      expect(view.unlock?.requirements[0]?.target).toBe(800);
    });

    it("unlocks once rep reaches the required tier", () => {
      const state = shop({
        balance: 5000,
        progress: { ...EMPTY_PROGRESS, rep: 800 },
      });
      expect(itemView(state, "frontBumperGT", "cabbie").action).toBe("buy");
    });
  });

  describe("with an item over the balance", () => {
    it("says how many coins are missing", () => {
      const view = itemView(
        shop({ progress: { ...EMPTY_PROGRESS, rep: 250 } }),
        "trailMagenta",
        "cabbie",
      );
      expect(view).toMatchObject({ action: "short", status: "Need 30 more" });
    });
  });

  describe("with an owned part not on this car", () => {
    it("offers to equip", () => {
      const parts = { ...shop().parts, roadster: { frontBumper: "frontBumperSport" as const } };
      const state = shop({ owned: ["frontBumperSport"], parts });
      expect(itemView(state, "frontBumperSport", "cabbie")).toMatchObject({
        action: "equip",
        status: "Owned",
      });
    });
  });

  describe("with a part equipped on this car", () => {
    it("offers to unequip", () => {
      const parts = { ...shop().parts, cabbie: { frontBumper: "frontBumperSport" as const } };
      const state = shop({ owned: ["frontBumperSport"], parts });
      expect(itemView(state, "frontBumperSport", "cabbie")).toMatchObject({
        action: "unequip",
        status: "Equipped",
      });
    });
  });

  describe("with a free cosmetic swatch", () => {
    it("offers to equip immediately without owning or paying", () => {
      expect(itemView(shop({ balance: 0 }), "decalCyan", "cabbie")).toMatchObject({
        action: "equip",
        status: "Free",
        price: "Free",
        unlock: { unlocked: true },
      });
    });
  });

  describe("with an equipped cosmetic", () => {
    it("is equipped only on that car and owned on others", () => {
      const base = shop();
      const state = shop({
        owned: ["hornDuck"],
        cosmetics: { ...base.cosmetics, cabbie: { horn: "hornDuck" } },
      });
      expect(itemView(state, "hornDuck", "cabbie").status).toBe("Equipped");
      expect(itemView(state, "hornDuck", "hatch")).toMatchObject({
        action: "equip",
        status: "Owned",
      });
    });
  });
});

describe("challengeRow", () => {
  const goal: ChallengeView = {
    id: "d-fares-15",
    text: "Deliver 15 passengers today",
    stat: "fares",
    target: 15,
    reward: 30,
    scope: "total",
    progress: 7,
    done: false,
  };

  it("shows progress of target", () => {
    expect(challengeRow(goal)).toEqual({
      text: "Deliver 15 passengers today",
      progress: "7 / 15",
      fraction: 7 / 15,
      reward: "+30 Cab Coins",
      done: false,
    });
  });

  describe("when finished", () => {
    it("caps progress at the target", () => {
      expect(challengeRow({ ...goal, progress: 19, done: true })).toMatchObject({
        progress: "15 / 15",
        fraction: 1,
        done: true,
      });
    });
  });

  describe("with a money goal", () => {
    it("shows whole pounds", () => {
      const money = { ...goal, stat: "money" as const, target: 60, progress: 42.7 };
      expect(challengeRow(money).progress).toBe("£42 / £60");
    });
  });
});

describe("endsIn", () => {
  const now = new Date("2026-11-23T12:00:00Z");
  const after = (ms: number) => new Date(now.getTime() + ms).toISOString();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it("counts minutes just under an hour", () => {
    expect(endsIn(after(HOUR - 1), now)).toBe("ends in 59 min");
  });

  it("switches to hours at one hour", () => {
    expect(endsIn(after(HOUR), now)).toBe("ends in 1 h");
  });

  it("counts hours just under a day", () => {
    expect(endsIn(after(24 * HOUR - 1), now)).toBe("ends in 23 h");
  });

  it("switches to days at one day", () => {
    expect(endsIn(after(24 * HOUR), now)).toBe("ends in 1 d");
  });

  it("never shows zero minutes", () => {
    expect(endsIn(after(10_000), now)).toBe("ends in 1 min");
  });

  describe("when the period is over", () => {
    it("says it ended", () => {
      expect(endsIn(after(-1), now)).toBe("ended");
    });
  });
});

describe("formatCoins", () => {
  it("groups thousands", () => {
    expect(formatCoins(12345)).toBe("12,345 Cab Coins");
  });
});

describe("passportView", () => {
  const response = (stamps: PassportResponse["stamps"], total = 50): PassportResponse => ({
    city: "london",
    total,
    stamps,
  });

  describe("with an empty passport", () => {
    it("shows no progress and empty tiles", () => {
      const page = passportView(
        response([
          { landmark: "big-ben", name: "Big Ben", gold: null },
          { landmark: "tower", name: "Tower Bridge", gold: null },
        ]),
      );
      expect(page).toMatchObject({ gold: 0, progress: "0 / 50" });
      expect(page.tiles.map((tile) => tile.state)).toEqual(["empty", "empty"]);
    });
  });

  describe("with stamps and gold", () => {
    const page = passportView(
      response([
        { landmark: "big-ben", name: "Big Ben", gold: true },
        { landmark: "tower", name: "Tower Bridge", gold: false },
        { landmark: "eye", name: "London Eye", gold: null },
      ]),
    );

    it("counts stamped and gold separately", () => {
      expect(page).toMatchObject({ gold: 1, progress: "2 / 50" });
    });

    it("maps each state to its label", () => {
      expect(page.tiles.map((tile) => tile.label)).toEqual([
        "Big Ben: gold stamp",
        "Tower Bridge: stamped",
        "London Eye: not stamped",
      ]);
    });

    it("keeps response order", () => {
      expect(page.tiles.map((tile) => tile.landmark)).toEqual(["big-ben", "tower", "eye"]);
    });
  });

  it("builds rewards text from constants", () => {
    const page = passportView(response([], 0));
    expect(page.rewards).toBe("Stamp +10 · Gold +10 · Full page +150 · All gold +300");
  });

  describe("with no landmarks in the city", () => {
    it("shows zero of zero without crashing", () => {
      const page = passportView(response([], 0));
      expect(page).toMatchObject({ gold: 0, progress: "0 / 0", tiles: [] });
    });
  });
});

describe("styleLock", () => {
  it("leaves the hackney cab open", () => {
    expect(styleLock("paint", "cabbie", "hackney")).toBeUndefined();
    expect(styleLock("bodyKit", "cabbie", "hackney")).toBeUndefined();
  });

  describe("with the London body", () => {
    it.each(["paint", "decals", "bodyKit", "wheels"] as const)("locks %s", (tab) => {
      expect(styleLock(tab, "cabbie", "london")).toMatch(/London black cab/);
    });

    it("leaves extras open", () => {
      expect(styleLock("extras", "cabbie", "london")).toBeUndefined();
    });
  });

  describe("with another car", () => {
    it("leaves body kit, wheels and decals open across all cars", () => {
      expect(styleLock("bodyKit", "roadster", "hackney")).toBeUndefined();
      expect(styleLock("wheels", "roadster", "hackney")).toBeUndefined();
      expect(styleLock("decals", "hatch", "hackney")).toBeUndefined();
    });

    it("ignores a stale London body", () => {
      expect(styleLock("paint", "hatch", "london")).toBeUndefined();
    });
  });
});

describe("tryOn", () => {
  it("swaps one slot over the equipped build", () => {
    const base = shop();
    const state = shop({
      cosmetics: { ...base.cosmetics, cabbie: { paint: "paintRacingGreen", horn: "hornDuck" } },
    });
    expect(tryOn(state, "cabbie", "paintThamesTeal")).toEqual({
      paint: "paintThamesTeal",
      horn: "hornDuck",
    });
  });

  it("adds a part for the chosen car", () => {
    const state = shop({
      parts: {
        cabbie: { hood: "hoodScoop" },
        roadster: {},
        cruiser: {},
        hatch: {},
        float: {},
        cart: {},
        tuktuk: {},
        icecream: {},
        ecar: {},
        cabrio: {},
        limo: {},
        pickup: {},
      },
    });
    expect(tryOn(state, "cabbie", "rimsDish")).toEqual({ hood: "hoodScoop", rims: "rimsDish" });
  });
});
