import type { Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { BotRoute } from "./botRoute.ts";

const corner: Vec2[] = [
  [0, 0],
  [100, 0],
  [100, 100],
];
const flatOut = () => 10;

describe("BotRoute", () => {
  it("measures what is left of the route", () => {
    const route = new BotRoute(corner);
    route.follow(40, 3);
    expect(route.remaining).toBeCloseTo(160);
    expect(route.offset).toBeCloseTo(3);
  });

  it("aims along the route past a corner", () => {
    const route = new BotRoute(corner);
    route.follow(95, 0);
    expect(route.pointAhead(10)).toEqual([100, 5]);
  });

  it("aims at the end when little is left", () => {
    const route = new BotRoute([
      [0, 0],
      [10, 0],
    ]);
    route.follow(4, 0);
    expect(route.pointAhead(10)).toEqual([10, 0]);
  });

  describe("with a cab knocked back", () => {
    it("keeps its progress", () => {
      const route = new BotRoute(corner);
      route.follow(60, 0);
      route.follow(30, 0);
      expect(route.remaining).toBeCloseTo(140);
    });
  });

  describe("with a later stretch closer than the next 20 m", () => {
    it("does not skip ahead", () => {
      const route = new BotRoute(corner);
      route.follow(60, 50);
      expect(route.remaining).toBeCloseTo(140);
    });
  });

  describe("with a cab far from the route", () => {
    it("reports the distance", () => {
      const route = new BotRoute(corner);
      route.follow(0, 40);
      expect(route.offset).toBeCloseTo(40);
    });
  });

  describe("with a corner ahead", () => {
    it("allows the speed it can brake from", () => {
      const route = new BotRoute(corner);
      route.follow(50, 0);
      expect(route.speedLimit(18, flatOut)).toBeCloseTo(Math.sqrt(10 ** 2 + 2 * 18 * 50));
    });

    it("asks the corner speed for its turn", () => {
      const turns: number[] = [];
      new BotRoute(corner).speedLimit(18, (turn) => turns.push(turn));
      expect(turns).toEqual([Math.PI / 2]);
    });
  });

  describe("with the corner behind", () => {
    it("has no limit", () => {
      const route = new BotRoute(corner);
      route.follow(95, 0);
      route.follow(100, 20);
      expect(route.speedLimit(18, flatOut)).toBe(Infinity);
    });
  });

  describe("with a gentle bend", () => {
    it("has no limit", () => {
      const route = new BotRoute([
        [0, 0],
        [100, 0],
        [200, 10],
      ]);
      expect(route.speedLimit(18, flatOut)).toBe(Infinity);
    });
  });

  describe("with a single repeated point", () => {
    it("stays at that point", () => {
      const route = new BotRoute([
        [5, 5],
        [5, 5],
      ]);
      route.follow(8, 9);
      expect([route.remaining, route.offset, route.pointAhead(10)]).toEqual([0, 5, [5, 5]]);
    });
  });
});
