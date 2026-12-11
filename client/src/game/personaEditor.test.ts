import { describe, expect, it } from "vitest";
import {
  CLOTHING_COLORS,
  DEFAULT_QUICK_CHAT_WHEEL,
  HAIR_COLORS,
  PERSONA_ITEMS,
  PERSONA_SLOTS,
  SKIN_TONES,
  SLOT_ITEMS,
  defaultPersona,
  type Persona,
  type PersonaItemId,
  type PersonaSlot,
} from "@taxiworld/shared";
import type { PersonaFocus } from "./garageFocus.ts";
import {
  EDITOR_TABS,
  type PersonaTrait,
  assignWheelSlot,
  colourPalette,
  colourTrait,
  emoteCollection,
  lockedItems,
  lockedWheelEmotes,
  setBody,
  setTrait,
  slotFocus,
  slotItems,
  tabFocus,
  tabSlots,
  takeOff,
  wear,
} from "./personaEditor.ts";

const NONE: ReadonlySet<string> = new Set();

const TRAIT_CHOICES: Record<PersonaTrait, number> = {
  skin: SKIN_TONES.length,
  hairColor: HAIR_COLORS.length,
  beardColor: HAIR_COLORS.length,
  topColor: CLOTHING_COLORS.length,
  bottomColor: CLOTHING_COLORS.length,
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function paid(slot: PersonaSlot): PersonaItemId {
  return SLOT_ITEMS[slot].find((id) => PERSONA_ITEMS[id].price > 0)!;
}

describe("slotItems", () => {
  it("lists a slot's items in catalogue order", () => {
    const items = slotItems(defaultPersona("male"), "hat", NONE);

    expect(items.map((item) => item.id)).toEqual(SLOT_ITEMS.hat);
  });

  it("shows each item's own name and price", () => {
    const items = slotItems(defaultPersona("male"), "top", NONE);

    expect(items.find((item) => item.id === "top_boss")).toMatchObject({
      name: "Executive Suit",
      price: 300,
    });
  });

  it("marks only the worn variant", () => {
    const worn = slotItems(defaultPersona("male"), "top", NONE).filter((item) => item.worn);

    expect(worn.map((item) => item.id)).toEqual(["top_casual"]);
  });

  it("owns a bought variant, not its sibling", () => {
    const items = slotItems(defaultPersona("male"), "top", new Set(["top_boss"]));
    const owned = (id: string) => items.find((item) => item.id === id)?.owned;

    expect([owned("top_boss"), owned("top_pilot")]).toEqual([true, false]);
  });

  it("marks the worn item only", () => {
    const persona = wear(defaultPersona("male"), paid("hat"));

    const worn = slotItems(persona, "hat", NONE).filter((item) => item.worn);

    expect(worn.map((item) => item.id)).toEqual([paid("hat")]);
  });

  it("marks a paid item owned when in the set", () => {
    const items = slotItems(defaultPersona("male"), "hat", new Set([paid("hat")]));

    expect(items.find((item) => item.id === paid("hat"))?.owned).toBe(true);
  });

  it("marks a paid item unowned without it", () => {
    const items = slotItems(defaultPersona("male"), "hat", NONE);

    expect(items.find((item) => item.id === paid("hat"))?.owned).toBe(false);
  });

  it("marks a free item owned without the set", () => {
    const items = slotItems(defaultPersona("male"), "top", NONE);

    expect(items.find((item) => item.id === "top_casual")?.owned).toBe(true);
  });

  it("returns no worn item for an empty optional slot", () => {
    const items = slotItems(defaultPersona("male"), "glasses", NONE);

    expect(items.some((item) => item.worn)).toBe(false);
  });
});

describe("wear", () => {
  it("puts the item in its own slot", () => {
    const persona = wear(defaultPersona("male"), paid("hat"));

    expect(persona.wear.hat).toBe(paid("hat"));
  });

  it("swaps one variant for another", () => {
    const persona = wear(deepFreeze(defaultPersona("male")), "top_gym");

    expect(persona.wear).toEqual({ ...defaultPersona("male").wear, top: "top_gym" });
  });

  it("returns a new persona and keeps the input", () => {
    const input = deepFreeze(defaultPersona("male"));

    const persona = wear(input, paid("hat"));

    expect(persona).not.toBe(input);
    expect(input.wear.hat).toBeUndefined();
  });

  it("puts a beard on the male body", () => {
    expect(wear(defaultPersona("male"), "beard_01").wear.beard).toBe("beard_01");
  });

  it("keeps the input for a beard on the female body", () => {
    const input = deepFreeze(defaultPersona("female"));

    expect(wear(input, "beard_01")).toBe(input);
  });
});

describe("tabSlots", () => {
  it("exposes 7 tabs including emotes", () => {
    expect(EDITOR_TABS).toEqual(["body", "hair", "top", "bottom", "shoes", "extras", "emotes"]);
  });

  it("offers the beard beside hair on the male body", () => {
    expect(tabSlots("hair", "male")).toEqual(["hair", "beard"]);
  });

  it("offers no beard on the female body", () => {
    expect(tabSlots("hair", "female")).toEqual(["hair"]);
  });

  it("offers hat and glasses on extras for both bodies", () => {
    expect(tabSlots("extras", "male")).toEqual(["hat", "glasses"]);
    expect(tabSlots("extras", "female")).toEqual(tabSlots("extras", "male"));
  });
});

describe("colourTrait", () => {
  const bearded = wear(defaultPersona("male"), "beard_03");

  it("gives hair, top, and bottom their own colour traits", () => {
    const base = defaultPersona("male");
    expect(colourTrait(base, "hair")).toBe("hairColor");
    expect(colourTrait(base, "top")).toBe("topColor");
    expect(colourTrait(base, "bottom")).toBe("bottomColor");
  });

  it("gives a worn beard its own colour", () => {
    expect(colourTrait(bearded, "beard")).toBe("beardColor");
  });

  it("gives no colour without a beard", () => {
    expect(colourTrait(defaultPersona("male"), "beard")).toBeUndefined();
  });

  it("gives no colour to accessories or shoes", () => {
    const hatted = wear(bearded, "hat_cap_01");
    expect(colourTrait(hatted, "hat")).toBeUndefined();
    expect(colourTrait(hatted, "glasses")).toBeUndefined();
    expect(colourTrait(hatted, "shoes")).toBeUndefined();
  });

  it("returns hair vs clothing palettes per slot", () => {
    expect(colourPalette("hair")).toBe(HAIR_COLORS);
    expect(colourPalette("beard")).toBe(HAIR_COLORS);
    expect(colourPalette("top")).toBe(CLOTHING_COLORS);
    expect(colourPalette("bottom")).toBe(CLOTHING_COLORS);
  });
});

describe("takeOff", () => {
  it("empties an optional slot", () => {
    const input = deepFreeze(wear(defaultPersona("male"), paid("hat")));

    expect(takeOff(input, "hat").wear.hat).toBeUndefined();
  });

  it("leaves an already empty slot as it was", () => {
    const input = deepFreeze(defaultPersona("male"));

    expect(takeOff(input, "hat")).toEqual(input);
  });

  it("returns the same persona for a required slot", () => {
    const input = deepFreeze(defaultPersona("male"));

    expect(takeOff(input, "top")).toBe(input);
  });

  it("does not mutate the input's wear", () => {
    const input = deepFreeze(wear(defaultPersona("male"), paid("hat")));

    takeOff(input, "hat");

    expect(input.wear.hat).toBe(paid("hat"));
  });
});

describe("setTrait", () => {
  it.each<[PersonaTrait, number]>([
    ["skin", 3],
    ["hairColor", 4],
    ["beardColor", 7],
    ["topColor", 9],
    ["bottomColor", 11],
  ])("sets %s to a valid value", (trait, value) => {
    const persona = setTrait(deepFreeze(defaultPersona("male")), trait, value);

    expect(persona[trait]).toBe(value);
  });

  for (const trait of Object.keys(TRAIT_CHOICES) as PersonaTrait[]) {
    it(`keeps the input for an invalid ${trait}`, () => {
      const input = deepFreeze(defaultPersona("male"));
      const size = TRAIT_CHOICES[trait];

      for (const value of [-1, size, 0.5]) {
        expect(setTrait(input, trait, value)).toBe(input);
      }
    });
  }

  it("does not mutate the input", () => {
    const input = deepFreeze(defaultPersona("male"));

    setTrait(input, "skin", 3);

    expect(input.skin).toBe(2);
  });
});

describe("setBody", () => {
  it("changes only the body", () => {
    const input = deepFreeze(wear(defaultPersona("male"), paid("hat")));

    const persona = setBody(input, "female");

    expect(persona).toEqual({ ...input, body: "female" });
  });

  it("keeps every worn non-beard item", () => {
    const input = deepFreeze(wear(defaultPersona("male"), paid("glasses")));

    expect(setBody(input, "female").wear).toEqual(input.wear);
  });

  it("takes the beard off for the female body", () => {
    const input = deepFreeze(wear(defaultPersona("male"), "beard_05"));

    expect(setBody(input, "female").wear).toEqual(defaultPersona("male").wear);
  });

  it("keeps the beard on the male body", () => {
    const input = deepFreeze(wear(defaultPersona("male"), "beard_05"));

    expect(setBody(input, "male").wear.beard).toBe("beard_05");
  });

  it("does not mutate the input body", () => {
    const input = deepFreeze(defaultPersona("male"));

    setBody(input, "female");

    expect(input.body).toBe("male");
  });
});

describe("lockedItems", () => {
  const locked = (): Persona =>
    deepFreeze(wear(wear(defaultPersona("male"), paid("glasses")), paid("hat")));

  it("lists worn unowned items in slot order", () => {
    expect(lockedItems(locked(), NONE)).toEqual([paid("hat"), paid("glasses")]);
  });

  it("leaves out owned items", () => {
    expect(lockedItems(locked(), new Set([paid("hat")]))).toEqual([paid("glasses")]);
  });

  it("lists nothing with free items only", () => {
    expect(lockedItems(deepFreeze(defaultPersona("male")), NONE)).toEqual([]);
  });
});

describe("tabFocus", () => {
  it("maps every editor tab to its garage focus zone", () => {
    const mapped = Object.fromEntries(EDITOR_TABS.map((tab) => [tab, tabFocus(tab)]));
    expect(mapped).toEqual<Record<(typeof EDITOR_TABS)[number], PersonaFocus>>({
      body: "persona",
      hair: "personaHead",
      top: "personaTop",
      bottom: "personaBottom",
      shoes: "personaShoes",
      extras: "personaHead",
      emotes: "persona",
    });
  });
});

describe("slotFocus", () => {
  it("maps every persona slot to its garage focus zone", () => {
    const mapped = Object.fromEntries(PERSONA_SLOTS.map((slot) => [slot, slotFocus(slot)]));
    expect(mapped).toEqual<Record<PersonaSlot, PersonaFocus>>({
      hair: "personaHead",
      beard: "personaHead",
      hat: "personaHead",
      glasses: "personaHead",
      top: "personaTop",
      bottom: "personaBottom",
      shoes: "personaShoes",
    });
  });
});

describe("emote wheel editor helpers", () => {
  it("replaces a slot with an unassigned emote and swaps when picking an already-slotted emote", () => {
    const start = [...DEFAULT_QUICK_CHAT_WHEEL];
    const replaced = assignWheelSlot(start, 0, "cooked");
    expect(replaced[0]).toBe("cooked");
    expect(start[0]).toBe("yoink");

    const swapped = assignWheelSlot(replaced, 0, "tea");
    expect(swapped[0]).toBe("tea");
    expect(swapped[7]).toBe("cooked");
    expect(new Set(swapped).size).toBe(8);
  });

  it("tracks locked wheel emotes and collection ownership/slot assignment", () => {
    const wheel = assignWheelSlot(
      assignWheelSlot(DEFAULT_QUICK_CHAT_WHEEL, 1, "cooked"),
      2,
      "innit",
    );
    expect(lockedWheelEmotes(wheel, NONE)).toEqual(["cooked", "innit"]);
    expect(lockedWheelEmotes(wheel, new Set(["cooked"]))).toEqual(["innit"]);

    const items = emoteCollection(wheel, new Set(["cooked"]));
    expect(items).toHaveLength(24);
    expect(items.find((e) => e.id === "cooked")).toMatchObject({ owned: true, slotIndex: 1 });
    expect(items.find((e) => e.id === "innit")).toMatchObject({ owned: false, slotIndex: 2 });
    expect(items.find((e) => e.id === "mvp")).toMatchObject({ owned: false, slotIndex: undefined });
  });
});
