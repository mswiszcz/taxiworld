import { describe, expect, it } from "vitest";
import { hudMode, PARTY_GET_READY, PARTY_TIME_UP } from "./partyHud.ts";

const facts = { party: true, covered: false, onShift: true, pastGo: true };

describe("hudMode", () => {
  it("shows everything while driving", () => {
    expect(hudMode(facts)).toEqual({ onShift: true, guides: true, objective: undefined });
  });

  describe("with a party card up", () => {
    it("hides guides and says time's up", () => {
      expect(hudMode({ ...facts, covered: true })).toEqual({
        onShift: false,
        guides: false,
        objective: PARTY_TIME_UP,
      });
    });

    it("says time's up even before GO", () => {
      expect(hudMode({ ...facts, covered: true, pastGo: false }).objective).toBe(PARTY_TIME_UP);
    });
  });

  describe("without a shift in a party", () => {
    it("gets ready before GO", () => {
      expect(hudMode({ ...facts, onShift: false, pastGo: false }).objective).toBe(PARTY_GET_READY);
    });

    it("says time's up after GO", () => {
      expect(hudMode({ ...facts, onShift: false }).objective).toBe(PARTY_TIME_UP);
    });
  });

  describe("without a party", () => {
    it("leaves the public HUD alone", () => {
      expect(hudMode({ ...facts, party: false, onShift: false })).toEqual({
        onShift: false,
        guides: true,
        objective: undefined,
      });
    });
  });
});
