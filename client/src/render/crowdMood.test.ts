import { describe, expect, it } from "vitest";
import {
  CHEER_RADIUS,
  Reactions,
  SCATTER_SECONDS,
  WAVE_RADIUS,
  figurePose,
  moodFor,
} from "./crowdMood.ts";

const parked = { x: 0, y: 0, vx: 0, vy: 0 };
const speeding = { x: 0, y: 0, vx: 20, vy: 0 };

describe("moodFor", () => {
  describe("with a parked cab", () => {
    it("waves when the cab is close", () => {
      expect(moodFor(WAVE_RADIUS - 1, 0, parked, false)).toBe("wave");
    });

    it("idles when the cab is far", () => {
      expect(moodFor(WAVE_RADIUS + 1, 0, parked, false)).toBe("idle");
    });
  });

  describe("when the crowd is cheering", () => {
    it("cheers inside the cheer radius", () => {
      expect(moodFor(CHEER_RADIUS - 1, 0, parked, true)).toBe("cheer");
    });

    it("ignores cheering far away", () => {
      expect(moodFor(CHEER_RADIUS + 1, 0, parked, true)).toBe("idle");
    });
  });

  describe("with a cab speeding at someone", () => {
    it("scatters people in its path", () => {
      expect(moodFor(10, 1, speeding, false)).toBe("scatter");
    });

    it("leaves people beside the path", () => {
      expect(moodFor(10, 6, speeding, false)).toBe("wave");
    });

    it("leaves people behind the cab", () => {
      expect(moodFor(-5, 0, speeding, false)).toBe("wave");
    });
  });

  describe("with a slow cab", () => {
    it("does not scatter anyone", () => {
      expect(moodFor(3, 0, { ...parked, vx: 3 }, false)).toBe("wave");
    });
  });
});

describe("Reactions", () => {
  describe("when a cab charges", () => {
    it("dodges away from its path", () => {
      const reactions = new Reactions();
      expect(reactions.react(1, 10, 1, speeding, 0, false).mood).toBe("scatter");
      expect(reactions.react(1, 10, 1, speeding, 0.5, false).dy).toBeGreaterThan(0);
    });

    it("keeps scattering after the cab stops", () => {
      const reactions = new Reactions();
      reactions.react(1, 10, 1, speeding, 0, false);
      expect(reactions.react(1, 10, 1, parked, 1, false).mood).toBe("scatter");
    });

    it("calms down once the dodge ends", () => {
      const reactions = new Reactions();
      reactions.react(1, 10, 1, speeding, 0, false);
      const calm = reactions.react(1, 10, 1, parked, SCATTER_SECONDS, false);
      expect(calm).toEqual({ mood: "wave", age: 0, dx: 0, dy: 0 });
    });
  });

  describe("without a threat", () => {
    it("stands still", () => {
      const reaction = new Reactions().react(1, 10, 1, parked, 0, false);
      expect([reaction.dx, reaction.dy]).toEqual([0, 0]);
    });
  });
});

describe("figurePose", () => {
  describe("when waving", () => {
    it("keeps both arms below the shoulder", () => {
      for (let time = 0; time < 2; time += 0.05) {
        const pose = figurePose("wave", time, 0);
        expect(Math.max(pose.armLeft, pose.armRight)).toBeLessThan(Math.PI / 2);
      }
    });
  });

  describe("when hailing", () => {
    it("raises an arm overhead", () => {
      expect(figurePose("hail", 0, 0).armRight).toBeGreaterThan(Math.PI / 2);
    });
  });
});
