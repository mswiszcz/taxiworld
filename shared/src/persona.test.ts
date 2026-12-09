import { describe, expect, it } from "vitest";
import { mulberry32 } from "./random.ts";
import {
  CLOTHING_COLORS,
  PERSONA_ITEM_IDS,
  PERSONA_ITEMS,
  PERSONA_SLOTS,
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
const FIXED_MALE_CODE = "4m2115401000000010101";
const VERSION_3_CODE = "3m21100000100000002010100";
const FREE_BEARDS = [
  "beard_01",
  "beard_02",
  "beard_03",
  "beard_04",
  "beard_05",
  "beard_06",
] as const;

function withWear(persona: Persona, wear: Persona["wear"]): Persona {
  return { ...persona, wear };
}

describe("sanitisePersona", () => {
  it.each(["male", "female"] as const)("keeps the default %s persona", (body) => {
    expect(sanitisePersona(defaultPersona(body), NONE)).toEqual(defaultPersona(body));
  });

  describe("when a paid top is not owned", () => {
    it("replaces it with the body's default top", () => {
      const persona = withWear(defaultPersona("male"), { top: "top_boss" });

      expect(sanitisePersona(persona, NONE).wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("keeps it when owned", () => {
      const persona = withWear(defaultPersona("male"), { top: "top_boss" });

      expect(sanitisePersona(persona, new Set(["top_boss"])).wear.top).toBe("top_boss");
    });

    it("replaces it when another paid top is owned", () => {
      const persona = withWear(defaultPersona("male"), { top: "top_boss" });

      const result = sanitisePersona(persona, new Set(["top_doctor"]));

      expect(result.wear.top).toBe(defaultPersona("male").wear.top);
    });
  });

  describe("when a paid optional item is not owned", () => {
    it("drops it and leaves the slot empty", () => {
      const persona = withWear(defaultPersona("female"), {
        ...defaultPersona("female").wear,
        hat: "hat_pilot",
      });

      expect(sanitisePersona(persona, NONE).wear.hat).toBeUndefined();
    });
  });

  describe("when an item is stored under the wrong slot", () => {
    it("replaces a required slot with its default", () => {
      const persona = withWear(defaultPersona("male"), { top: "hat_cap_01" });

      expect(sanitisePersona(persona, NONE).wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("drops a wrongly slotted optional item", () => {
      const persona = withWear(defaultPersona("male"), { glasses: "hat_cap_01" });

      expect(sanitisePersona(persona, NONE).wear.glasses).toBeUndefined();
    });
  });

  describe("when an item id is unknown", () => {
    it.each(["glasses_laser", "glasses_rimmed", "gloves_fingerless_black", "constructor"])(
      "drops %s",
      (id) => {
        const persona = withWear(defaultPersona("male"), { glasses: id as PersonaItemId });

        expect(sanitisePersona(persona, NONE).wear.glasses).toBeUndefined();
      },
    );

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
        topColor: -1,
        bottomColor: CLOTHING_COLORS.length,
      };

      const result = sanitisePersona(persona, NONE);

      expect(result).toMatchObject({
        skin: defaultPersona("male").skin,
        topColor: defaultPersona("male").topColor,
        bottomColor: defaultPersona("male").bottomColor,
      });
    });
  });

  describe("with a beard", () => {
    const bearded = (body: PersonaBody): Persona => ({
      ...withWear(defaultPersona(body), { ...defaultPersona(body).wear, beard: "beard_04" }),
      beardColor: 4,
    });

    it("keeps it and its colour on a male body", () => {
      expect(sanitisePersona(bearded("male"), NONE)).toEqual(bearded("male"));
    });

    it("drops it on a female body", () => {
      expect(sanitisePersona(bearded("female"), NONE).wear.beard).toBeUndefined();
    });

    it("keeps it when the body falls back", () => {
      const persona = { ...bearded("male"), body: "x" as PersonaBody };

      expect(sanitisePersona(persona, NONE).wear.beard).toBe("beard_04");
    });

    it.each([
      ["without a colour", undefined as unknown as number],
      ["with a colour past the palette", 10],
      ["with a negative colour", -1],
    ])("%s takes the default colour", (_case, beardColor) => {
      const result = sanitisePersona({ ...bearded("male"), beardColor }, NONE);

      expect(result.beardColor).toBe(defaultPersona("male").beardColor);
      expect(result.wear.beard).toBe("beard_04");
    });

    it("drops a hair piece stored as the beard", () => {
      const persona = withWear(defaultPersona("male"), { beard: "hair_m_04" });

      expect(sanitisePersona(persona, NONE).wear.beard).toBeUndefined();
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

  it("gives beards to male bodies only", () => {
    const bearded = SEEDS.map((seed) => randomPersona(mulberry32(seed))).filter(
      (persona) => persona.wear.beard,
    );

    expect(bearded.length).toBeGreaterThan(0);
    expect(bearded.filter((persona) => persona.body === "female")).toEqual([]);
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
      const persona = withWear(defaultPersona("male"), { [slot]: id });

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
    ["a version-3 string", VERSION_3_CODE],
    ["an unknown body letter", `4x${FIXED_MALE_CODE.slice(2)}`],
    ["an upper-case trait digit", `4mA${FIXED_MALE_CODE.slice(3)}`],
  ])("rejects %s", (_case, text) => {
    expect(personaSchema.safeParse(text).success).toBe(false);
  });

  describe("when an item position is beyond the slot list", () => {
    it("parses and leaves that slot empty", () => {
      const text = `${FIXED_MALE_CODE.slice(0, 7)}zz${FIXED_MALE_CODE.slice(9)}`;

      const result = personaSchema.safeParse(text);

      expect(result.success).toBe(true);
      expect(result.success && result.data.wear.hair).toBeUndefined();
    });

    it("leaves an unknown beard empty", () => {
      const text = `${FIXED_MALE_CODE.slice(0, 9)}07${FIXED_MALE_CODE.slice(11)}`;

      expect(personaSchema.parse(text).wear.beard).toBeUndefined();
    });
  });

  describe("with a beard", () => {
    const bearded: Persona = {
      ...withWear(defaultPersona("male"), { ...defaultPersona("male").wear, beard: "beard_06" }),
      beardColor: 9,
    };

    it("round-trips the beard and its colour", () => {
      expect(personaSchema.parse(encodePersona(bearded))).toEqual(bearded);
    });

    it("decodes a female string without the beard", () => {
      const text = encodePersona({ ...bearded, body: "female" });

      expect(personaSchema.parse(text)).toEqual({
        ...bearded,
        body: "female",
        wear: defaultPersona("male").wear,
      });
    });
  });
});

describe("ownsItem", () => {
  it("with a free item and no purchases is true", () => {
    expect(ownsItem("top_casual", NONE)).toBe(true);
  });

  it("with a paid item not in the set is false", () => {
    expect(ownsItem("top_doctor", new Set(["top_boss"]))).toBe(false);
  });

  it("with a paid item in the set is true", () => {
    expect(ownsItem("top_doctor", new Set(["top_doctor"]))).toBe(true);
  });

  it.each(FREE_BEARDS)("with %s and no purchases is true", (beard) => {
    expect(ownsItem(beard, NONE)).toBe(true);
  });
});

describe("catalogue", () => {
  it("has unique item ids", () => {
    expect(new Set(PERSONA_ITEM_IDS).size).toBe(PERSONA_ITEM_IDS.length);
  });

  it("marks every hat as hiding hair", () => {
    expect(SLOT_ITEMS.hat.every((id) => PERSONA_ITEMS[id].hidesHair === true)).toBe(true);
  });
});
