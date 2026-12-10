import { describe, expect, it } from "vitest";
import type { Landmark, Road, Vec2 } from "./city.ts";
import { CUSTOMERS } from "./constants.ts";
import {
  estimatedFinishSeconds,
  lastMinuteMaxRoute,
  pickFareDestination,
} from "./fareDestination.ts";
import { RoadGraph } from "./roadGraph.ts";

function road(points: Vec2[]): Road {
  return { kind: "major", width: 10, bridge: false, points };
}

function landmark(id: string, position: Vec2): Landmark {
  return { id, name: id, position };
}

describe("pickFareDestination", () => {
  it("chooses a forward-facing destination instead of turning around", () => {
    const graph = new RoadGraph([
      road([
        [-400, 0],
        [0, 0],
        [400, 0],
      ]),
    ]);
    const landmarks = [landmark("behind", [-250, 0]), landmark("ahead", [250, 0])];
    const dropoffs: Vec2[] = [
      [-250, 0],
      [250, 0],
    ];

    const choice = pickFareDestination({
      position: [0, 0],
      heading: 0,
      landmarks,
      dropoffs,
      graph,
      preferredIndex: 0,
      random: () => 0.25,
    });

    expect(choice?.index).toBe(1);
    expect(choice?.landmark.id).toBe("ahead");
  });

  it("rejects a destination whose straight line is slightly ahead when the road starts backwards", () => {
    const graph = new RoadGraph([
      road([
        [0, 0],
        [-200, 0],
        [-200, 120],
        [50, 120],
      ]),
      road([
        [0, 0],
        [250, 0],
      ]),
    ]);
    const landmarks = [landmark("backtrack", [50, 180]), landmark("straightAhead", [250, 0])];
    const dropoffs: Vec2[] = [
      [50, 180],
      [250, 0],
    ];

    const choice = pickFareDestination({
      position: [0, 0],
      heading: 0,
      landmarks,
      dropoffs,
      graph,
      preferredIndex: 0,
      random: () => 0.5,
    });

    expect(choice?.index).toBe(1);
    expect(choice?.landmark.id).toBe("straightAhead");
  });

  it("preserves preferredIndex when it is already forward and within budget", () => {
    const graph = new RoadGraph([
      road([
        [0, 0],
        [500, 0],
      ]),
    ]);
    const landmarks = [landmark("a", [220, 0]), landmark("b", [320, 0])];
    const dropoffs: Vec2[] = [
      [220, 0],
      [320, 0],
    ];

    const choice = pickFareDestination({
      position: [0, 0],
      heading: 0,
      landmarks,
      dropoffs,
      graph,
      preferredIndex: 1,
      random: () => 0,
    });

    expect(choice?.index).toBe(1);
  });

  it("picks the least-backward destination at a dead end when all destinations are behind", () => {
    const graph = new RoadGraph([
      road([
        [-400, 0],
        [0, 0],
      ]),
      road([
        [0, 0],
        [-120, 250],
      ]),
    ]);
    const landmarks = [landmark("behind", [-250, 0]), landmark("angled", [-120, 250])];
    const dropoffs: Vec2[] = [
      [-250, 0],
      [-120, 250],
    ];

    const choice = pickFareDestination({
      position: [0, 0],
      heading: 0,
      landmarks,
      dropoffs,
      graph,
      preferredIndex: 0,
      random: () => 0,
    });

    expect(choice?.index).toBe(1);
  });

  describe("last-minute finishable calculation", () => {
    it("computes finish time and max route without overtime buffer", () => {
      expect(estimatedFinishSeconds(220)).toBeCloseTo(
        220 / CUSTOMERS.lastMinuteCruiseSpeed + CUSTOMERS.lastMinuteOverheadSeconds,
      );
      expect(lastMinuteMaxRoute(10)).toBeCloseTo(176);
    });

    it("picks a finishable destination over a too-far destination", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [800, 0],
        ]),
      ]);
      const landmarks = [landmark("far", [600, 0]), landmark("finishable", [170, 0])];
      const dropoffs: Vec2[] = [
        [600, 0],
        [170, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredIndex: 0,
        timeLeft: 10,
        random: () => 0,
      });

      expect(choice?.index).toBe(1);
      expect(choice!.routeLength).toBeLessThanOrEqual(lastMinuteMaxRoute(10));
    });

    it("relaxes min distance down to 40 m when very little time remains", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [500, 0],
        ]),
      ]);
      const landmarks = [landmark("tooFar", [260, 0]), landmark("shortHop", [80, 0])];
      const dropoffs: Vec2[] = [
        [260, 0],
        [80, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredIndex: 0,
        timeLeft: 5,
        random: () => 0,
      });

      expect(choice?.index).toBe(1);
      expect(choice?.distance).toBe(80);
    });

    it("falls back to the closest landmark when all exceed the time budget", () => {
      const graph = new RoadGraph([
        road([
          [-500, 0],
          [0, 0],
          [500, 0],
        ]),
      ]);
      const landmarks = [landmark("farther", [400, 0]), landmark("closest", [220, 0])];
      const dropoffs: Vec2[] = [
        [400, 0],
        [220, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        timeLeft: 4,
        random: () => 0,
      });

      expect(choice?.index).toBe(1);
    });

    it("picks the longest finishable forward destination in the final 30 seconds, overriding preferredIndex", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [700, 0],
        ]),
      ]);
      const landmarks = [
        landmark("short", [180, 0]),
        landmark("medium", [340, 0]),
        landmark("longest", [490, 0]),
        landmark("tooFar", [650, 0]),
      ];
      const dropoffs: Vec2[] = [
        [180, 0],
        [340, 0],
        [490, 0],
        [650, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredIndex: 0,
        timeLeft: 25,
        random: () => 0,
      });

      expect(choice?.index).toBe(2);
      expect(choice!.routeLength).toBeLessThanOrEqual(lastMinuteMaxRoute(25));
    });

    it("picks a much longer backward destination in the final 30 seconds when forward leaves room for a second ride", () => {
      const graph = new RoadGraph([
        road([
          [-600, 0],
          [0, 0],
          [300, 0],
        ]),
      ]);
      const landmarks = [landmark("shortAhead", [160, 0]), landmark("longBehind", [-500, 0])];
      const dropoffs: Vec2[] = [
        [160, 0],
        [-500, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredIndex: 0,
        timeLeft: 25,
        random: () => 0,
      });

      expect(choice?.index).toBe(1);
    });

    it("keeps a forward destination in the final 30 seconds when it leaves <= pickupCutoffSeconds remaining", () => {
      const graph = new RoadGraph([
        road([
          [-600, 0],
          [0, 0],
          [500, 0],
        ]),
      ]);
      // timeLeft = 20 => maxRoute = 440. Forward = 340 => est finish = 340/22 + 2 = 17.45 s => 2.55 s left <= 3 s cutoff
      const landmarks = [
        landmark("forwardFull", [340, 0]),
        landmark("slightlyLongerBehind", [-430, 0]),
      ];
      const dropoffs: Vec2[] = [
        [340, 0],
        [-430, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        timeLeft: 20,
        random: () => 0,
      });

      expect(choice?.index).toBe(0);
    });

    it("still preserves preferredIndex between 30 and 60 seconds left when forward and within budget", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [800, 0],
        ]),
      ]);
      const landmarks = [landmark("shortPreferred", [200, 0]), landmark("longer", [500, 0])];
      const dropoffs: Vec2[] = [
        [200, 0],
        [500, 0],
      ];

      const choice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredIndex: 0,
        timeLeft: 45,
        random: () => 0,
      });

      expect(choice?.index).toBe(0);
    });
  });
});
