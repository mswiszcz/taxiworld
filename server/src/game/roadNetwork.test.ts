import { describe, expect, it } from "vitest";
import type { BlockadeProp, Road, Vec2 } from "@taxiworld/shared";
import { RoadNetwork } from "./roadNetwork.ts";

function road(points: Vec2[]): Road {
  return { kind: "major", width: 12, bridge: false, points };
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
});
