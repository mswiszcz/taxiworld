import { describe, expect, it } from "vitest";
import { passportPage, stampLandmark, type StampKind } from "./passport.ts";

const PAGE = ["a", "b"];

type Entries = Array<[string, boolean]>;

describe("passportPage", () => {
  const landmarks = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

  it("when drop-off is null or undefined skips", () => {
    expect(passportPage(landmarks, [{}, null, undefined, {}])).toEqual(["a", "d"]);
  });

  it("when drop-offs present keeps order", () => {
    expect(passportPage(landmarks, [{}, {}, {}, {}])).toEqual(["a", "b", "c", "d"]);
  });

  it("when drop-offs are short drops the rest", () => {
    expect(passportPage(landmarks, [{}, {}])).toEqual(["a", "b"]);
  });
});

describe("stampLandmark", () => {
  it.each<[string, Entries, string, boolean, StampKind | null, number, Entries]>([
    ["when empty and a plain stamp", [], "a", false, "stamp", 10, [["a", false]]],
    ["when empty and a speedy drop", [], "a", true, "gold", 20, [["a", true]]],
    ["when stamped and a plain stamp repeats", [["a", false]], "a", false, null, 0, [["a", false]]],
    ["when stamped and a speedy drop", [["a", false]], "a", true, "gold", 10, [["a", true]]],
    ["when gold and a speedy drop repeats", [["a", true]], "a", true, null, 0, [["a", true]]],
    ["when stamped gold and a plain stamp", [["a", true]], "a", false, null, 0, [["a", true]]],
    [
      "when the other page stop is missing",
      [["a", false]],
      "b",
      false,
      "stamp",
      160,
      [
        ["a", false],
        ["b", false],
      ],
    ],
    [
      "when page turns gold on speedy drop",
      [["a", true]],
      "b",
      true,
      "gold",
      470,
      [
        ["a", true],
        ["b", true],
      ],
    ],
    [
      "when the other page stop is gold",
      [
        ["a", true],
        ["b", false],
      ],
      "b",
      true,
      "gold",
      310,
      [
        ["a", true],
        ["b", true],
      ],
    ],
    [
      "when the other page stop is not gold",
      [
        ["a", false],
        ["b", false],
      ],
      "b",
      true,
      "gold",
      10,
      [
        ["a", false],
        ["b", true],
      ],
    ],
    [
      "when an off-page stamp is held",
      [
        ["a", false],
        ["old", true],
      ],
      "b",
      false,
      "stamp",
      160,
      [
        ["a", false],
        ["b", false],
        ["old", true],
      ],
    ],
    ["when the landmark is off the page", [], "zzz", true, null, 0, []],
  ])("%s", (_name, before, landmark, speedy, stamp, coins, after) => {
    const passport = new Map(before);
    const result = stampLandmark(passport, PAGE, landmark, speedy);
    expect(result).toEqual({ stamp, coins });
    expect(new Map(passport)).toEqual(new Map(after));
  });
});
