import { TICK_RATE } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  EXTRAPOLATION_MS,
  InterpolationBuffer,
  MAX_EXTRAPOLATED_SPEED,
  TELEPORT_DISTANCE,
  type Pose,
} from "./interpolation.ts";

function pose(x: number, heading = 0): Pose {
  return { x, y: 0, z: 0, heading };
}

type TestFrame = [time: number, entities: [string, Pose][], tick?: number];

function bufferWith(...frames: TestFrame[]): InterpolationBuffer<string, Pose> {
  const buffer = new InterpolationBuffer<string, Pose>();
  for (const [time, entities, tick = (time * TICK_RATE) / 1000] of frames) {
    buffer.push(time, tick, entities);
  }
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
    const moving = () => bufferWith([0, [["a", pose(0, 0)]]], [100, [["a", pose(2, 0.2)]]]);

    it("extrapolates along its last motion", () => {
      expect(moving().sample(150).get("a")?.x).toBeCloseTo(3);
    });

    it("keeps turning at its last rate", () => {
      expect(moving().sample(150).get("a")?.heading).toBeCloseTo(0.3);
    });

    it("stops extrapolating at the cap", () => {
      const ahead = 100 + EXTRAPOLATION_MS;
      expect(moving().sample(500).get("a")?.x).toBeCloseTo(moving().sample(ahead).get("a")!.x);
    });

    it("holds a lone snapshot", () => {
      expect(
        bufferWith([0, [["a", pose(4)]]])
          .sample(500)
          .get("a")?.x,
      ).toBe(4);
    });

    it("uses server ticks, not arrival", () => {
      const burst = bufferWith(
        [0, [["a", pose(0)]], 10],
        [1, [["a", pose(0.7)]], 10 + TICK_RATE / 10],
      );
      expect(burst.sample(101).get("a")?.x).toBeCloseTo(0.7 + 0.7);
    });

    it("caps the extrapolated speed", () => {
      const fast = bufferWith([0, [["a", pose(0)]], 10], [1, [["a", pose(20)]], 11]);
      const cap = (MAX_EXTRAPOLATED_SPEED * EXTRAPOLATION_MS) / 1000;
      expect(fast.sample(101).get("a")?.x).toBeCloseTo(20 + cap);
    });

    it("holds a teleported pose", () => {
      const far = TELEPORT_DISTANCE + 1;
      const buffer = bufferWith([0, [["a", pose(0)]]], [100, [["a", pose(far)]]]);
      expect(buffer.sample(150).get("a")?.x).toBe(far);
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

    it("ignores a repeated tick", () => {
      const buffer = bufferWith([0, [["a", pose(0)]], 6], [100, [["a", pose(1)]], 6]);
      expect(buffer.sample(200).get("a")?.x).toBe(0);
    });
  });

  describe("without snapshots", () => {
    it("returns nothing", () => {
      expect(new InterpolationBuffer<string, Pose>().sample(0).size).toBe(0);
    });
  });

  describe("with tickAt", () => {
    it("interpolates, clamps, and extrapolates without mutating buffered frames", () => {
      const buffer = bufferWith([0, [["a", pose(0)]], 10], [100, [["a", pose(10)]], 13]);
      expect(buffer.tickAt(-50)).toBe(10);
      expect(buffer.tickAt(50)).toBeCloseTo(11.5);
      expect(buffer.tickAt(500)).toBeCloseTo(13 + (EXTRAPOLATION_MS / 1000) * TICK_RATE);
      expect(buffer.sample(50).get("a")?.x).toBeCloseTo(5);
    });
  });
});
