import { RoadGraph, type Road, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { FARE_TIME, expectedDriveSeconds, fareTimeLimit, routeLength } from "./fareTime.ts";

function graphOf(...lines: Vec2[][]): RoadGraph {
  return new RoadGraph(
    lines.map((points): Road => ({ kind: "major", width: 10, bridge: false, points })),
  );
}

const START: Vec2 = [0, 0];
const END: Vec2 = [100, 0];

describe("fareTimeLimit", () => {
  describe("with a straight road", () => {
    it("is 10 % above the drive time", () => {
      const graph = graphOf([START, END]);

      expect(fareTimeLimit(graph, START, END)).toBeCloseTo(1.1 * expectedDriveSeconds(100));
    });

    it("grows in step with route length", () => {
      const short = fareTimeLimit(graphOf([START, END]), START, END);
      const long = fareTimeLimit(graphOf([START, [200, 0]]), START, [200, 0]);

      expect(long - short).toBeCloseTo(
        1.1 * (expectedDriveSeconds(200) - expectedDriveSeconds(100)),
      );
    });
  });

  describe("with any fare length", () => {
    it("never gives less than expected drive seconds", () => {
      for (const length of [150, 600, 2500]) {
        const end: Vec2 = [length, 0];
        const limit = fareTimeLimit(graphOf([START, end]), START, end);
        expect(limit).toBeGreaterThanOrEqual(
          length / FARE_TIME.cruiseSpeed + FARE_TIME.overheadSeconds,
        );
      }
    });
  });

  describe("with a detour road", () => {
    it("gives time for the whole detour", () => {
      const direct = fareTimeLimit(graphOf([START, END]), START, END);
      const detour = fareTimeLimit(graphOf([START, [0, 400], [100, 400], END]), START, END);
      const perMetre = fareTimeLimit(graphOf([START, [200, 0]]), START, [200, 0]) - direct;

      expect(detour - direct).toBeCloseTo(8 * perMetre);
    });
  });

  describe("without a road route", () => {
    it("stretches the straight line", () => {
      expect(routeLength(graphOf(), START, END)).toBeCloseTo(100 * FARE_TIME.detourFactor);
    });
  });

  describe("with a stop beside the road", () => {
    it("counts the gap to the road", () => {
      expect(routeLength(graphOf([START, END]), [0, 20], [100, -10])).toBeCloseTo(130);
    });
  });
});
