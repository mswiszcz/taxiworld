import { describe, expect, it } from "vitest";
import { midgameDue } from "./midgame.ts";

describe("midgameDue", () => {
  describe("with breaks at shift end", () => {
    it("breaks when a shift ends", () => {
      expect(midgameDue("shiftEnd", "shiftEnd")).toBe(true);
    });

    it("breaks before party results", () => {
      expect(midgameDue("shiftEnd", "partyResults")).toBe(true);
    });

    it("never breaks on the next shift", () => {
      expect(midgameDue("shiftEnd", "nextShift")).toBe(false);
    });

    it("never breaks in a party interlude", () => {
      expect(midgameDue("shiftEnd", "partyInterlude")).toBe(false);
    });

    it("never breaks back in the party room", () => {
      expect(midgameDue("shiftEnd", "partyRoom")).toBe(false);
    });
  });

  describe("with breaks before the next shift", () => {
    it("breaks on the next shift", () => {
      expect(midgameDue("nextShift", "nextShift")).toBe(true);
    });

    it("breaks in a party interlude", () => {
      expect(midgameDue("nextShift", "partyInterlude")).toBe(true);
    });

    it("breaks back in the party room", () => {
      expect(midgameDue("nextShift", "partyRoom")).toBe(true);
    });

    it("never breaks when a shift ends", () => {
      expect(midgameDue("nextShift", "shiftEnd")).toBe(false);
    });

    it("never breaks before party results", () => {
      expect(midgameDue("nextShift", "partyResults")).toBe(false);
    });
  });
});
