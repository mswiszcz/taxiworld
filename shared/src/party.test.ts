import { describe, expect, it } from "vitest";
import { CITIES } from "./constants.ts";
import { RANDOM_MOOD } from "./moods.ts";
import {
  DEFAULT_PARTY_SETTINGS,
  PARTY,
  RANDOM_MAP,
  extractPartyCode,
  generatePartyCode,
  hasLookalikeCodeChar,
  parsePartyCode,
  partyBotTarget,
  resolveRoundMap,
} from "./party.ts";

function sequence(...values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length]!;
}

describe("generatePartyCode", () => {
  it("maps each roll onto the alphabet", () => {
    expect(generatePartyCode(sequence(0, 0.5, 0.99, 0.1))).toBe("2HZ5");
  });

  it("only emits codes that parse back", () => {
    const size = PARTY.codeAlphabet.length;
    const codes = Array.from({ length: size }, (_, i) => generatePartyCode(() => (i + 0.5) / size));
    expect(codes.map(parsePartyCode)).toEqual(codes);
  });

  describe("when the source returns 1", () => {
    it("clamps to the last letter", () => {
      expect(generatePartyCode(() => 1)).toBe("ZZZZ");
    });
  });

  describe("when the source returns a negative", () => {
    it("clamps to the first letter", () => {
      expect(generatePartyCode(() => -0.5)).toBe("2222");
    });
  });
});

describe("parsePartyCode", () => {
  it("accepts a canonical code", () => {
    expect(parsePartyCode("K7QX")).toBe("K7QX");
  });

  it("normalises case and spaces", () => {
    expect(parsePartyCode("  k7qx ")).toBe("K7QX");
  });

  it.each(["0ABC", "OABC", "1ABC", "IABC", "LABC"])("rejects lookalike in %s", (raw) => {
    expect(parsePartyCode(raw)).toBeNull();
  });

  it.each(["", "K7Q", "K7QXA", "K7-X"])("rejects malformed %j", (raw) => {
    expect(parsePartyCode(raw)).toBeNull();
  });
});

describe("extractPartyCode", () => {
  it("extracts direct codes and strips spaces or hyphens", () => {
    expect(extractPartyCode("k7qx")).toBe("K7QX");
    expect(extractPartyCode("k7 qx")).toBe("K7QX");
    expect(extractPartyCode("k7-qx")).toBe("K7QX");
  });

  it("extracts codes from /p/ paths and ?party= invite URLs", () => {
    expect(extractPartyCode("https://taxiworld.example/p/k7qx")).toBe("K7QX");
    expect(extractPartyCode("/p/K7QX/?ref=share")).toBe("K7QX");
    expect(extractPartyCode("https://poki.com/en/g/taxiworld?foo=1&party=k7qx#top")).toBe("K7QX");
  });

  it("returns null for lookalikes or junk URLs", () => {
    expect(extractPartyCode("https://poki.com/en/g/taxiworld?party=0ABC")).toBeNull();
    expect(extractPartyCode("hello world")).toBeNull();
  });
});

describe("hasLookalikeCodeChar", () => {
  it("flags 0, 1, I, L, and O regardless of case", () => {
    expect(hasLookalikeCodeChar("K7O2")).toBe(true);
    expect(hasLookalikeCodeChar("k7i2")).toBe(true);
    expect(hasLookalikeCodeChar("k7l2")).toBe(true);
    expect(hasLookalikeCodeChar("1234")).toBe(true);
    expect(hasLookalikeCodeChar("0234")).toBe(true);
    expect(hasLookalikeCodeChar("K7QX")).toBe(false);
  });
});

describe("DEFAULT_PARTY_SETTINGS", () => {
  it("defaults to 1 round with a 3-minute shared clock", () => {
    expect(DEFAULT_PARTY_SETTINGS).toEqual({
      rounds: 1,
      maps: [RANDOM_MAP],
      bots: "few",
      sharedClock: 180,
      locked: false,
      gps: true,
      mood: RANDOM_MOOD,
      liveEvents: true,
    });
  });
});

describe("partyBotTarget", () => {
  describe("with bots off", () => {
    it("wants no cabs", () => {
      expect(partyBotTarget("off", "london")).toBe(0);
    });
  });

  describe("with few bots", () => {
    it("fills a district to the few count", () => {
      expect(partyBotTarget("few", "london-soho")).toBe(PARTY.fewBotsCabs);
    });

    it("fills London to the same count", () => {
      expect(partyBotTarget("few", "london")).toBe(PARTY.fewBotsCabs);
    });
  });

  describe("with busy bots", () => {
    it("fills a district to its top", () => {
      expect(partyBotTarget("busy", "london-westminster")).toBe(8);
    });

    it("fills London to its top", () => {
      expect(partyBotTarget("busy", "london")).toBe(12);
    });
  });
});

describe("resolveRoundMap", () => {
  it("keeps a fixed choice", () => {
    expect(resolveRoundMap("london-soho", () => 0)).toBe("london-soho");
  });

  describe("with random", () => {
    it("picks the first map on 0", () => {
      expect(resolveRoundMap("random", () => 0)).toBe(CITIES[0]);
    });

    it("picks the last map just under 1", () => {
      expect(resolveRoundMap("random", () => 0.999)).toBe(CITIES.at(-1));
    });

    it("clamps a roll of 1 to the last map", () => {
      expect(resolveRoundMap("random", () => 1)).toBe(CITIES.at(-1));
    });

    it("can reach every map", () => {
      const rolls = CITIES.map((_, index) => (index + 0.5) / CITIES.length);
      expect(rolls.map((roll) => resolveRoundMap("random", () => roll))).toEqual([...CITIES]);
    });
  });
});
