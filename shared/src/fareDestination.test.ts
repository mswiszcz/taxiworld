import { describe, expect, it } from "vitest";
import type { Landmark, Road, Vec2 } from "./city.ts";
import { CUSTOMERS } from "./constants.ts";
import { realSecondsRemaining } from "./countdown.ts";
import {
  estimatedFinishSeconds,
  lastMinuteCruiseSpeed,
  lastMinuteMaxRoute,
  pickFareDestination,
} from "./fareDestination.ts";
import { RoadGraph } from "./roadGraph.ts";
import { CARS } from "./roster.ts";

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
    it("computes finish time and max route using real stretched countdown seconds and car speed", () => {
      expect(estimatedFinishSeconds(300)).toBeCloseTo(
        300 / CUSTOMERS.lastMinuteCruiseSpeed + CUSTOMERS.lastMinuteOverheadSeconds,
      );
      expect(lastMinuteMaxRoute(10)).toBeCloseTo(
        (realSecondsRemaining(10) - CUSTOMERS.lastMinuteOverheadSeconds) *
          CUSTOMERS.lastMinuteCruiseSpeed,
      );
      expect(lastMinuteCruiseSpeed(CARS.limo.maxSpeed)).toBeGreaterThan(
        lastMinuteCruiseSpeed(CARS.float.maxSpeed),
      );
      expect(lastMinuteMaxRoute(25, CARS.limo.maxSpeed)).toBeGreaterThan(
        lastMinuteMaxRoute(25, CARS.float.maxSpeed),
      );
    });

    it("picks a finishable >= 200 m destination over a too-far destination", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [800, 0],
        ]),
      ]);
      const landmarks = [landmark("far", [600, 0]), landmark("finishable", [260, 0])];
      const dropoffs: Vec2[] = [
        [600, 0],
        [260, 0],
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
      expect(choice!.distance).toBeGreaterThanOrEqual(CUSTOMERS.minFareDistance);
      expect(choice!.routeLength).toBeLessThanOrEqual(lastMinuteMaxRoute(10));
    });

    it("never picks a fare shorter than 200 m even when very little time remains", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [500, 0],
        ]),
      ]);
      const landmarks = [
        landmark("tooShort", [120, 0]),
        landmark("validFloor", [220, 0]),
        landmark("farther", [400, 0]),
      ];
      const dropoffs: Vec2[] = [
        [120, 0],
        [220, 0],
        [400, 0],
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
      expect(choice?.distance).toBe(220);
    });

    it("falls back to the closest landmark >= 200 m when all exceed the time budget", () => {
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

    it("picks the longest finishable forward destination in the final 30 seconds to barely fit", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [1100, 0],
        ]),
      ]);
      // timeLeft = 25 => real = 27 s, drive = 25 s => maxRoute = 750 m
      const landmarks = [
        landmark("short", [220, 0]),
        landmark("medium", [460, 0]),
        landmark("barelyFits", [720, 0]),
        landmark("tooFar", [860, 0]),
      ];
      const dropoffs: Vec2[] = [
        [220, 0],
        [460, 0],
        [720, 0],
        [860, 0],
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

    it("scales the final-30s barely-fit route to the car's top speed", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [1200, 0],
        ]),
      ]);
      // At timeLeft = 25 (27 s real, 25 s drive):
      // float maxSpeed 41.4 => ~27.32 m/s => maxRoute ~683 m
      // limo  maxSpeed 56.4 => ~37.22 m/s => maxRoute ~930 m
      const landmarks = [landmark("forFloat", [650, 0]), landmark("forLimo", [890, 0])];
      const dropoffs: Vec2[] = [
        [650, 0],
        [890, 0],
      ];

      const floatChoice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        timeLeft: 25,
        carMaxSpeed: CARS.float.maxSpeed,
        random: () => 0,
      });
      const limoChoice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        timeLeft: 25,
        carMaxSpeed: CARS.limo.maxSpeed,
        random: () => 0,
      });

      expect(floatChoice?.index).toBe(0);
      expect(limoChoice?.index).toBe(1);
    });

    it("picks a much longer backward destination in the final 30 seconds when forward leaves room for a second ride", () => {
      const graph = new RoadGraph([
        road([
          [-800, 0],
          [0, 0],
          [400, 0],
        ]),
      ]);
      const landmarks = [landmark("shortAhead", [240, 0]), landmark("longBehind", [-700, 0])];
      const dropoffs: Vec2[] = [
        [240, 0],
        [-700, 0],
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
          [-700, 0],
          [0, 0],
          [700, 0],
        ]),
      ]);
      // timeLeft = 20 => real = 22 s, maxRoute = 600 m. Forward = 530 => est finish = 530/30 + 2 = 19.67 s => 2.33 s left <= 3 s cutoff
      const landmarks = [
        landmark("forwardFull", [530, 0]),
        landmark("slightlyLongerBehind", [-590, 0]),
      ];
      const dropoffs: Vec2[] = [
        [530, 0],
        [-590, 0],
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
          [1200, 0],
        ]),
      ]);
      const landmarks = [landmark("shortPreferred", [240, 0]), landmark("longer", [700, 0])];
      const dropoffs: Vec2[] = [
        [240, 0],
        [700, 0],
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

  describe("preferredDestinations gravity", () => {
    it("prefers a listed destination when valid and falls back if none fit constraints", () => {
      const graph = new RoadGraph([
        road([
          [0, 0],
          [1200, 0],
        ]),
      ]);
      const landmarks = [
        landmark("near", [220, 0]),
        landmark("corridorHub", [600, 0]),
        landmark("tooFar", [1050, 0]),
      ];
      const dropoffs: Vec2[] = [
        [220, 0],
        [600, 0],
        [1050, 0],
      ];

      const corridorChoice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredDestinations: [1],
        preferredGravity: 1,
        random: () => 0,
      });
      expect(corridorChoice?.index).toBe(1);

      // In last-minute mode when preferred destination exceeds maxRoute, falls back to fitting landmark
      const fallbackChoice = pickFareDestination({
        position: [0, 0],
        heading: 0,
        landmarks,
        dropoffs,
        graph,
        preferredDestinations: [2],
        preferredGravity: 1,
        timeLeft: 18,
        random: () => 0,
      });
      expect(fallbackChoice?.index).toBe(0);
    });
  });
});
