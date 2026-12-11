import { describe, expect, it } from "vitest";
import { TEST_PERSONA } from "../../test/fixtures.ts";
import { routeRawGameplay } from "./rawMessages.ts";

describe("routeRawGameplay", () => {
  it("passes a gameplay message through", () => {
    expect(routeRawGameplay(JSON.stringify({ t: "startShift" }))).toEqual({
      message: { t: "startShift" },
    });
  });

  it("fast-paths valid input messages and strips extra fields", () => {
    expect(
      routeRawGameplay(
        JSON.stringify({
          t: "input",
          seq: 42,
          throttle: 1,
          steer: -0.5,
          handbrake: false,
          nitro: true,
          extra: "ignored",
        }),
      ),
    ).toEqual({
      message: { t: "input", seq: 42, throttle: 1, steer: -0.5, handbrake: false, nitro: true },
    });
  });

  it("preserves optional viewTick when valid", () => {
    expect(
      routeRawGameplay(
        JSON.stringify({
          t: "input",
          seq: 7,
          throttle: 1,
          steer: 0,
          handbrake: false,
          nitro: true,
          viewTick: 12.34,
        }),
      ),
    ).toEqual({
      message: {
        t: "input",
        seq: 7,
        throttle: 1,
        steer: 0,
        handbrake: false,
        nitro: true,
        viewTick: 12.34,
      },
    });
  });

  describe("with invalid input", () => {
    it.each([
      ["broken JSON", "{"],
      ["an unknown type", JSON.stringify({ t: "teleport" })],
      ["an empty string", ""],
      ["a bad input field", JSON.stringify({ t: "input", seq: -1 })],
      [
        "a non-integer seq",
        JSON.stringify({
          t: "input",
          seq: 1.5,
          throttle: 0,
          steer: 0,
          handbrake: false,
          nitro: false,
        }),
      ],
      [
        "out-of-range throttle",
        JSON.stringify({
          t: "input",
          seq: 1,
          throttle: 1.5,
          steer: 0,
          handbrake: false,
          nitro: false,
        }),
      ],
      [
        "missing nitro boolean",
        JSON.stringify({ t: "input", seq: 1, throttle: 0, steer: 0, handbrake: false }),
      ],
      [
        "a negative viewTick",
        JSON.stringify({
          t: "input",
          seq: 1,
          throttle: 0,
          steer: 0,
          handbrake: false,
          nitro: false,
          viewTick: -1,
        }),
      ],
      [
        "a non-numeric viewTick",
        JSON.stringify({
          t: "input",
          seq: 1,
          throttle: 0,
          steer: 0,
          handbrake: false,
          nitro: false,
          viewTick: "bad",
        }),
      ],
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
