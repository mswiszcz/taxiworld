import { describe, expect, it } from "vitest";
import { LEAP_SECONDS, RECOVER_SECONDS } from "./crowdMood.ts";
import {
  GAIT_STRIDE,
  clipFrames,
  figureMotion,
  gaitFor,
  layoutClips,
  motionRows,
  protestMotion,
  strollMotion,
  type Motion,
} from "./crowdMotion.ts";

const TABLE = layoutClips([
  { name: "idle", frames: 12, seconds: 4 },
  { name: "walk", frames: 16, seconds: 1 },
  { name: "chat", frames: 24, seconds: 4.8 },
  { name: "hail", frames: 20, seconds: 1.6 },
  { name: "cheer", frames: 12, seconds: 1.05 },
  { name: "leap", frames: 10, seconds: 0.5 },
  { name: "recover", frames: 8, seconds: 0.6 },
  { name: "sit", frames: 2, seconds: 1 },
  { name: "stroll", frames: 16, seconds: 1.15 },
  { name: "brisk", frames: 16, seconds: 0.73 },
  { name: "run", frames: 16, seconds: 0.67 },
]);

function motion(over: Partial<Motion>): Motion {
  return { clip: "idle", phase: 0, other: "idle", otherPhase: 0, share: 0, ...over };
}

describe("layoutClips", () => {
  it("stacks the clips row after row", () => {
    expect(TABLE.clips.walk.start).toBe(12);
    expect(TABLE.clips.chat.start).toBe(28);
  });

  it("counts every row", () => {
    expect(TABLE.rows).toBe(152);
  });

  describe("without any clip", () => {
    it("keeps one rest row for all of them", () => {
      const table = layoutClips([]);
      expect(table.rows).toBe(1);
      expect(table.clips.cheer).toEqual({ start: 0, frames: 1, seconds: 1 });
    });
  });

  describe("without a clip the game plays", () => {
    it("stands it on the rest row", () => {
      const table = layoutClips([{ name: "walk", frames: 16, seconds: 1 }]);
      expect(table.clips.idle).toEqual({ start: 16, frames: 1, seconds: 1 });
      expect(table.rows).toBe(17);
    });
  });
});

describe("clipFrames", () => {
  describe("with a loop", () => {
    it("drops the closing key", () => {
      expect(clipFrames("walk", 17)).toBe(16);
    });
  });

  describe("with a one-shot", () => {
    it("keeps every key", () => {
      expect(clipFrames("leap", 10)).toBe(10);
    });
  });
});

describe("motionRows", () => {
  describe("with one clip", () => {
    it("mixes the two nearest frames", () => {
      const rows = motionRows(TABLE, motion({ clip: "walk", phase: 0.53125 }));
      expect(rows.a).toBe(12 + 8);
      expect(rows.b).toBe(12 + 9);
      expect(rows.mix).toBeCloseTo(0.5);
    });

    it("wraps a loop onto its first frame", () => {
      const rows = motionRows(TABLE, motion({ clip: "walk", phase: 2.96875 }));
      expect(rows.a).toBe(12 + 15);
      expect(rows.b).toBe(12);
      expect(rows.mix).toBeCloseTo(0.5);
    });

    it("wraps a loop played backwards", () => {
      expect(motionRows(TABLE, motion({ clip: "walk", phase: -0.0625 })).a).toBe(12 + 15);
    });

    it("holds a one-shot on its last frame", () => {
      const rows = motionRows(TABLE, motion({ clip: "leap", phase: 1.7 }));
      expect(rows.a).toBe(TABLE.clips.leap.start + 9);
      expect(rows.b).toBe(TABLE.clips.leap.start + 9);
    });

    it("holds a one-shot before its start", () => {
      expect(motionRows(TABLE, motion({ clip: "leap", phase: -1 })).a).toBe(TABLE.clips.leap.start);
    });

    it("spreads a one-shot over its frames", () => {
      const rows = motionRows(TABLE, motion({ clip: "leap", phase: 0.5 }));
      expect(rows.a).toBe(TABLE.clips.leap.start + 4);
      expect(rows.mix).toBeCloseTo(0.5);
    });
  });

  describe("with a second clip", () => {
    const blended = motion({
      clip: "walk",
      phase: 0.26,
      other: "idle",
      otherPhase: 0.5,
      share: 0.3,
    });

    it("takes the nearest frame of each", () => {
      const rows = motionRows(TABLE, blended);
      expect(rows.a).toBe(12 + 4);
      expect(rows.b).toBe(6);
    });

    it("mixes by the share of the second", () => {
      expect(motionRows(TABLE, blended).mix).toBeCloseTo(0.3);
    });

    it("rounds a loop's last frame up to its first", () => {
      const rows = motionRows(TABLE, { ...blended, phase: 0.99 });
      expect(rows.a).toBe(12);
    });
  });

  describe("with a single-row table", () => {
    it("stays on the rest row", () => {
      const rows = motionRows(layoutClips([]), motion({ clip: "hail", phase: 0.4 }));
      expect([rows.a, rows.b]).toEqual([0, 0]);
    });
  });
});

describe("figureMotion", () => {
  describe("when standing", () => {
    it("loops the mood over its own length", () => {
      const out = figureMotion(TABLE, "hail", 0.8, 0, 0);
      expect(out.clip).toBe("hail");
      expect(out.phase).toBeCloseTo(0.5);
      expect(out.share).toBe(0);
    });
  });

  describe("when diving from a car", () => {
    it("plays the leap while in the air", () => {
      const out = figureMotion(TABLE, "scatter", 9, LEAP_SECONDS / 2, 0);
      expect(out.clip).toBe("leap");
      expect(out.phase).toBeCloseTo(0.5);
    });

    it("gets up after landing", () => {
      const out = figureMotion(TABLE, "scatter", 9, LEAP_SECONDS + RECOVER_SECONDS / 4, 0);
      expect(out.clip).toBe("recover");
      expect(out.phase).toBeCloseTo(0.25);
    });
  });

  describe("when jumping into a cab", () => {
    it("spreads the leap over the jump", () => {
      const out = figureMotion(TABLE, "leap", 9, LEAP_SECONDS * 0.4, 0);
      expect(out.clip).toBe("leap");
      expect(out.phase).toBeCloseTo(0.4);
    });
  });

  describe("when walking back", () => {
    it("steps with the ground covered", () => {
      const out = figureMotion(TABLE, "walk", 9, 3, GAIT_STRIDE.walk * 2.25);
      expect(out.clip).toBe("walk");
      expect(out.phase).toBeCloseTo(2.25);
      expect(out.share).toBe(0);
    });

    it("eases out of the stand-up", () => {
      const out = figureMotion(TABLE, "walk", 9, 3, 0);
      expect(out.other).toBe("recover");
      expect(out.otherPhase).toBe(1);
      expect(out.share).toBe(1);
    });
  });
});

describe("gaitFor", () => {
  it.each([
    [0.8, "stroll"],
    [1.3, "walk"],
    [1.8, "brisk"],
    [2.4, "brisk"],
    [3.6, "run"],
  ] as const)("steps %f m/s as %s", (speed, gait) => {
    expect(gaitFor(speed)).toBe(gait);
  });
});

describe("strollMotion", () => {
  describe("when walking at full gait", () => {
    it("only walks", () => {
      const out = strollMotion(TABLE, "idle", 2, "walk", 3.5, 1);
      expect(out.clip).toBe("walk");
      expect(out.phase).toBeCloseTo(3.5);
      expect(out.share).toBe(0);
    });
  });

  describe("when running", () => {
    it("plays the run at its cycle", () => {
      const out = strollMotion(TABLE, "idle", 2, "run", 1.25, 1);
      expect(out.clip).toBe("run");
      expect(out.phase).toBeCloseTo(1.25);
    });
  });

  describe("when slowing to a stop", () => {
    it("shares the pose with the standing clip", () => {
      const out = strollMotion(TABLE, "chat", 2.4, "walk", 1, 0.25);
      expect(out.other).toBe("chat");
      expect(out.otherPhase).toBeCloseTo(0.5);
      expect(out.share).toBeCloseTo(0.75);
    });
  });

  describe("when standing", () => {
    it("only stands", () => {
      const out = strollMotion(TABLE, "chat", 2.4, "walk", 1, 0);
      expect(out.clip).toBe("chat");
      expect(out.phase).toBeCloseTo(0.5);
      expect(out.share).toBe(0);
    });
  });
});

describe("protestMotion", () => {
  const crowd = Array.from({ length: 60 }, (_, look) => protestMotion(look));

  it("holds one person in one pose", () => {
    expect(protestMotion(17)).toEqual(protestMotion(17));
  });

  it("raises the arms of a third", () => {
    expect(crowd.filter(({ clip }) => clip === "cheer")).toHaveLength(20);
  });

  it("has the others talking", () => {
    expect(crowd.filter(({ clip }) => clip === "chat")).toHaveLength(40);
  });

  it("catches neighbours at different moments", () => {
    const moments = new Set(crowd.map(({ phase }) => phase.toFixed(2)));
    expect(moments.size).toBeGreaterThan(30);
  });
});
