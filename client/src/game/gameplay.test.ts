import { describe, expect, it } from "vitest";
import { inGameplay, type GameplayFacts } from "./gameplay.ts";

const driving: GameplayFacts = {
  connection: "open",
  drivable: true,
  onShift: true,
  paused: false,
  covered: false,
  adBreak: false,
};

describe("inGameplay", () => {
  it("plays while driving a shift", () => {
    expect(inGameplay(driving)).toBe(true);
  });

  describe("without a drivable cab", () => {
    it("is not playing yet", () => {
      expect(inGameplay({ ...driving, drivable: false })).toBe(false);
    });
  });

  describe("when off shift", () => {
    it("is a break", () => {
      expect(inGameplay({ ...driving, onShift: false })).toBe(false);
    });
  });

  describe("with a modal open", () => {
    it("is a break", () => {
      expect(inGameplay({ ...driving, paused: true })).toBe(false);
    });
  });

  describe("with a party card up", () => {
    it("is a break", () => {
      expect(inGameplay({ ...driving, covered: true })).toBe(false);
    });
  });

  describe("during an ad break", () => {
    it("is a break", () => {
      expect(inGameplay({ ...driving, adBreak: true })).toBe(false);
    });
  });

  for (const connection of ["connecting", "reconnecting", "closed"] as const) {
    describe(`when ${connection}`, () => {
      it("is a break", () => {
        expect(inGameplay({ ...driving, connection })).toBe(false);
      });
    });
  }
});
