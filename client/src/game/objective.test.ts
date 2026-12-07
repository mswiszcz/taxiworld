import { describe, expect, it } from "vitest";
import { dropoffLabel, dropoffPlate, objective, pickupPlate } from "./objective.ts";

describe("dropoffLabel", () => {
  describe("without metres", () => {
    it("shows the kicker alone", () => {
      expect(dropoffLabel("Big Ben", undefined)).toEqual({ kicker: "DROP-OFF", title: "BIG BEN" });
    });
  });

  describe("with metres", () => {
    it("shows the rounded distance in the kicker", () => {
      expect(dropoffLabel("Big Ben", 350).kicker).toBe("DROP-OFF · 350 M");
    });

    it("keeps the distance in metres under 100", () => {
      expect(dropoffLabel("Big Ben", 42).kicker).toBe("DROP-OFF · 42 M");
    });

    it("clamps a negative distance to zero", () => {
      expect(dropoffLabel("Big Ben", -3).kicker).toBe("DROP-OFF · 0 M");
    });
  });

  describe("with a lower-case name", () => {
    it("upper-cases the title", () => {
      expect(dropoffLabel("euston station", 10).title).toBe("EUSTON STATION");
    });
  });
});

describe("objective", () => {
  describe("when off shift", () => {
    it("asks for a new shift", () => {
      expect(objective({ onShift: false, destination: "Big Ben", waiting: 3 }).kind).toBe(
        "offShift",
      );
    });
  });

  describe("with a fare aboard", () => {
    it("names the destination", () => {
      expect(objective({ onShift: true, destination: "Big Ben", waiting: 0 })).toMatchObject({
        kind: "deliver",
        title: "Take your fare to Big Ben",
      });
    });
  });

  describe("without a fare", () => {
    it("counts customers waiting nearby", () => {
      expect(objective({ onShift: true, destination: undefined, waiting: 3 })).toEqual({
        kind: "find",
        title: "Find a fare",
        detail: "3 waiting nearby · see the minimap",
      });
    });

    it("says when nobody is near", () => {
      const result = objective({ onShift: true, destination: undefined, waiting: 0 });
      expect(result.detail).toBe("Nobody waiting nearby");
    });
  });
});

describe("pickupPlate", () => {
  it("names the fare and where it goes", () => {
    expect(pickupPlate(12.5, "Big Ben", "")).toEqual({
      kind: "pickup",
      title: "PICK UP!",
      line: "+£12.50",
      detail: "to Big Ben",
      note: undefined,
    });
  });

  describe("with a passenger pitch", () => {
    it("carries the pitch as a note", () => {
      expect(pickupPlate(12, "Big Ben", "Tips doubled").note).toBe("Tips doubled");
    });
  });
});

describe("dropoffPlate", () => {
  it("shows what the fare paid", () => {
    expect(dropoffPlate(31)).toEqual({
      kind: "dropoff",
      title: "DROP-OFF!",
      line: "+£31.00",
      detail: undefined,
      note: undefined,
    });
  });
});
