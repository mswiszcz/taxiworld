import { describe, expect, it } from "vitest";
import { mulberry32 } from "./random.ts";
import {
  defaultPersona,
  encodePersona,
  ownsPiece,
  personaSchema,
  randomPersona,
  sanitisePersona,
  type Persona,
  type PersonaBody,
  type PersonaPieceId,
} from "./persona.ts";

const NONE = new Set<string>();
const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
const FIXED_MALE_CODE = "1m2100001000001819100000";

function withWear(persona: Persona, wear: Persona["wear"]): Persona {
  return { ...persona, wear };
}

describe("sanitisePersona", () => {
  it.each(["male", "female"] as const)("keeps the default %s persona", (body) => {
    expect(sanitisePersona(defaultPersona(body), NONE)).toEqual(defaultPersona(body));
  });

  describe("when a paid top is not owned", () => {
    it("replaces it with the body's default top", () => {
      const persona = withWear(defaultPersona("male"), {
        top: { piece: "top_hoodie", color: 2 },
      });

      expect(sanitisePersona(persona, NONE).wear.top).toEqual(defaultPersona("male").wear.top);
    });

    it("keeps it when owned", () => {
      const persona = withWear(defaultPersona("male"), {
        top: { piece: "top_hoodie", color: 2 },
      });

      expect(sanitisePersona(persona, new Set(["top_hoodie"])).wear.top).toEqual({
        piece: "top_hoodie",
        color: 2,
      });
    });
  });

  describe("when a paid optional piece is not owned", () => {
    it("drops the piece and leaves the slot empty", () => {
      const persona = withWear(defaultPersona("female"), {
        ...defaultPersona("female").wear,
        hat: { piece: "hat_beanie", color: 0 },
      });

      const result = sanitisePersona(persona, NONE);

      expect(result.wear.hat).toBeUndefined();
    });
  });

  describe("when a piece is stored under the wrong slot", () => {
    it("replaces a required slot with its default", () => {
      const persona = withWear(defaultPersona("male"), {
        top: { piece: "hat_flat_cap", color: 0 },
      });

      expect(sanitisePersona(persona, NONE).wear.top).toEqual(defaultPersona("male").wear.top);
    });

    it("drops a wrongly slotted optional piece", () => {
      const persona = withWear(defaultPersona("male"), {
        glasses: { piece: "hat_flat_cap", color: 0 },
      });

      expect(sanitisePersona(persona, NONE).wear.glasses).toBeUndefined();
    });
  });

  describe("when a piece id is unknown", () => {
    it("drops an unknown optional piece", () => {
      const persona = withWear(defaultPersona("male"), {
        glasses: { piece: "glasses_laser" as PersonaPieceId, color: 0 },
      });

      expect(sanitisePersona(persona, NONE).wear.glasses).toBeUndefined();
    });

    it("replaces an unknown required piece with its default", () => {
      const persona = withWear(defaultPersona("male"), {
        shoes: { piece: "shoes_rocket" as PersonaPieceId, color: 0 },
      });

      expect(sanitisePersona(persona, NONE).wear.shoes).toEqual(defaultPersona("male").wear.shoes);
    });
  });

  describe("when a required slot is missing", () => {
    it("takes the default for that slot", () => {
      const persona = defaultPersona("male");
      delete persona.wear.shoes;

      expect(sanitisePersona(persona, NONE).wear.shoes).toEqual(defaultPersona("male").wear.shoes);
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

    it("resets an out-of-range cloth colour to 0", () => {
      const persona = withWear(defaultPersona("male"), {
        top: { piece: "top_tshirt", color: 99 },
      });

      expect(sanitisePersona(persona, NONE).wear.top).toEqual({
        piece: "top_tshirt",
        color: 0,
      });
    });
  });

  describe("when a hair piece has a colour", () => {
    it("always returns colour 0 for hair", () => {
      const persona = withWear(defaultPersona("male"), {
        hair: { piece: "hair_neat", color: 5 },
      });

      expect(sanitisePersona(persona, NONE).wear.hair).toEqual({
        piece: "hair_neat",
        color: 0,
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
  it.each(SEEDS)("with seed %i uses only free pieces", (seed) => {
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

  it("encodes the default male persona to a fixed string", () => {
    expect(encodePersona(defaultPersona("male"))).toBe(FIXED_MALE_CODE);
  });

  it.each([
    ["an empty string", ""],
    ["one character short", FIXED_MALE_CODE.slice(0, -1)],
    ["one character long", `${FIXED_MALE_CODE}0`],
    ["version 2", `2${FIXED_MALE_CODE.slice(1)}`],
    ["an unknown body letter", `1x${FIXED_MALE_CODE.slice(2)}`],
    ["an upper-case trait digit", `1mA${FIXED_MALE_CODE.slice(3)}`],
  ])("rejects %s", (_case, text) => {
    expect(personaSchema.safeParse(text).success).toBe(false);
  });

  describe("when a piece position is beyond the slot list", () => {
    it("parses and leaves that slot empty", () => {
      const text = `${FIXED_MALE_CODE.slice(0, 8)}z${FIXED_MALE_CODE.slice(9)}`;

      const result = personaSchema.safeParse(text);

      expect(result.success).toBe(true);
      expect(result.success && result.data.wear.hair).toBeUndefined();
    });
  });
});

describe("ownsPiece", () => {
  it("with a free piece and no purchases is true", () => {
    expect(ownsPiece("top_tshirt", NONE)).toBe(true);
  });

  it("with a paid piece not in the set is false", () => {
    expect(ownsPiece("top_hoodie", new Set(["top_bomber"]))).toBe(false);
  });

  it("with a paid piece in the set is true", () => {
    expect(ownsPiece("top_hoodie", new Set(["top_hoodie"]))).toBe(true);
  });
});
