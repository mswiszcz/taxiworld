import { describe, expect, it } from "vitest";
import { TEST_PERSONA } from "../../test/fixtures.ts";
import { routeRawGameplay } from "./rawMessages.ts";

describe("routeRawGameplay", () => {
  it("passes a gameplay message through", () => {
    expect(routeRawGameplay(JSON.stringify({ t: "startShift" }))).toEqual({
      message: { t: "startShift" },
    });
  });

  describe("with invalid input", () => {
    it.each([
      ["broken JSON", "{"],
      ["an unknown type", JSON.stringify({ t: "teleport" })],
      ["an empty string", ""],
      ["a bad input field", JSON.stringify({ t: "input", seq: -1 })],
    ])("refuses %s", (_label, raw) => {
      expect(routeRawGameplay(raw)).toEqual({ bad: "Message does not match the protocol" });
    });
  });

  describe("when already playing", () => {
    it("refuses a second hello", () => {
      const hello = {
        t: "hello",
        token: "t",
        city: "london",
        day: "2026-12-06",
        car: "hatch",
        persona: TEST_PERSONA,
      };
      expect(routeRawGameplay(JSON.stringify(hello))).toEqual({ bad: "Already joined" });
    });
  });

  describe("without a party", () => {
    it("refuses party messages", () => {
      expect(routeRawGameplay(JSON.stringify({ t: "startParty" }))).toEqual({
        bad: "Not in a party",
      });
    });
  });
});
