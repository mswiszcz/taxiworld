import { describe, expect, it } from "vitest";
import { CAR_IDS, type CarId, type ShopState } from "@taxiworld/shared";
import {
  chipsFor,
  enterCategory,
  menuView,
  plateDraft,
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
    cosmetics: {},
    parts: perCar(),
    plate: null,
    persona: null,
    ...overrides,
  };
}

function context(overrides: Partial<MenuContext> = {}): MenuContext {
  return { shop: shop(), car: "cabbie", body: "hackney", ...overrides };
}

function drive(ctx: MenuContext, state: MenuState, ...intents: Intent[]): MenuState {
  return intents.reduce((current, intent) => step(ctx, current, intent).state, state);
}

function browse(category: Category, chip = 0, tile = 0): MenuState {
  return { category, chip, tile, level: "strip" };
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
        "rims",
        "tyres",
        "exhaust",
      ]);
    });
  });

  describe("with the tuk-tuk", () => {
    it("lists only slots that fit it", () => {
      expect(kinds(context({ car: "tuktuk" }), "bodyKit")).toEqual([
        "spoiler",
        "rims",
        "tyres",
        "exhaust",
      ]);
    });
  });

  describe("with extras", () => {
    it("ends with the plate", () => {
      expect(kinds(context(), "extras").at(-1)).toBe("plate");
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
    const painted = context({ shop: shop({ cosmetics: { paint: "paintMint" } }) });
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

  it("tries nothing on for the plate", () => {
    const plate = browse("extras", chipIndex(ctx, "extras", "plate"));
    expect(menuView(ctx, plate).tryOn).toBeUndefined();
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
      expect(drive(ctx, enterCategory(ctx, "tuning"), "up").category).toBe("passport");
    });

    it("wraps from the bottom to the top", () => {
      expect(drive(ctx, enterCategory(ctx, "passport"), "down").category).toBe("tuning");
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
    const state = drive(ctx, enterCategory(ctx), "right", "right", "right", "right", "right");
    expect(state.tile).toBe(2);
  });

  it("stops at the start of the strip", () => {
    expect(drive(ctx, enterCategory(ctx), "right", "left").tile).toBe(0);
  });

  it("leaves the strip on back", () => {
    expect(drive(ctx, enterCategory(ctx), "right", "back").level).toBe("rail");
  });

  it("closes on back from the rail", () => {
    expect(step(ctx, enterCategory(ctx), "back").close).toBe(true);
  });

  it("does not close on back from the strip", () => {
    expect(step(ctx, browse("paint"), "back").close).toBe(false);
  });

  describe("with up and down on the strip", () => {
    it("moves to the next category", () => {
      expect(drive(ctx, browse("paint"), "down")).toMatchObject({
        category: "decals",
        level: "rail",
      });
    });

    it("moves to the previous category", () => {
      expect(drive(ctx, browse("paint"), "up").category).toBe("tuning");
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
    expect(drive(ctx, enterCategory(ctx), "prevChip").chip).toBe(3);
  });

  describe("with a panel category", () => {
    it("stays on the rail on right", () => {
      expect(drive(ctx, enterCategory(ctx, "challenges"), "right").level).toBe("rail");
    });

    it("stays on the rail on act", () => {
      expect(drive(ctx, enterCategory(ctx, "challenges"), "act").level).toBe("rail");
    });

    it("ignores Q and E", () => {
      const rail = enterCategory(ctx, "challenges");
      expect(drive(ctx, rail, "nextChip", "prevChip")).toEqual(rail);
    });
  });

  describe("when reopened on a category", () => {
    it("focuses its equipped tile", () => {
      const painted = context({
        shop: shop({ owned: ["paintMint"], cosmetics: { paint: "paintMint" } }),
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

  describe("with the plate chip", () => {
    it("asks for the plate form", () => {
      const at = browse("extras", chipIndex(ctx, "extras", "plate"));
      expect(step(ctx, at, "act").request).toEqual({ verb: "plate" });
    });
  });
});

describe("focus", () => {
  const ctx = context();

  it.each([
    ["bodyKit", "rims", "wheel"],
    ["extras", "plate", "plate"],
    ["tuning", "engine", "whole"],
  ] as const)("in %s %s shows %s", (category, kind, focus) => {
    expect(menuView(ctx, browse(category, chipIndex(ctx, category, kind))).focus).toBe(focus);
  });

  describe("when on the rail", () => {
    it("shows the whole cab", () => {
      const at = browse("bodyKit", chipIndex(ctx, "bodyKit", "rims"));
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
    it("gives the lock text", () => {
      const tuk = context({ car: "tuktuk" });
      expect(menuView(tuk, enterCategory(tuk, "decals")).lock).toMatch(/fit the/);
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

describe("plateDraft", () => {
  it("keeps the typed plate", () => {
    expect(plateDraft("NEW 1", "OLD 1", "OLD 1")).toBe("NEW 1");
  });

  it("shows a newly saved plate", () => {
    expect(plateDraft("NEW 1", "NEW 2", "OLD 1")).toBe("NEW 2");
  });

  describe("when first shown", () => {
    it("fills in the saved plate", () => {
      expect(plateDraft("", "OLD 1", undefined)).toBe("OLD 1");
    });

    describe("without a saved plate", () => {
      it("starts empty", () => {
        expect(plateDraft("x", null, undefined)).toBe("");
      });
    });
  });
});
