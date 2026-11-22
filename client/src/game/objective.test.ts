import { describe, expect, it } from "vitest";
import { objective } from "./objective.ts";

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
        detail: "3 waiting nearby · follow the arrow",
      });
    });

    it("says when nobody is near", () => {
      const result = objective({ onShift: true, destination: undefined, waiting: 0 });
      expect(result.detail).toBe("Nobody waiting nearby");
    });
  });
});
