import { describe, expect, it } from "vitest";
import {
  CLOTH_COLORS,
  EYE_COLORS,
  FACE_PRESETS,
  HAIR_COLORS,
  PERSONA_PIECES,
  SKIN_TONES,
  SLOT_PIECES,
  defaultPersona,
  type Persona,
  type PersonaPieceId,
  type PersonaSlot,
} from "@taxiworld/shared";
import {
  type PersonaTrait,
  lockedPieces,
  setBody,
  setColor,
  setTrait,
  slotItems,
  takeOff,
  wear,
} from "./personaEditor.ts";

const NONE: ReadonlySet<string> = new Set();

const TRAIT_CHOICES: Record<PersonaTrait, number> = {
  skin: SKIN_TONES.length,
  hairColor: HAIR_COLORS.length,
  eyeColor: EYE_COLORS.length,
  eyes: FACE_PRESETS.eyes.length,
  mouth: FACE_PRESETS.mouth.length,
  nose: FACE_PRESETS.nose.length,
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function paid(slot: PersonaSlot): PersonaPieceId {
  return SLOT_PIECES[slot].find((id) => PERSONA_PIECES[id].price > 0)!;
}

describe("slotItems", () => {
  it("lists a slot's pieces in catalogue order", () => {
    const items = slotItems(defaultPersona("male"), "hat", NONE);

    expect(items.map((item) => item.id)).toEqual(SLOT_PIECES.hat);
  });

  it("marks the worn piece only", () => {
    const persona = wear(defaultPersona("male"), paid("hat"));

    const worn = slotItems(persona, "hat", NONE).filter((item) => item.worn);

    expect(worn.map((item) => item.id)).toEqual([paid("hat")]);
  });

  it("marks a paid piece owned when in the set", () => {
    const items = slotItems(defaultPersona("male"), "hat", new Set([paid("hat")]));

    expect(items.find((item) => item.id === paid("hat"))?.owned).toBe(true);
  });

  it("marks a paid piece unowned without the set", () => {
    const items = slotItems(defaultPersona("male"), "hat", NONE);

    expect(items.find((item) => item.id === paid("hat"))?.owned).toBe(false);
  });

  it("marks a free piece owned without the set", () => {
    const items = slotItems(defaultPersona("male"), "top", NONE);

    expect(items.find((item) => item.id === "top_tshirt")?.owned).toBe(true);
  });

  it("returns no worn item for an empty slot", () => {
    const items = slotItems(defaultPersona("male"), "bag", NONE);

    expect(items.some((item) => item.worn)).toBe(false);
  });
});

describe("wear", () => {
  it("puts the piece in its own slot", () => {
    const persona = wear(defaultPersona("male"), paid("hat"));

    expect(persona.wear.hat?.piece).toBe(paid("hat"));
  });

  it("keeps the colour the slot had", () => {
    const input = deepFreeze(defaultPersona("male"));
    const other = SLOT_PIECES.top.find((id) => id !== "top_tshirt")!;

    const persona = wear(input, other);

    expect(persona.wear.top).toEqual({ piece: other, color: 8 });
  });

  it("starts an empty slot at colour 0", () => {
    const persona = wear(deepFreeze(defaultPersona("male")), paid("hat"));

    expect(persona.wear.hat?.color).toBe(0);
  });

  it("forces a hair piece to colour 0", () => {
    const input = deepFreeze({
      ...defaultPersona("male"),
      wear: { hair: { piece: "hair_neat", color: 5 } },
    } as Persona);

    const persona = wear(input, "hair_curly");

    expect(persona.wear.hair).toEqual({ piece: "hair_curly", color: 0 });
  });

  it("returns a new persona and keeps the input", () => {
    const input = deepFreeze(defaultPersona("male"));

    const persona = wear(input, paid("hat"));

    expect(persona).not.toBe(input);
    expect(input.wear.hat).toBeUndefined();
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

    expect(input.wear.hat?.piece).toBe(paid("hat"));
  });
});

describe("setColor", () => {
  it("changes the colour of the worn piece", () => {
    const input = deepFreeze(defaultPersona("male"));

    const persona = setColor(input, "top", 2);

    expect(persona.wear.top).toEqual({ piece: "top_tshirt", color: 2 });
  });

  it("returns the same persona for a free slot", () => {
    const input = deepFreeze(defaultPersona("male"));

    expect(setColor(input, "hat", 2)).toBe(input);
  });

  it("returns the same persona for the hair slot", () => {
    const input = deepFreeze(defaultPersona("male"));

    expect(setColor(input, "hair", 1)).toBe(input);
  });

  it.each([CLOTH_COLORS.length, -1, 1.5])("returns the same persona for colour %s", (color) => {
    const input = deepFreeze(defaultPersona("male"));

    expect(setColor(input, "top", color)).toBe(input);
  });

  it("does not mutate the input's wear", () => {
    const input = deepFreeze(defaultPersona("male"));

    setColor(input, "top", 2);

    expect(input.wear.top?.color).toBe(8);
  });
});

describe("setTrait", () => {
  it.each<[PersonaTrait, number]>([
    ["skin", 3],
    ["hairColor", 4],
    ["eyeColor", 2],
    ["eyes", 2],
    ["mouth", 1],
    ["nose", 3],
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

  it("keeps every worn piece", () => {
    const input = deepFreeze(wear(defaultPersona("male"), paid("bag")));

    expect(setBody(input, "female").wear).toEqual(input.wear);
  });

  it("does not mutate the input body", () => {
    const input = deepFreeze(defaultPersona("male"));

    setBody(input, "female");

    expect(input.body).toBe("male");
  });
});

describe("lockedPieces", () => {
  const locked = (): Persona =>
    deepFreeze(wear(wear(defaultPersona("male"), paid("bag")), paid("hat")));

  it("lists worn unowned pieces in slot order", () => {
    expect(lockedPieces(locked(), NONE)).toEqual([paid("hat"), paid("bag")]);
  });

  it("leaves out owned pieces", () => {
    expect(lockedPieces(locked(), new Set([paid("hat")]))).toEqual([paid("bag")]);
  });

  it("lists nothing when only free pieces are worn", () => {
    expect(lockedPieces(deepFreeze(defaultPersona("male")), NONE)).toEqual([]);
  });
});
