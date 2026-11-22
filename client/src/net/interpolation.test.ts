import { describe, expect, it } from "vitest";
import { InterpolationBuffer, TELEPORT_DISTANCE, type Pose } from "./interpolation.ts";

function pose(x: number, heading = 0): Pose {
  return { x, y: 0, z: 0, heading };
}

function bufferWith(...frames: [number, [string, Pose][]][]): InterpolationBuffer<string, Pose> {
  const buffer = new InterpolationBuffer<string, Pose>();
  for (const [time, entities] of frames) buffer.push(time, entities);
  return buffer;
}

describe("InterpolationBuffer", () => {
  describe("when between two snapshots", () => {
    it("interpolates position linearly", () => {
      const buffer = bufferWith([0, [["a", pose(0)]]], [100, [["a", pose(10)]]]);
      expect(buffer.sample(25).get("a")?.x).toBeCloseTo(2.5);
    });

    it("turns the short way across ±π", () => {
      const buffer = bufferWith(
        [0, [["a", pose(0, Math.PI - 0.1)]]],
        [100, [["a", pose(0, -Math.PI + 0.1)]]],
      );
      expect(Math.abs(buffer.sample(50).get("a")!.heading)).toBeCloseTo(Math.PI);
    });
  });

  describe("when before the first snapshot", () => {
    it("holds the first pose", () => {
      const buffer = bufferWith([100, [["a", pose(5)]]], [200, [["a", pose(10)]]]);
      expect(buffer.sample(0).get("a")?.x).toBe(5);
    });
  });

  describe("when after the last snapshot", () => {
    it("holds the last pose", () => {
      const buffer = bufferWith([0, [["a", pose(0)]]], [100, [["a", pose(10)]]]);
      expect(buffer.sample(500).get("a")?.x).toBe(10);
    });
  });

  describe("with gaps in entities", () => {
    const buffer = () =>
      bufferWith(
        [
          0,
          [
            ["gone", pose(0)],
            ["kept", pose(0)],
          ],
        ],
        [
          100,
          [
            ["new", pose(7)],
            ["kept", pose(4)],
          ],
        ],
      );

    it("drops entities that left", () => {
      expect(buffer().sample(50).has("gone")).toBe(false);
    });

    it("shows new entities at their pose", () => {
      expect(buffer().sample(50).get("new")?.x).toBe(7);
    });
  });

  describe("with a teleport", () => {
    it("jumps instead of sliding", () => {
      const far = TELEPORT_DISTANCE + 1;
      const buffer = bufferWith([0, [["a", pose(0)]]], [100, [["a", pose(far)]]]);
      expect(buffer.sample(10).get("a")?.x).toBe(far);
    });
  });

  describe("with an out-of-order snapshot", () => {
    it("ignores the older frame", () => {
      const buffer = bufferWith([100, [["a", pose(10)]]], [50, [["a", pose(99)]]]);
      expect(buffer.sample(200).get("a")?.x).toBe(10);
    });
  });

  describe("without snapshots", () => {
    it("returns nothing", () => {
      expect(new InterpolationBuffer<string, Pose>().sample(0).size).toBe(0);
    });
  });
});
