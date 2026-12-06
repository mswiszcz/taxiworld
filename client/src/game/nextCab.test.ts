import { describe, expect, it } from "vitest";
import { CARS } from "@taxiworld/shared";
import { nextCab, nextCabLine } from "./nextCab.ts";

describe("nextCab", () => {
  it("picks the cheapest cab not owned", () => {
    expect(nextCab(100, new Set())).toEqual({
      car: "float",
      name: CARS.float.name,
      price: CARS.float.price,
      short: CARS.float.price - 100,
    });
  });

  it("skips cabs already owned", () => {
    expect(nextCab(0, new Set(["float"]))?.car).toBe("tuktuk");
  });

  it("is short 0 at exactly the price", () => {
    expect(nextCab(CARS.float.price, new Set())?.short).toBe(0);
  });

  it("is short 0 above the price", () => {
    expect(nextCab(CARS.float.price + 50, new Set())?.short).toBe(0);
  });

  describe("with every cab owned", () => {
    it("returns null", () => {
      expect(nextCab(0, new Set(["bus", "float", "tuktuk", "icecream"]))).toBeNull();
    });
  });
});

describe("nextCabLine", () => {
  it("counts the coins still needed", () => {
    expect(nextCabLine(nextCab(100, new Set())!)).toBe(
      `${CARS.float.price - 100} Cab Coins to the ${CARS.float.name}`,
    );
  });

  it("cheers when it is affordable", () => {
    expect(nextCabLine(nextCab(CARS.float.price, new Set())!)).toBe(
      `You can afford the ${CARS.float.name}!`,
    );
  });
});
