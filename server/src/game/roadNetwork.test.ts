import { describe, expect, it } from "vitest";
import type { BlockadeProp, Road, Vec2 } from "@taxiworld/shared";
import { RoadNetwork } from "./roadNetwork.ts";

function road(points: Vec2[], oneway = false): Road {
  return { kind: "major", width: 12, bridge: false, points, ...(oneway ? { oneway: true } : {}) };
}

const BLOCKADE: BlockadeProp = {
  kind: "blockade",
  position: [150, 0],
  heading: Math.PI,
  width: 15,
};

describe("RoadNetwork", () => {
  describe("with a blockade across a lane", () => {
    it("ends the lane before it", () => {
      const network = new RoadNetwork(
        [
          road([
            [0, 0],
            [144, 0],
            [156, 0],
            [160, 0],
          ]),
        ],
        [BLOCKADE],
      );
      expect(network.lanes.map((lane) => lane.points)).toEqual([
        [
          [0, 0],
          [144, 0],
        ],
      ]);
    });

    it("keeps a long piece beyond it", () => {
      const network = new RoadNetwork(
        [
          road([
            [0, 0],
            [144, 0],
            [156, 0],
            [300, 0],
          ]),
        ],
        [BLOCKADE],
      );
      expect(network.lanes).toHaveLength(2);
    });
  });

  describe("without blockades", () => {
    it("keeps short lanes whole", () => {
      const network = new RoadNetwork([
        road([
          [0, 0],
          [10, 0],
        ]),
      ]);
      expect(network.lanes).toHaveLength(1);
    });
  });

  describe("with a one-way road", () => {
    const network = new RoadNetwork([
      road(
        [
          [0, 0],
          [100, 0],
        ],
        true,
      ),
      road([
        [200, 0],
        [100, 0],
      ]),
      road([
        [100, 0],
        [100, 100],
      ]),
    ]);

    it("is entered only at its start", () => {
      expect(network.exitsFrom(1, "end")).toEqual([{ lane: 2, forward: true }]);
    });

    it("leads on from its end", () => {
      expect(network.exitsFrom(0, "end")).toContainEqual({ lane: 1, forward: false });
    });
  });
});
