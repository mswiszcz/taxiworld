import { describe, expect, it } from "vitest";
import { isOffensiveName } from "./nameFilter.ts";
import { randomCabName, randomName, type Rand } from "./names.ts";

const STEPS = 200;

function scripted(fractions: number[]): Rand {
  let next = 0;
  return () => fractions[next++ % fractions.length]!;
}

function everyCombination(generate: (rand: Rand) => string): Set<string> {
  const names = new Set<string>();
  for (let first = 0; first < STEPS; first++) {
    for (let second = 0; second < STEPS; second++) {
      names.add(generate(scripted([(first + 0.5) / STEPS, (second + 0.5) / STEPS])));
    }
  }
  return names;
}

describe("isOffensiveName", () => {
  it("flags a listed word", () => {
    expect(isOffensiveName("fuck")).toBe(true);
    expect(isOffensiveName("wanker")).toBe(true);
  });

  it("ignores case", () => {
    expect(isOffensiveName("ShIt")).toBe(true);
    expect(isOffensiveName("BITCH")).toBe(true);
  });

  it("flags a word inside a longer name", () => {
    expect(isOffensiveName("xXfuckXx")).toBe(true);
    expect(isOffensiveName("TurboShitDriver")).toBe(true);
  });

  it("flags leetspeak", () => {
    expect(isOffensiveName("Sh1t")).toBe(true);
    expect(isOffensiveName("b1tch")).toBe(true);
    expect(isOffensiveName("wh0r3")).toBe(true);
    expect(isOffensiveName("4ssh0le")).toBe(true);
    expect(isOffensiveName("$1ut")).toBe(true);
    expect(isOffensiveName("@sshole")).toBe(true);
    expect(isOffensiveName("7w4t")).toBe(true);
    expect(isOffensiveName("Fu11Cunt")).toBe(true);
  });

  it("flags words split by separators", () => {
    expect(isOffensiveName("f_u_c_k")).toBe(true);
    expect(isOffensiveName("Big_s_h_i_t")).toBe(true);
  });

  it("flags stretched letters", () => {
    expect(isOffensiveName("fuuuuck")).toBe(true);
    expect(isOffensiveName("shiiiit")).toBe(true);
    expect(isOffensiveName("aaasss")).toBe(true);
  });

  describe("with words that hide in clean ones", () => {
    it("flags them standing alone", () => {
      expect(isOffensiveName("ass")).toBe(true);
      expect(isOffensiveName("Big_Ass")).toBe(true);
      expect(isOffensiveName("BigAss")).toBe(true);
      expect(isOffensiveName("Big_4SS")).toBe(true);
      expect(isOffensiveName("SwiftDicks")).toBe(true);
      expect(isOffensiveName("c0ck")).toBe(true);
    });

    it("keeps clean names that contain them", () => {
      for (const name of [
        "Cassie",
        "ClassAct",
        "GlassCab",
        "Essex_Cabbie",
        "Middlesex",
        "Hello_World",
        "Cockpit",
        "Hancock",
        "Dickens",
        "Cucumber",
        "Cumberland",
        "Titus",
        "Title_Run",
        "Saturday",
        "Japan",
        "Arsenal",
        "Scrapper",
        "Button",
        "Album",
        "Shuttlecock",
        "GoodDriver",
        "Cookie",
        "Assess",
        "Duchess",
        "Annals",
      ]) {
        expect(isOffensiveName(name), name).toBe(false);
      }
    });
  });

  it("keeps ordinary names", () => {
    for (const name of ["Night_Owl", "nana_pearl", "RustyCake_ZU9H", "cabbie", "Ruby_Okafor"]) {
      expect(isOffensiveName(name), name).toBe(false);
    }
  });

  it("keeps every generated cab name", () => {
    const names = everyCombination(randomCabName);
    expect(names.size).toBeGreaterThan(1000);
    expect([...names].filter(isOffensiveName)).toEqual([]);
  });

  it("keeps every generated driver name", () => {
    const names = everyCombination(randomName);
    expect(names.size).toBeGreaterThan(1000);
    expect([...names].filter(isOffensiveName)).toEqual([]);
  });
});
