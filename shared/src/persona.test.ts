import { describe, expect, it } from "vitest";
import { mulberry32 } from "./random.ts";
import {
  PERSONA_ITEM_IDS,
  PERSONA_ITEMS,
  PERSONA_PIECE_IDS,
  PERSONA_SLOTS,
  PIECE_ITEMS,
  SLOT_ITEMS,
  defaultPersona,
  encodePersona,
  ownsItem,
  personaSchema,
  randomPersona,
  sanitisePersona,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
} from "./persona.ts";

const NONE = new Set<string>();
const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
const FIXED_MALE_CODE = "2m2100000100000201010000";
const VERSION_1_MALE_CODE = "1m2100001000001819100000";

function withWear(persona: Persona, wear: Persona["wear"]): Persona {
  return { ...persona, wear };
}

describe("sanitisePersona", () => {
  it.each(["male", "female"] as const)("keeps the default %s persona", (body) => {
    expect(sanitisePersona(defaultPersona(body), NONE)).toEqual(defaultPersona(body));
  });

  describe("when a paid top is not owned", () => {
    it("replaces it with the body's default top", () => {
      const persona = withWear(defaultPersona("male"), { top: "top_blazer_gold" });

      expect(sanitisePersona(persona, NONE).wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("keeps it when owned", () => {
      const persona = withWear(defaultPersona("male"), { top: "top_blazer_gold" });

      expect(sanitisePersona(persona, new Set(["top_blazer_gold"])).wear.top).toBe(
        "top_blazer_gold",
      );
    });

    it("replaces it when a sibling is owned", () => {
      const persona = withWear(defaultPersona("male"), { top: "top_blazer_gold" });

      const result = sanitisePersona(persona, new Set(["top_blazer_navy", "top_blazer"]));

      expect(result.wear.top).toBe(defaultPersona("male").wear.top);
    });
  });

  describe("when a paid optional item is not owned", () => {
    it("drops it and leaves the slot empty", () => {
      const persona = withWear(defaultPersona("female"), {
        ...defaultPersona("female").wear,
        hat: "hat_beanie_teal",
      });

      expect(sanitisePersona(persona, NONE).wear.hat).toBeUndefined();
    });
  });

  describe("when an item is stored under the wrong slot", () => {
    it("replaces a required slot with its default", () => {
      const persona = withWear(defaultPersona("male"), { top: "hat_flat_cap_brown" });

      expect(sanitisePersona(persona, NONE).wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("drops a wrongly slotted optional item", () => {
      const persona = withWear(defaultPersona("male"), { glasses: "hat_flat_cap_brown" });

      expect(sanitisePersona(persona, NONE).wear.glasses).toBeUndefined();
    });
  });

  describe("when an item id is unknown", () => {
    it.each(["glasses_laser", "glasses_rimmed", "constructor"])("drops %s", (id) => {
      const persona = withWear(defaultPersona("male"), { glasses: id as PersonaItemId });

      expect(sanitisePersona(persona, NONE).wear.glasses).toBeUndefined();
    });

    it("replaces an unknown required item", () => {
      const persona = withWear(defaultPersona("male"), { shoes: "shoes_rocket" as PersonaItemId });

      expect(sanitisePersona(persona, NONE).wear.shoes).toBe(defaultPersona("male").wear.shoes);
    });
  });

  describe("when a required slot is missing", () => {
    it("takes the default for that slot", () => {
      const persona = defaultPersona("male");
      delete persona.wear.shoes;

      expect(sanitisePersona(persona, NONE).wear.shoes).toBe(defaultPersona("male").wear.shoes);
    });
  });

  describe("when trait values are out of range", () => {
    it("falls back to the default trait values", () => {
      const persona: Persona = {
        ...defaultPersona("male"),
        skin: 99,
        eyes: -1,
        mouth: 1.5,
        nose: 7,
      };

      const result = sanitisePersona(persona, NONE);

      expect(result).toMatchObject({
        skin: defaultPersona("male").skin,
        eyes: 0,
        mouth: 0,
        nose: 0,
      });
    });
  });

  describe("when the body is unknown", () => {
    it("becomes male", () => {
      const persona = { ...defaultPersona("female"), body: "x" as PersonaBody };

      expect(sanitisePersona(persona, NONE).body).toBe("male");
    });
  });

  describe("when wear is undefined", () => {
    it("yields the defaults for required slots only", () => {
      const persona = { ...defaultPersona("male"), wear: undefined } as unknown as Persona;
      const defaults = defaultPersona("male").wear;

      expect(sanitisePersona(persona, NONE).wear).toEqual({
        top: defaults.top,
        bottom: defaults.bottom,
        shoes: defaults.shoes,
      });
    });
  });
});

describe("randomPersona", () => {
  it.each(SEEDS)("with seed %i uses only free items", (seed) => {
    const persona = randomPersona(mulberry32(seed));

    expect(sanitisePersona(persona, NONE)).toEqual(persona);
  });

  it.each(SEEDS)("with seed %i is repeatable", (seed) => {
    expect(randomPersona(mulberry32(seed))).toEqual(randomPersona(mulberry32(seed)));
  });
});

describe("personaSchema and encodePersona", () => {
  const samples: Persona[] = [
    ...SEEDS.map((seed) => randomPersona(mulberry32(seed))),
    defaultPersona("male"),
    defaultPersona("female"),
  ];

  it.each(samples.map((persona, index) => [index, persona] as const))(
    "round-trips sample %i",
    (_index, persona) => {
      expect(personaSchema.parse(encodePersona(persona))).toEqual(persona);
    },
  );

  it.each(PERSONA_SLOTS.flatMap((slot) => SLOT_ITEMS[slot].map((id) => [slot, id] as const)))(
    "round-trips %s item %s",
    (slot, id) => {
      const persona = withWear(defaultPersona("female"), { [slot]: id });

      expect(personaSchema.parse(encodePersona(persona)).wear).toEqual({ [slot]: id });
    },
  );

  it("encodes the default male persona to a fixed string", () => {
    expect(encodePersona(defaultPersona("male"))).toBe(FIXED_MALE_CODE);
  });

  it.each([
    ["an empty string", ""],
    ["one character short", FIXED_MALE_CODE.slice(0, -1)],
    ["one character long", `${FIXED_MALE_CODE}0`],
    ["a version-1 string", VERSION_1_MALE_CODE],
    ["an unknown body letter", `2x${FIXED_MALE_CODE.slice(2)}`],
    ["an upper-case trait digit", `2mA${FIXED_MALE_CODE.slice(3)}`],
  ])("rejects %s", (_case, text) => {
    expect(personaSchema.safeParse(text).success).toBe(false);
  });

  describe("when an item position is beyond the slot list", () => {
    it("parses and leaves that slot empty", () => {
      const text = `${FIXED_MALE_CODE.slice(0, 8)}zz${FIXED_MALE_CODE.slice(10)}`;

      const result = personaSchema.safeParse(text);

      expect(result.success).toBe(true);
      expect(result.success && result.data.wear.hair).toBeUndefined();
    });
  });
});

describe("ownsItem", () => {
  it("with a free item and no purchases is true", () => {
    expect(ownsItem("top_tshirt_white", NONE)).toBe(true);
  });

  it("with a paid item not in the set is false", () => {
    expect(ownsItem("top_hoodie_grey", new Set(["top_hoodie_purple"]))).toBe(false);
  });

  it("with a paid item in the set is true", () => {
    expect(ownsItem("top_hoodie_grey", new Set(["top_hoodie_grey"]))).toBe(true);
  });
});

describe("catalogue", () => {
  it("gives every piece at least one item", () => {
    expect(PERSONA_PIECE_IDS.filter((piece) => PIECE_ITEMS[piece].length === 0)).toEqual([]);
  });

  it("colours every item but hair", () => {
    const wrong = PERSONA_ITEM_IDS.filter(
      (id) => (PERSONA_ITEMS[id].slot === "hair") !== (PERSONA_ITEMS[id].color === null),
    );

    expect(wrong).toEqual([]);
  });

  it("has unique item ids", () => {
    expect(new Set(PERSONA_ITEM_IDS).size).toBe(PERSONA_ITEM_IDS.length);
  });
});
