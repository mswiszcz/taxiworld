import { describe, expect, it } from "vitest";
import { reconnectDelay } from "./socket.ts";

describe("reconnectDelay", () => {
  it("doubles each attempt", () => {
    expect([0, 1, 2].map(reconnectDelay)).toEqual([500, 1000, 2000]);
  });

  describe("after many attempts", () => {
    it("caps the delay", () => {
      expect(reconnectDelay(20)).toBe(8000);
    });
  });
});
