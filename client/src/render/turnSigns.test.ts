import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { Vector3 } from "three";
import { routeLevels, signGeometry, SIGN_THICKNESS, SIGN_WIDTH } from "./turnSigns.ts";

const BRIDGE = { from: 40, to: 80, deck: 8 };

function groundAt(x: number, _y: number, fromZ: number): number {
  const onSpan = x >= BRIDGE.from && x <= BRIDGE.to;
  return onSpan && fromZ >= BRIDGE.deck ? BRIDGE.deck : 0;
}

const road: Vec2[] = [
  [0, 0],
  [100, 0],
];

const deckRoute: Vec2[] = [
  [BRIDGE.from, 0],
  [100, 0],
];

describe("routeLevels", () => {
  it("stays on the road under a bridge", () => {
    const level = routeLevels(road, groundAt, 0);
    expect(level(60)).toBe(0);
  });

  it("stays on the deck when the route starts on it", () => {
    const level = routeLevels(deckRoute, groundAt, BRIDGE.deck);
    expect(level(20)).toBe(BRIDGE.deck);
  });

  it("drops back to the road past the deck", () => {
    const level = routeLevels(deckRoute, groundAt, BRIDGE.deck);
    expect(level(55)).toBe(0);
  });

  it("gives the start height on a one point route", () => {
    expect(routeLevels([[0, 0]], groundAt, 3)(10)).toBe(3);
  });
});

describe("signGeometry", () => {
  const geometry = signGeometry();
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new Vector3());

  it("is a slab with real thickness", () => {
    expect(size.z).toBeCloseTo(SIGN_THICKNESS);
    expect(size.x).toBeCloseTo(SIGN_WIDTH);
  });

  it("stays near sixty triangles", () => {
    const triangles = geometry.getAttribute("position").count / 3;
    expect(triangles).toBeGreaterThan(40);
    expect(triangles).toBeLessThanOrEqual(64);
  });
});
