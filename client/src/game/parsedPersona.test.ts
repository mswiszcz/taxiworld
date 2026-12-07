import { defaultPersona, encodePersona, randomPersona, type Persona } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { parsedPersona } from "./parsedPersona.ts";

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

describe("parsedPersona", () => {
  it("decodes a valid persona", () => {
    const persona = randomPersona(seeded(7));
    expect(parsedPersona(encodePersona(persona))).toEqual(persona);
  });

  it("keeps items the viewer does not own", () => {
    const persona: Persona = {
      ...defaultPersona("female"),
      wear: { ...defaultPersona("female").wear, top: "top_bomber_navy" },
    };
    expect(parsedPersona(encodePersona(persona)).wear.top).toBe("top_bomber_navy");
  });

  it("returns one object per string", () => {
    const text = encodePersona(randomPersona(seeded(11)));
    expect(parsedPersona(text)).toBe(parsedPersona(text));
  });

  describe("with an invalid string", () => {
    it.each(["", "garbage", "2m000000", "2m2100000100000201010000"])(
      "draws the default for %j",
      (text) => {
        expect(parsedPersona(text)).toEqual(defaultPersona("male"));
      },
    );
  });

  describe("with out-of-range traits", () => {
    it("falls back per trait", () => {
      const valid = encodePersona({ ...defaultPersona("male"), eyes: 3 });
      const text = `${valid.slice(0, 2)}z${valid.slice(3)}`;
      expect(parsedPersona(text)).toEqual({ ...defaultPersona("male"), eyes: 3 });
    });
  });
});
