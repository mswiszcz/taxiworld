import { describe, expect, it } from "vitest";
import { riderArc, riderDoor, riderSide } from "./riderMotion.ts";

describe("rider motion", () => {
  const cab = { x: 10, y: 8, heading: Math.PI / 2 };

  it("uses the kerb-facing door on turns", () => {
    const side = riderSide(cab, [9, 8]);
    const [x, y] = riderDoor(cab, side);
    expect(x).toBeLessThan(cab.x);
    expect(y).toBeLessThan(cab.y);
    const [other] = riderDoor(cab, riderSide(cab, [11, 8]));
    expect(other).toBeGreaterThan(cab.x);
  });

  it("joins the ground to the door sill", () => {
    const kerb = [8, 8] as const;
    const door = [9, 7] as const;
    expect(riderArc(kerb, door, 0, 0.9, "board")).toEqual({ x: 8, y: 8, lift: 0 });
    const end = riderArc(kerb, door, 1, 0.9, "board");
    expect(end.x).toBe(9);
    expect(end.y).toBe(7);
    expect(end.lift).toBeGreaterThan(0);
    expect(riderArc(door, kerb, 0, 0.7, "alight").lift).toBeCloseTo(end.lift);
    expect(riderArc(door, kerb, 1, 0.7, "alight").lift).toBeCloseTo(0);
  });
});
