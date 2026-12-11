import { describe, expect, it } from "vitest";
import { CAR_IDS, CARS, EMPTY_PROGRESS, type CarId, type ShopState } from "@taxiworld/shared";
import { cabPickerView } from "./cabPicker.ts";
import { formatCoins } from "./garage.ts";
import {
  chipsFor,
  enterCategory,
  HOME_ENTRIES,
  homeNotifications,
  homeState,
  menuView,
  step,
  type Category,
  type Intent,
  type MenuContext,
  type MenuState,
} from "./garageMenu.ts";

function perCar<T>(): Record<CarId, T> {
  return Object.fromEntries(CAR_IDS.map((car) => [car, {}])) as Record<CarId, T>;
}

function shop(overrides: Partial<ShopState> = {}): ShopState {
  return {
    balance: 250,
    owned: [],
    tuning: perCar(),
    cosmetics: perCar(),
    parts: perCar(),
    plate: null,
    persona: null,
    progress: EMPTY_PROGRESS,
    ...overrides,
  };
}

function context(overrides: Partial<MenuContext> & { shown?: CarId } = {}): MenuContext {
  const { shown, ...rest } = overrides;
  const base = {
    shop: shop(),
    car: "cabbie" as CarId,
    body: "hackney" as const,
    party: false,
    solo: true,
    friends: true,
    school: true,
    busy: false,
    launching: false,
    ...rest,
  };
  const picker = cabPickerView({ selected: shown ?? base.car, driving: base.car, shop: base.shop });
  return { picker, ...base };
}

function drive(ctx: MenuContext, state: MenuState, ...intents: Intent[]): MenuState {
  return intents.reduce((current, intent) => step(ctx, current, intent).state, state);
}

function browse(category: Category, chip = 0, tile = 0): MenuState {
  return {
    category,
    chip,
    tile,
    level: "strip",
    entry: "garage",
    garageTab: "customise",
    panel: "challenges",
  };
}

function chipIndex(ctx: MenuContext, category: Category, kind: string): number {
  return chipsFor(ctx, category).findIndex(
    (chip) =>
      (chip.type === "cosmetic" && chip.kind === kind) ||
      (chip.type === "tuning" && chip.slot === kind) ||
      chip.type === kind,
  );
}

function tileOf(ctx: MenuContext, state: MenuState, item: string): number {
  return menuView(ctx, state).tiles.findIndex((tile) => tile.item === item);
}

function kinds(ctx: MenuContext, category: Category): string[] {
  return chipsFor(ctx, category).map((chip) => (chip.type === "cosmetic" ? chip.kind : chip.type));
}

describe("chipsFor", () => {
  describe("with the Hackney Classic", () => {
    it("lists every body-kit slot with an item", () => {
      expect(kinds(context(), "bodyKit")).toEqual([
        "frontBumper",
        "rearBumper",
        "skirts",
        "hood",
        "spoiler",
        "mirrors",
        "roofScoop",
        "exhaust",
      ]);
    });

    it("lists every wheels slot", () => {
      expect(kinds(context(), "wheels")).toEqual(["rims", "rimPaint", "tyres", "caliper"]);
    });
  });

  describe("with the tuk-tuk", () => {
    it("lists universal body-kit and decal slots", () => {
      expect(kinds(context({ car: "tuktuk" }), "bodyKit")).toEqual([
        "frontBumper",
        "rearBumper",
        "skirts",
        "hood",
        "spoiler",
        "mirrors",
        "roofScoop",
        "exhaust",
      ]);
      expect(kinds(context({ car: "tuktuk" }), "decals")).toContain("decalWrap");
      expect(kinds(context({ car: "tuktuk" }), "decals")).toContain("decalColor");
    });
  });

  describe("with extras", () => {
    it("ends with plateBg and plateBorder", () => {
      expect(kinds(context(), "extras").slice(-2)).toEqual(["plateBg", "plateBorder"]);
    });
  });
});

describe("the strip", () => {
  const ctx = context();
  const spoilers = browse("bodyKit", chipIndex(ctx, "bodyKit", "spoiler"));

  it("starts with the Stock tile", () => {
    const [first] = menuView(ctx, spoilers).tiles;
    expect(first).toMatchObject({ item: undefined, equipped: true });
  });

  describe("with an equipped item", () => {
    const fitted = context({
      shop: shop({
        owned: ["spoilerLip"],
        parts: { ...perCar(), cabbie: { spoiler: "spoilerLip" } },
      }),
    });

    it("marks only that tile", () => {
      const marked = menuView(fitted, spoilers).tiles.filter((tile) => tile.equipped);
      expect(marked.map((tile) => tile.item)).toEqual(["spoilerLip"]);
    });

    it("opens the strip on it", () => {
      const state = drive(fitted, enterCategory(fitted, "bodyKit"), {
        pick: "chip",
        index: spoilers.chip,
      });
      expect(menuView(fitted, state).focused?.item).toBe("spoilerLip");
    });

    it("tries the slot empty on Stock", () => {
      const view = menuView(fitted, { ...spoilers, tile: 0 });
      expect(view.tryOn).toEqual({});
    });
  });

  it("tries on the focused tile", () => {
    const state = { ...spoilers, tile: tileOf(ctx, spoilers, "spoilerWing") };
    expect(menuView(ctx, state).tryOn).toEqual({ spoiler: "spoilerWing" });
  });

  it("keeps the rest of the loadout", () => {
    const painted = context({
      shop: shop({ cosmetics: { ...perCar(), cabbie: { paint: "paintMint" } } }),
    });
    const state = { ...spoilers, tile: tileOf(painted, spoilers, "spoilerLip") };
    expect(menuView(painted, state).tryOn).toEqual({ paint: "paintMint", spoiler: "spoilerLip" });
  });

  describe("when on the rail", () => {
    it("tries nothing on", () => {
      expect(menuView(ctx, { ...spoilers, level: "rail" }).tryOn).toBeUndefined();
    });
  });

  it("gives paints a swatch", () => {
    const paint = browse("paint");
    const tile = menuView(ctx, { ...paint, tile: tileOf(ctx, paint, "paintMint") }).focused;
    expect(tile?.swatch).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("gives horns no swatch", () => {
    const horns = browse("extras", chipIndex(ctx, "extras", "horn"));
    expect(menuView(ctx, { ...horns, tile: 1 }).focused?.swatch).toBeUndefined();
  });

  it("tries nothing on in tuning", () => {
    expect(menuView(ctx, { ...browse("tuning"), tile: 1 }).tryOn).toBeUndefined();
  });

  it.each([
    ["plateBg", "plateBgYellow"],
    ["plateBorder", "plateBorderGold"],
  ] as const)("gives %s swatches and live tryOn", (kind, item) => {
    const chip = browse("extras", chipIndex(ctx, "extras", kind));
    const view = menuView(ctx, { ...chip, tile: tileOf(ctx, chip, item) });
    expect(view.focused?.swatch).toMatch(/^#[0-9a-f]{6}$/i);
    expect(view.tryOn).toEqual({ [kind]: item });
  });

  describe("after the shop state shrinks", () => {
    it("clamps a stale tile", () => {
      const view = menuView(ctx, { ...browse("tuning"), tile: 99 });
      expect(view.tile).toBe(view.tiles.length - 1);
    });

    it("clamps a stale chip", () => {
      const view = menuView(ctx, browse("tuning", 99));
      expect(view.chip).toBe(view.chips.length - 1);
    });
  });
});

describe("step", () => {
  const ctx = context();

  describe("with up and down on the rail", () => {
    it("wraps from the top to the bottom", () => {
      expect(drive(ctx, enterCategory(ctx, "tuning"), "up").category).toBe("extras");
    });

    it("wraps from the bottom to the top", () => {
      expect(drive(ctx, enterCategory(ctx, "extras"), "down").category).toBe("tuning");
    });
  });

  it("enters the strip on right", () => {
    expect(drive(ctx, enterCategory(ctx), "right").level).toBe("strip");
  });

  it("enters the strip on act", () => {
    expect(drive(ctx, enterCategory(ctx), "act").level).toBe("strip");
  });

  it("moves along the strip on right", () => {
    expect(drive(ctx, enterCategory(ctx), "right", "right").tile).toBe(1);
  });

  it("stops at the end of the strip", () => {
    const state = drive(
      ctx,
      enterCategory(ctx, "tuning"),
      "right",
      "right",
      "right",
      "right",
      "right",
    );
    expect(state.tile).toBe(3);
  });

  it("stops at the start of the strip", () => {
    expect(drive(ctx, enterCategory(ctx), "right", "left").tile).toBe(0);
  });

  it("leaves the strip on back", () => {
    expect(drive(ctx, enterCategory(ctx), "right", "back").level).toBe("rail");
  });

  it("returns home on back from the rail", () => {
    expect(drive(ctx, enterCategory(ctx, "paint"), "back")).toMatchObject({
      level: "home",
      entry: "garage",
    });
  });

  describe("with up and down on the strip", () => {
    it("moves to the next category", () => {
      expect(drive(ctx, browse("paint"), "down")).toMatchObject({
        category: "decals",
        level: "rail",
      });
    });

    it("moves to the previous category", () => {
      expect(drive(ctx, browse("paint"), "up").category).toBe("wheels");
    });
  });

  describe("with a click on the current category", () => {
    it("returns from the strip to the rail", () => {
      const state = drive(ctx, browse("paint"), { pick: "category", category: "paint" });
      expect(state.level).toBe("rail");
    });
  });

  describe("with Q or E on the rail", () => {
    it("enters the strip on the next chip", () => {
      const state = drive(ctx, enterCategory(ctx, "paint"), "nextChip");
      expect(state).toMatchObject({ level: "strip", chip: 1 });
    });
  });

  it("wraps the chips", () => {
    expect(drive(ctx, enterCategory(ctx, "tuning"), "prevChip").chip).toBe(3);
  });

  describe("when reopened on a category", () => {
    it("focuses its equipped tile", () => {
      const painted = context({
        shop: shop({
          owned: ["paintMint"],
          cosmetics: { ...perCar(), cabbie: { paint: "paintMint" } },
        }),
      });
      const state = enterCategory(painted, "paint");
      expect(state).toMatchObject({ category: "paint", chip: 0, level: "rail" });
      expect(menuView(painted, { ...state, level: "strip" }).focused?.item).toBe("paintMint");
    });
  });

  describe("with a click on a tile", () => {
    it("focuses it in the strip", () => {
      const state = drive(ctx, enterCategory(ctx, "paint"), { pick: "tile", index: 2 });
      expect(state).toMatchObject({ level: "strip", tile: 2 });
    });
  });
});

describe("act", () => {
  const ctx = context();
  const spoilers = browse("bodyKit", chipIndex(ctx, "bodyKit", "spoiler"));

  function actOn(state: ShopState, category: Category, kind: string, item: string) {
    const c = context({ shop: state });
    const at = browse(category, chipIndex(c, category, kind));
    return step(c, { ...at, tile: tileOf(c, at, item) }, "act");
  }

  describe("with an affordable item", () => {
    it("asks to buy", () => {
      expect(actOn(shop(), "bodyKit", "spoiler", "spoilerLip").request).toEqual({
        verb: "buy",
        item: "spoilerLip",
      });
    });
  });

  describe("with an owned item", () => {
    it("asks to equip", () => {
      const result = actOn(shop({ owned: ["spoilerLip"] }), "bodyKit", "spoiler", "spoilerLip");
      expect(result.request).toEqual({ verb: "equip", item: "spoilerLip" });
    });
  });

  describe("with the equipped item", () => {
    it("asks to unequip", () => {
      const state = shop({
        owned: ["torqueCam"],
        tuning: { ...perCar(), cabbie: { engine: "torqueCam" } },
      });
      const result = actOn(state, "tuning", "engine", "torqueCam");
      expect(result.request).toEqual({ verb: "unequip", item: "torqueCam" });
    });
  });

  describe("with Stock over a fitted item", () => {
    it("asks to unequip it", () => {
      const fitted = context({
        shop: shop({
          owned: ["spoilerLip"],
          parts: { ...perCar(), cabbie: { spoiler: "spoilerLip" } },
        }),
      });
      const result = step(fitted, { ...spoilers, tile: 0 }, "act");
      expect(result.request).toEqual({ verb: "unequip", item: "spoilerLip" });
    });
  });

  describe("with Stock over nothing", () => {
    it("asks nothing", () => {
      expect(step(ctx, { ...spoilers, tile: 0 }, "act")).toMatchObject({
        request: undefined,
        cues: [],
      });
    });
  });

  describe("when short of coins", () => {
    const result = actOn(shop({ balance: 100 }), "bodyKit", "spoiler", "spoilerWing");

    it("asks nothing", () => {
      expect(result.request).toBeUndefined();
    });

    it("plays fail", () => {
      expect(result.cues).toEqual(["fail"]);
    });
  });

  describe("with a tier-locked cosmetic item", () => {
    const at = browse(
      "bodyKit",
      chipIndex(ctx, "bodyKit", "frontBumper"),
      tileOf(ctx, browse("bodyKit"), "frontBumperGT"),
    );
    const rich = context({ shop: shop({ balance: 5000 }) });

    it("still previews the locked item live via tryOn", () => {
      expect(menuView(rich, at).tryOn?.frontBumper).toBe("frontBumperGT");
    });

    it("asks nothing and plays fail on act", () => {
      const result = step(rich, at, "act");
      expect(result.request).toBeUndefined();
      expect(result.cues).toEqual(["fail"]);
    });
  });

  describe.each([
    ["plateBg", "plateBgYellow"],
    ["plateBorder", "plateBorderGold"],
  ] as const)("with %s", (kind, item) => {
    it("requests equip on act", () => {
      const chip = browse("extras", chipIndex(ctx, "extras", kind));
      const at = { ...chip, tile: tileOf(ctx, chip, item) };
      expect(step(ctx, at, "act").request).toEqual({ verb: "equip", item });
    });
  });
});

describe("focus", () => {
  const ctx = context();

  it.each([
    ["wheels", "rims", "wheel"],
    ["bodyKit", "hood", "hood"],
    ["extras", "underglow", "underglow"],
    ["extras", "plateBg", "plate"],
    ["extras", "plateBorder", "plate"],
    ["tuning", "engine", "whole"],
  ] as const)("in %s %s shows %s", (category, kind, focus) => {
    expect(menuView(ctx, browse(category, chipIndex(ctx, category, kind))).focus).toBe(focus);
  });

  describe("when on the rail", () => {
    it("shows the whole cab", () => {
      const at = browse("wheels", chipIndex(ctx, "wheels", "rims"));
      expect(menuView(ctx, { ...at, level: "rail" }).focus).toBe("whole");
    });
  });
});

describe("a locked category", () => {
  const london = context({ body: "london" });
  const view = menuView(london, enterCategory(london, "paint"));

  it("has an empty strip", () => {
    expect(view.tiles).toEqual([]);
  });

  it("gives the lock text", () => {
    expect(view.lock).toMatch(/London black cab/);
  });

  it("is marked on the rail", () => {
    expect(view.rail.find((entry) => entry.category === "paint")?.locked).toBe(true);
  });

  it("cannot be entered", () => {
    expect(drive(london, enterCategory(london, "paint"), "right").level).toBe("rail");
  });

  it("cannot be entered on act", () => {
    expect(drive(london, enterCategory(london, "paint"), "act").level).toBe("rail");
  });

  it("ignores Q and E", () => {
    const rail = enterCategory(london, "paint");
    expect(drive(london, rail, "nextChip", "prevChip")).toEqual(rail);
  });

  describe("with decals on the tuk-tuk", () => {
    it("keeps decals unlocked", () => {
      const tuk = context({ car: "tuktuk" });
      expect(menuView(tuk, enterCategory(tuk, "decals")).lock).toBeUndefined();
    });
  });
});

describe("cues", () => {
  const ctx = context();

  it("ticks along the strip", () => {
    expect(step(ctx, browse("paint"), "right").cues).toEqual(["tick"]);
  });

  it("clicks on a new category", () => {
    expect(step(ctx, enterCategory(ctx, "paint"), "down").cues).toEqual(["click"]);
  });

  it("clicks on a chip in the same shot", () => {
    expect(step(ctx, browse("paint"), "nextChip").cues).toEqual(["click"]);
  });

  it("whooshes when the shot changes", () => {
    const at = browse("bodyKit", chipIndex(ctx, "bodyKit", "spoiler"));
    expect(step(ctx, at, "nextChip").cues).toEqual(["click", "whoosh"]);
  });

  it("clicks from the rail into the strip", () => {
    expect(step(ctx, enterCategory(ctx, "paint"), "right").cues).toEqual(["click"]);
  });

  it("whooshes into a close shot", () => {
    expect(step(ctx, enterCategory(ctx, "bodyKit"), "right").cues).toEqual(["click", "whoosh"]);
  });

  it("plays nothing at the end of the strip", () => {
    expect(step(ctx, browse("paint"), "left").cues).toEqual([]);
  });
});

describe("stats", () => {
  const ctx = context();

  it("draws a part's change on the bars", () => {
    const at = browse("tuning", chipIndex(ctx, "tuning", "engine"));
    const view = menuView(ctx, { ...at, tile: tileOf(ctx, at, "torqueCam") });
    const speed = view.stats?.find((bar) => bar.stat === "speed");
    expect(speed!.next).toBeLessThan(speed!.now);
  });

  describe("with nothing fitted", () => {
    it("shows no change on Stock", () => {
      const view = menuView(ctx, browse("tuning"));
      expect(view.stats?.every((bar) => bar.next === bar.now)).toBe(true);
    });
  });

  it("has no bars outside tuning", () => {
    expect(menuView(ctx, browse("paint")).stats).toBeUndefined();
  });
});

describe("horn preview", () => {
  const ctx = context();
  const horns = browse("extras", chipIndex(ctx, "extras", "horn"));

  it("names the focused horn", () => {
    const state = { ...horns, tile: tileOf(ctx, horns, "hornFoghorn") };
    expect(menuView(ctx, state).horn).toBe("foghorn");
  });

  it("plays the stock horn on Stock", () => {
    expect(menuView(ctx, horns).horn).toBe("classic");
  });

  it("honks on each step along the strip", () => {
    expect(step(ctx, horns, "right").cues).toEqual(["tick", "horn"]);
  });

  it("honks on entering the horn strip", () => {
    const rail = { ...horns, level: "rail" as const };
    expect(step(ctx, rail, "right").cues).toContain("horn");
  });

  describe("outside the horns", () => {
    it("names no horn", () => {
      expect(menuView(ctx, browse("paint")).horn).toBeUndefined();
    });
  });
});

describe("home", () => {
  const ctx = context();

  it("collapses top-level entries to the 5 clean hubs", () => {
    expect(HOME_ENTRIES).toEqual(["drive", "solo", "garage", "friends", "rewards"]);
    expect(menuView(ctx, homeState()).home).toEqual(HOME_ENTRIES);
  });

  describe("with a party invite", () => {
    it("drops solo and friends from home and hotShift and leaderboard from rewardTabs", () => {
      const party = context({ party: true });
      const view = menuView(party, homeState());
      expect(view.home).toEqual(["drive", "garage", "rewards"]);
      expect(view.rewardTabs).toEqual(["challenges", "pass", "passport"]);
    });

    it("skips absent entries", () => {
      const party = context({ party: true });
      expect(drive(party, homeState(), "down").entry).toBe("garage");
    });

    it("falls back from a dropped entry", () => {
      expect(menuView(context({ party: true }), homeState("friends")).entry).toBe("drive");
      expect(menuView(context({ party: true }), homeState("solo")).entry).toBe("drive");
    });
  });

  describe("without leaderboard", () => {
    it("drops leaderboard from rewardTabs", () => {
      const noBoard = context({ leaderboard: false });
      const view = menuView(noBoard, { ...homeState("rewards"), panel: "leaderboard" });
      expect(view.rewardTabs).toEqual(["challenges", "pass", "hotShift", "passport"]);
      expect(menuView(noBoard, { ...view, level: "panel" } as never)).toBeDefined();
      const entered = drive(noBoard, { ...homeState("rewards"), panel: "leaderboard" }, "act");
      expect(menuView(noBoard, entered).panel).toBe("challenges");
    });
  });

  describe("without solo", () => {
    it("drops solo from home", () => {
      const home = menuView(context({ solo: false }), homeState()).home;
      expect(home).not.toContain("solo");
      expect(home).toEqual(["drive", "garage", "friends", "rewards"]);
    });
  });

  describe("without friends", () => {
    it("drops friends from home", () => {
      const home = menuView(context({ friends: false }), homeState()).home;
      expect(home).not.toContain("friends");
      expect(home).toEqual(["drive", "solo", "garage", "rewards"]);
    });
  });

  it("starts on Drive", () => {
    expect(menuView(ctx, homeState()).entry).toBe("drive");
  });

  it("wraps up from Drive to rewards", () => {
    expect(drive(ctx, homeState(), "up").entry).toBe("rewards");
  });

  it.each([
    ["drive", { kind: "start", mode: "drive" }],
    ["solo", { kind: "start", mode: "solo" }],
    ["friends", { kind: "start", mode: "friends" }],
  ] as const)("fires %s on act", (entry, action) => {
    expect(step(ctx, homeState(entry), "act")).toMatchObject({ action, request: undefined });
  });

  it("opens Garage on Cabs and Rewards & Goals on Challenges", () => {
    expect(drive(ctx, homeState("garage"), "act").level).toBe("cabs");
    const panelState = drive(ctx, homeState("rewards"), "act");
    expect(panelState.level).toBe("panel");
    expect(menuView(ctx, panelState).panel).toBe("challenges");
  });

  it("cycles Rewards & Goals tabs with left/right and Q/E and returns to home(rewards) on back", () => {
    const start = drive(ctx, homeState("rewards"), "act");
    const pass = drive(ctx, start, "right");
    expect(menuView(ctx, pass).panel).toBe("pass");
    const hotShift = drive(ctx, pass, "nextChip");
    expect(menuView(ctx, hotShift).panel).toBe("hotShift");
    const passport = drive(ctx, hotShift, "nextChip");
    expect(menuView(ctx, passport).panel).toBe("passport");
    const board = drive(ctx, passport, "nextChip");
    expect(menuView(ctx, board).panel).toBe("leaderboard");
    const wrapped = drive(ctx, board, "nextChip");
    expect(menuView(ctx, wrapped).panel).toBe("challenges");
    const backLeft = drive(ctx, wrapped, "left");
    expect(menuView(ctx, backLeft).panel).toBe("leaderboard");
    expect(drive(ctx, backLeft, "back")).toMatchObject({ level: "home", entry: "rewards" });
  });

  it("switches Rewards & Goals tab directly via pick panel and launches school/hotShift", () => {
    const picked = drive(ctx, homeState("rewards"), { pick: "panel", panel: "passport" });
    expect(menuView(ctx, picked)).toMatchObject({ level: "panel", panel: "passport" });
    expect(step(ctx, picked, { pick: "school" })).toMatchObject({
      action: { kind: "start", mode: "school" },
      cues: ["click"],
    });
    expect(step(ctx, picked, { pick: "hotShift" })).toMatchObject({
      action: { kind: "start", mode: "hotShift" },
      cues: ["click"],
    });
    expect(step(context({ party: true }), picked, { pick: "hotShift" }).action).toBeUndefined();
    expect(step(context({ school: false }), picked, { pick: "school" }).action).toBeUndefined();
  });

  it("enters Garage on right", () => {
    expect(drive(ctx, homeState("garage"), "right").level).toBe("cabs");
  });

  it("does not fire Drive on right", () => {
    expect(step(ctx, homeState(), "right").action).toBeUndefined();
  });

  it("switches between Cabs, Customise, and Driver Persona subtabs", () => {
    const inCabs = drive(ctx, homeState("garage"), "act");
    expect(menuView(ctx, inCabs).garageTab).toBe("cabs");
    const toCustomise = drive(ctx, inCabs, { pick: "garageTab", tab: "customise" });
    expect(menuView(ctx, toCustomise)).toMatchObject({ level: "rail", garageTab: "customise" });
    const personaStep = step(ctx, toCustomise, { pick: "garageTab", tab: "persona" });
    expect(personaStep).toMatchObject({ action: { kind: "persona" }, cues: ["click"] });
    const backCabs = drive(ctx, toCustomise, { pick: "garageTab", tab: "cabs" });
    expect(menuView(ctx, backCabs)).toMatchObject({ level: "cabs", garageTab: "cabs" });
  });

  it("does nothing on back from home", () => {
    expect(step(ctx, homeState("garage"), "back")).toEqual({
      state: homeState("garage"),
      request: undefined,
      action: undefined,
      cues: [],
    });
  });

  it.each([["garage"], ["rewards"]] as const)("keeps %s hub on up and down", (entry) => {
    const inside = drive(ctx, homeState(entry), "act");
    expect(drive(ctx, inside, "up")).toEqual(inside);
    expect(drive(ctx, inside, "down")).toEqual(inside);
  });

  it.each([["garage"], ["rewards"]] as const)("returns from %s on back", (entry) => {
    expect(drive(ctx, homeState(entry), "act", "back")).toMatchObject({
      level: "home",
      entry,
    });
  });

  it("returns to the last rail category via Garage", () => {
    const state = drive(ctx, enterCategory(ctx, "decals"), "back", "act");
    expect(state).toMatchObject({ level: "rail", category: "decals" });
  });
});

describe("homeNotifications", () => {
  it("flags garage when an unowned unlocked cab is affordable", () => {
    expect(
      homeNotifications({
        shop: shop({ balance: CARS.float.price }),
        wheelFree: false,
        challengeReady: false,
      }),
    ).toEqual({ garage: true, rewards: false });

    expect(
      homeNotifications({
        shop: shop({ balance: CARS.float.price - 1 }),
        wheelFree: true,
        challengeReady: false,
      }),
    ).toEqual({ garage: false, rewards: true });

    expect(
      homeNotifications({
        shop: shop({ balance: 0 }),
        wheelFree: false,
        challengeReady: true,
      }),
    ).toEqual({ garage: false, rewards: true });
  });
});

describe("the cab strip", () => {
  const cabs = { ...homeState("garage"), level: "cabs" as const };
  const poor = context({ shop: shop({ balance: 0 }), shown: "pickup" });

  it("shows all eleven cabs", () => {
    expect(menuView(poor, cabs).tiles.map((tile) => tile.item)).toEqual(CAR_IDS);
  });

  it("puts a price on locked cabs", () => {
    const locked = menuView(poor, cabs).tiles.filter((tile) => tile.view?.action !== "equip");
    expect(locked.length).toBeGreaterThan(0);
    for (const tile of locked) {
      expect(tile.view?.price).toBe(formatCoins(CARS[tile.item as CarId].price));
    }
  });

  it("focuses the shown cab", () => {
    const view = menuView(poor, cabs);
    expect(view.tiles[view.tile]?.item).toBe("pickup");
  });

  describe("with the driven cab shown", () => {
    it("offers no action", () => {
      expect(menuView(context(), cabs).action).toEqual({ verb: "none" });
      expect(step(context(), cabs, "act").action).toBeUndefined();
    });
  });

  describe("with an owned cab shown and another driven", () => {
    const owned = context({ shop: shop({ owned: ["float"] }), shown: "float" });

    it("selects it on act", () => {
      expect(step(owned, cabs, "act").action).toEqual({ kind: "show", car: "float", select: true });
    });
  });

  describe("with a paid cab at Tier 1", () => {
    const richRookie = context({ shop: shop({ balance: CARS.pickup.price }), shown: "pickup" });

    it("lets any rank buy with coins without a Rep tier lock", () => {
      expect(menuView(richRookie, cabs).focused?.view?.action).toBe("buy");
      expect(step(richRookie, cabs, "act").request).toEqual({ verb: "buy", item: "pickup" });
    });
  });

  describe("with an affordable unlocked cab", () => {
    const rich = context({
      shop: shop({ balance: CARS.pickup.price, progress: { ...EMPTY_PROGRESS, rep: 2000 } }),
      shown: "pickup",
    });

    it("asks to buy it", () => {
      expect(step(rich, cabs, "act").request).toEqual({ verb: "buy", item: "pickup" });
    });

    it("states no shortfall", () => {
      expect(menuView(rich, cabs).focused?.view?.status).toBe("");
    });
  });

  describe("when short of coins on an unlocked cab", () => {
    it("asks nothing and plays fail", () => {
      expect(step(poor, cabs, "act")).toMatchObject({ request: undefined, cues: ["fail"] });
    });

    it("states the shortfall once", () => {
      const short = context({
        shop: shop({
          balance: CARS.pickup.price - 1_500,
          progress: { ...EMPTY_PROGRESS, rep: 2000 },
        }),
        shown: "pickup",
      });
      expect(menuView(short, cabs).focused?.view).toMatchObject({
        action: "short",
        status: "Need 1,500 more",
        price: formatCoins(CARS.pickup.price),
      });
    });
  });

  it("shows the next cab on right", () => {
    expect(step(context(), cabs, "right").action).toEqual({
      kind: "show",
      car: CAR_IDS[1],
      select: true,
    });
  });

  it("shows a locked cab without driving it", () => {
    const index = CAR_IDS.indexOf("pickup");
    expect(step(context(), cabs, { pick: "tile", index }).action).toMatchObject({
      car: "pickup",
      select: false,
    });
  });

  it("stops at the first cab", () => {
    expect(step(context(), cabs, "left").action).toBeUndefined();
  });

  describe("with the black cab shown", () => {
    it("offers both bodies", () => {
      expect(menuView(context(), cabs).chips).toEqual([
        { type: "body", body: "hackney" },
        { type: "body", body: "london" },
      ]);
    });

    it("switches the body on E", () => {
      expect(step(context(), cabs, "nextChip").action).toEqual({ kind: "body", body: "london" });
    });

    it("switches the body on a click", () => {
      const result = step(context(), cabs, { pick: "chip", index: 1 });
      expect(result.action).toEqual({ kind: "body", body: "london" });
    });

    it("ignores a click on the worn body", () => {
      expect(step(context(), cabs, { pick: "chip", index: 0 }).action).toBeUndefined();
    });
  });

  describe("with another cab shown", () => {
    it("offers no bodies", () => {
      expect(menuView(context({ shown: "roadster" }), cabs).chips).toEqual([]);
    });
  });

  describe("when leaving with a locked cab shown", () => {
    it("shows the driven cab for Customise", () => {
      const result = step(poor, cabs, { pick: "garageTab", tab: "customise" });
      expect(result.action).toEqual({ kind: "show", car: "cabbie", select: false });
      expect(result.state.level).toBe("rail");
    });
  });

  describe("with the driven cab shown", () => {
    it("keeps it for Customise", () => {
      expect(step(context(), cabs, { pick: "garageTab", tab: "customise" }).action).toBeUndefined();
    });
  });
});

describe("while a shift starts", () => {
  const ctx = context({ launching: true });

  it.each<Intent>([
    "act",
    "back",
    "down",
    { pick: "garageTab", tab: "persona" },
    { pick: "garageTab", tab: "cabs" },
    { pick: "panel", panel: "leaderboard" },
    { pick: "school" },
    { pick: "entry", entry: "drive" },
  ])("ignores %o", (intent) => {
    expect(step(ctx, homeState(), intent)).toEqual({
      state: homeState(),
      request: undefined,
      action: undefined,
      cues: [],
    });
  });
});

describe("while a shop request runs", () => {
  const ctx = context({ busy: true, shop: shop({ balance: 99_999 }) });

  it.each<Intent>(["act", { pick: "entry", entry: "drive" }, { pick: "school" }])(
    "does not start on %o",
    (intent) => {
      expect(step(ctx, homeState(), intent).action).toBeUndefined();
    },
  );

  it("asks nothing", () => {
    const state = browse("paint", chipIndex(ctx, "paint", "paint"), 1);
    expect(step(ctx, state, "act").request).toBeUndefined();
  });

  it("still navigates", () => {
    expect(drive(ctx, homeState(), "down").entry).toBe("solo");
  });

  it("still opens Persona", () => {
    expect(step(ctx, homeState("garage"), { pick: "garageTab", tab: "persona" }).action).toEqual({
      kind: "persona",
    });
  });
});
