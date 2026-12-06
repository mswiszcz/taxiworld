import { describe, expect, it } from "vitest";
import { PASSENGER_KINDS, PASSENGERS, pickPassenger, type PassengerKind } from "./passengers.ts";

describe("pickPassenger", () => {
  it.each<[number, PassengerKind]>([
    [0, "regular"],
    [0.4399, "regular"],
    [0.44, "impatient"],
    [0.5599, "impatient"],
    [0.56, "thrill"],
    [0.68, "nervous"],
    [0.78, "group"],
    [0.86, "tourist"],
    [0.94, "vip"],
    [0.9999, "vip"],
  ])("when the roll is %s picks %s", (roll, kind) => {
    expect(pickPassenger(roll)).toBe(kind);
  });

  it.each([1, -0.1, Number.NaN])("when the roll is %s falls back to regular", (roll) => {
    expect(pickPassenger(roll)).toBe("regular");
  });

  it("when rolls are evenly spread picks each kind in proportion to its share", () => {
    const counts = new Map<PassengerKind, number>();
    for (let i = 0; i < 10_000; i++) {
      const kind = pickPassenger(i / 10_000);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    for (const kind of PASSENGER_KINDS) {
      expect(counts.get(kind)).toBe(PASSENGERS[kind].share * 100);
    }
  });
});
