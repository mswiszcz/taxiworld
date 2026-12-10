import { describe, expect, it } from "vitest";
import { DISMISS_SECONDS, LEAP_SECONDS, RECOVER_SECONDS } from "./crowdMood.ts";
import {
  CLIP_LOOPS,
  CLIP_STRIDE,
  DRUNK_SHARE,
  benchClap,
  ClipFades,
  FADE_SECONDS,
  figureMotion,
  gaitClip,
  gaitFor,
  layoutClips,
  motionRows,
  parkGaitClip,
  parkMotion,
  protestMotion,
  strollMotion,
  TURN_RATE,
  Turns,
  type Motion,
} from "./crowdMotion.ts";
import { CROWD_FIGURES } from "./models/library.ts";

const TABLE = layoutClips([
  { name: "idle_a", frames: 12, seconds: 4 },
  { name: "walk_a", frames: 16, seconds: 1 },
  { name: "chat_a", frames: 24, seconds: 4.8 },
  { name: "hail", frames: 20, seconds: 1.6 },
  { name: "cheer_a", frames: 12, seconds: 1.05 },
  { name: "leap", frames: 10, seconds: 0.5 },
  { name: "recover", frames: 8, seconds: 0.6 },
  { name: "sit", frames: 2, seconds: 1 },
  { name: "run_b", frames: 16, seconds: 0.67 },
  { name: "bench_a", frames: 30, seconds: 6 },
  { name: "bench_clap", frames: 27, seconds: 3 },
  { name: "floor_idle", frames: 54, seconds: 10 },
  { name: "situps", frames: 27, seconds: 2 },
  { name: "dance_twist", frames: 113, seconds: 9 },
]);
const MAN = { variant: CROWD_FIGURES.indexOf("ped_casual_man"), look: 0 };
const WOMAN = { variant: CROWD_FIGURES.indexOf("ped_casual_woman"), look: 0 };

function motion(over: Partial<Motion>): Motion {
  return { clip: "idle_a", phase: 0, other: "idle_a", otherPhase: 0, share: 0, ...over };
}

describe("layoutClips", () => {
  it("stacks the clips row after row", () => {
    expect(TABLE.clips.walk_a.start).toBe(12);
    expect(TABLE.clips.chat_a.start).toBe(28);
  });

  it("counts every row and one rest row for the clips it lacks", () => {
    expect(TABLE.rows).toBe(371 + 1);
  });

  describe("without any clip", () => {
    it("keeps one rest row for all of them", () => {
      const table = layoutClips([]);
      expect(table.rows).toBe(1);
      expect(table.clips.cheer_a).toEqual({ start: 0, frames: 1, seconds: 1 });
    });
  });

  describe("without a clip the game plays", () => {
    it("stands it on the rest row", () => {
      const table = layoutClips([{ name: "walk_a", frames: 16, seconds: 1 }]);
      expect(table.clips.idle_a).toEqual({ start: 16, frames: 1, seconds: 1 });
      expect(table.rows).toBe(17);
    });
  });
});

describe("motionRows", () => {
  describe("with one clip", () => {
    it("mixes the two nearest frames", () => {
      const rows = motionRows(TABLE, motion({ clip: "walk_a", phase: 0.53125 }));
      expect(rows.a).toBe(12 + 8);
      expect(rows.b).toBe(12 + 9);
      expect(rows.mix).toBeCloseTo(0.5);
      expect(rows.share).toBe(0);
    });

    it("wraps a loop onto its first frame", () => {
      const rows = motionRows(TABLE, motion({ clip: "walk_a", phase: 2.96875 }));
      expect(rows.a).toBe(12 + 15);
      expect(rows.b).toBe(12);
      expect(rows.mix).toBeCloseTo(0.5);
    });

    it("wraps a loop played backwards", () => {
      expect(motionRows(TABLE, motion({ clip: "walk_a", phase: -0.0625 })).a).toBe(12 + 15);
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
      clip: "walk_a",
      phase: 0.26,
      other: "idle_a",
      otherPhase: 0.5,
      share: 0.3,
    });

    it("mixes the two frames around the first", () => {
      const rows = motionRows(TABLE, blended);
      expect([rows.a, rows.b]).toEqual([12 + 4, 12 + 5]);
      expect(rows.mix).toBeCloseTo(0.16);
    });

    it("mixes the two frames around the second", () => {
      const rows = motionRows(TABLE, blended);
      expect([rows.otherA, rows.otherB]).toEqual([6, 7]);
      expect(rows.otherMix).toBeCloseTo(0);
    });

    it("shares by the weight of the second", () => {
      expect(motionRows(TABLE, blended).share).toBeCloseTo(0.3);
    });

    it("wraps the first loop onto its first frame", () => {
      const rows = motionRows(TABLE, { ...blended, phase: 0.99 });
      expect([rows.a, rows.b]).toEqual([12 + 15, 12]);
    });
  });

  describe("with the second clip at full weight", () => {
    it("plays the second alone", () => {
      const rows = motionRows(
        TABLE,
        motion({ clip: "walk_a", phase: 0.26, other: "idle_a", otherPhase: 0.5, share: 1 }),
      );
      expect([rows.a, rows.b, rows.share]).toEqual([6, 7, 0]);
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
      const out = figureMotion(TABLE, "hail", MAN, 0.8, 0, 0);
      expect(out.clip).toBe("hail");
      expect(out.phase).toBeCloseTo(0.5);
      expect(out.share).toBe(0);
    });

    it("keeps one idle per person", () => {
      const clips = [0, 1].map((look) => figureMotion(TABLE, "idle", { ...MAN, look }, 0, 0, 0));
      expect(clips.map(({ clip }) => clip)).toEqual(["idle_a", "idle_b"]);
    });

    it("spreads the cheers over the crowd", () => {
      const clips = [0, 1].map((look) => figureMotion(TABLE, "cheer", { ...MAN, look }, 0, 0, 0));
      expect(clips.map(({ clip }) => clip)).toEqual(["cheer_a", "cheer_b"]);
    });
  });

  describe("when diving from a car", () => {
    it("plays the leap while in the air", () => {
      const out = figureMotion(TABLE, "scatter", MAN, 9, LEAP_SECONDS / 2, 0);
      expect(out.clip).toBe("leap");
      expect(out.phase).toBeCloseTo(0.5);
    });

    it("gets up after landing", () => {
      const out = figureMotion(TABLE, "scatter", MAN, 9, LEAP_SECONDS + RECOVER_SECONDS / 4, 0);
      expect(out.clip).toBe("recover");
      expect(out.phase).toBeCloseTo(0.25);
    });

    describe("with a person who was walking", () => {
      const runner = { ...MAN, runner: true };

      it("jumps out of the run", () => {
        expect(figureMotion(TABLE, "scatter", runner, 9, 0.1, 0).clip).toBe("leap_run");
      });

      it("lands out of the run", () => {
        expect(figureMotion(TABLE, "scatter", runner, 9, LEAP_SECONDS + 0.1, 0).clip).toBe(
          "recover_run",
        );
      });
    });
  });

  describe("when waving the cab off", () => {
    it("spreads the gesture over its seconds", () => {
      const age = LEAP_SECONDS + RECOVER_SECONDS + DISMISS_SECONDS / 4;
      const out = figureMotion(TABLE, "dismiss", MAN, 9, age, 0);
      expect(out.clip).toBe("dismiss");
      expect(out.phase).toBeCloseTo(0.25);
    });
  });

  describe("when jumping into a cab", () => {
    it("spreads the leap over the jump", () => {
      const out = figureMotion(TABLE, "leap", MAN, 9, LEAP_SECONDS * 0.4, 0);
      expect(out.clip).toBe("leap");
      expect(out.phase).toBeCloseTo(0.4);
    });
  });

  describe("when walking back", () => {
    it("steps with the ground covered", () => {
      const out = figureMotion(TABLE, "walk", MAN, 9, 3, CLIP_STRIDE.walk_a * 2.25);
      expect(out.clip).toBe("walk_a");
      expect(out.phase).toBeCloseTo(2.25);
      expect(out.share).toBe(0);
    });

    it("steps a woman at her own stride", () => {
      const out = figureMotion(TABLE, "walk", WOMAN, 9, 3, CLIP_STRIDE.walk_f * 2);
      expect(out.clip).toBe("walk_f");
      expect(out.phase).toBeCloseTo(2);
    });

    it("eases out of the stand-up", () => {
      const out = figureMotion(TABLE, "walk", MAN, 9, 3, 0);
      expect(out.other).toBe("recover");
      expect(out.otherPhase).toBe(1);
      expect(out.share).toBe(1);
    });
  });
});

describe("gaitClip", () => {
  it("gives the men two walks", () => {
    expect([0, 1].map((look) => gaitClip("walk", { ...MAN, look }))).toEqual(["walk_a", "walk_b"]);
  });

  it("gives every woman figure the woman's walk", () => {
    const women = CROWD_FIGURES.flatMap((name, variant) =>
      name.endsWith("_woman") ? [gaitClip("stroll", { variant, look: 1 })] : [],
    );
    expect(new Set(women)).toEqual(new Set(["walk_f"]));
  });

  it("makes one walker in forty a drunk", () => {
    const walks = Array.from({ length: DRUNK_SHARE * 3 }, (_, look) =>
      gaitClip("walk", { ...WOMAN, look }),
    );
    expect(walks.filter((clip) => clip === "walk_drunk")).toHaveLength(3);
  });

  it("sobers a drunk up to run", () => {
    expect(gaitClip("run", { ...MAN, look: DRUNK_SHARE - 1 })).toBe("run_b");
  });

  it("splits the brisk between the jog and the slow run", () => {
    const clips = [0, 1].map((look) => gaitClip("brisk", { ...MAN, look }));
    expect(clips).toEqual(["jog", "run_a"]);
  });
});

describe("parkGaitClip", () => {
  it("jogs every park jogger", () => {
    expect(parkGaitClip({ ...MAN, look: 1, activity: "jog", gait: "brisk" })).toBe("jog");
  });

  it("walks a stroller as the street does", () => {
    expect(parkGaitClip({ ...WOMAN, activity: "stroll", gait: "stroll" })).toBe("walk_f");
  });
});

describe("parkMotion", () => {
  const at = (activity: Parameters<typeof parkMotion>[1]["activity"], look = 0) =>
    parkMotion(TABLE, { ...MAN, look, activity, gait: undefined, cycles: 1.5 }, 3);

  it.each([
    ["bench", 0, "bench_a"],
    ["bench", 2, "bench_laugh"],
    ["lawn", 0, "floor_idle"],
    ["lawn", 1, "floor_pose"],
    ["exercise", 0, "situps"],
    ["exercise", 1, "stretch"],
    ["dance", 0, "dance_twist"],
    ["dance", 1, "dance_break"],
    ["chat", 1, "chat_b"],
    ["play", 0, "cheer_a"],
    ["play", 1, "chat_b"],
    ["play", 2, "idle_a"],
  ] as const)("plays %s person %i as %s", (activity, look, clip) => {
    expect(at(activity, look).clip).toBe(clip);
  });

  it("loops a resting clip over its own length", () => {
    expect(at("bench").phase).toBeCloseTo(0.5);
  });

  it("steps a stroller by the cycles walked", () => {
    expect(at("stroll").phase).toBe(1.5);
  });
});

describe("benchClap", () => {
  it("claps seated, over the clip's length", () => {
    const out = benchClap(TABLE, 1.5);
    expect(out.clip).toBe("bench_clap");
    expect(out.phase).toBeCloseTo(0.5);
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
      const out = strollMotion(TABLE, "idle_a", 2, "walk_a", 3.5, 1);
      expect(out.clip).toBe("walk_a");
      expect(out.phase).toBeCloseTo(3.5);
      expect(out.share).toBe(0);
    });
  });

  describe("when running", () => {
    it("plays the run at its cycle", () => {
      const out = strollMotion(TABLE, "idle_a", 2, "run_b", 1.25, 1);
      expect(out.clip).toBe("run_b");
      expect(out.phase).toBeCloseTo(1.25);
    });
  });

  describe("when slowing to a stop", () => {
    it("shares the pose with the standing clip", () => {
      const out = strollMotion(TABLE, "chat_a", 2.4, "walk_a", 1, 0.25);
      expect(out.other).toBe("chat_a");
      expect(out.otherPhase).toBeCloseTo(0.5);
      expect(out.share).toBeCloseTo(0.75);
    });
  });

  describe("when standing", () => {
    it("only stands", () => {
      const out = strollMotion(TABLE, "chat_a", 2.4, "walk_a", 1, 0);
      expect(out.clip).toBe("chat_a");
      expect(out.phase).toBeCloseTo(0.5);
      expect(out.share).toBe(0);
    });
  });
});

describe("protestMotion", () => {
  const looks = Array.from({ length: 60 }, (_, look) => look);

  it("is deterministic for a given look and time", () => {
    expect(protestMotion(TABLE, 17, 3.5)).toEqual(protestMotion(TABLE, 17, 3.5));
  });

  it("advances phase as time progresses", () => {
    const t0 = protestMotion(TABLE, 17, 0);
    const t1 = protestMotion(TABLE, 17, 1.2);
    expect(t1.clip).toBe(t0.clip);
    expect(t1.phase).toBeGreaterThan(t0.phase);
  });

  it("mixes looping cheer, hail, and chat clips across empty-handed marchers", () => {
    const crowd = looks.map((look) => protestMotion(TABLE, look, 2.5));
    for (const { clip } of crowd) expect(CLIP_LOOPS[clip]).toBe(true);
    expect(crowd.some(({ clip }) => clip.startsWith("cheer_"))).toBe(true);
    expect(crowd.some(({ clip }) => clip === "hail")).toBe(true);
    expect(crowd.some(({ clip }) => clip.startsWith("chat_"))).toBe(true);
  });

  it("keeps placard holders in cheer_a", () => {
    for (const look of looks) {
      expect(protestMotion(TABLE, look, 1.5, true).clip).toBe("cheer_a");
    }
  });

  it("staggers initial phases and tempos across neighbours", () => {
    const atStart = new Set(looks.map((look) => protestMotion(TABLE, look, 0).phase.toFixed(2)));
    expect(atStart.size).toBeGreaterThan(30);
    const deltas = new Set(
      looks
        .filter((look) => protestMotion(TABLE, look, 0, true).clip === "cheer_a")
        .map((look) =>
          (
            protestMotion(TABLE, look, 1, true).phase - protestMotion(TABLE, look, 0, true).phase
          ).toFixed(4),
        ),
    );
    expect(deltas.size).toBeGreaterThan(1);
  });
});

describe("ClipFades", () => {
  const playing = (clip: Motion["clip"], phase: number) =>
    motion({ clip, phase, other: clip, otherPhase: phase });

  describe("when a person cuts to another clip", () => {
    const cut = () => {
      const fades = new ClipFades();
      fades.apply(7, playing("idle_a", 0.4), 10);
      return fades;
    };

    it("starts from the old clip, frozen where it was", () => {
      const out = cut().apply(7, playing("cheer_a", 0.1), 10.016);
      expect([out.clip, out.phase, out.other, out.otherPhase]).toEqual([
        "cheer_a",
        0.1,
        "idle_a",
        0.4,
      ]);
      expect(out.share).toBe(1);
    });

    it("is half way after half the fade", () => {
      const fades = cut();
      fades.apply(7, playing("cheer_a", 0.1), 10.016);
      const out = fades.apply(7, playing("cheer_a", 0.2), 10.016 + FADE_SECONDS / 2);
      expect(out.share).toBeCloseTo(0.5);
    });

    it("plays the new clip alone once the fade is over", () => {
      const fades = cut();
      fades.apply(7, playing("cheer_a", 0.1), 10.016);
      const out = fades.apply(7, playing("cheer_a", 0.6), 10.016 + FADE_SECONDS);
      expect([out.clip, out.other, out.share]).toEqual(["cheer_a", "cheer_a", 0]);
    });

    it("fades each person on their own", () => {
      const fades = cut();
      fades.apply(8, playing("cheer_a", 0), 10);
      fades.apply(7, playing("cheer_a", 0.1), 10.016);
      expect(fades.apply(8, playing("cheer_a", 0.1), 10.016).share).toBe(0);
    });
  });

  describe("when a person is first seen", () => {
    it("plays their clip at once", () => {
      expect(new ClipFades().apply(7, playing("cheer_a", 0.1), 10).share).toBe(0);
    });
  });

  describe("when the motion blends two clips itself", () => {
    it("leaves the blend alone as the lead changes", () => {
      const fades = new ClipFades();
      const blend = (share: number) =>
        motion({ clip: "walk_a", phase: 0.2, other: "idle_a", otherPhase: 0.3, share });
      fades.apply(7, blend(0.6), 10);
      const out = fades.apply(7, blend(0.4), 10.016);
      expect([out.clip, out.other, out.share]).toEqual(["walk_a", "idle_a", 0.4]);
    });
  });

  describe("when a person has been out of sight", () => {
    it("forgets them, so they return without a fade", () => {
      const fades = new ClipFades();
      fades.apply(7, playing("idle_a", 0.4), 10);
      fades.prune(12);
      expect(fades.apply(7, playing("cheer_a", 0.1), 12).share).toBe(0);
    });
  });
});

describe("Turns", () => {
  describe("when a person is first seen", () => {
    it("faces their way at once", () => {
      expect(new Turns().apply(7, 2, 10)).toBe(2);
    });
  });

  describe("when the way to face jumps", () => {
    const turning = () => {
      const turns = new Turns();
      turns.apply(7, 0, 10);
      return turns;
    };

    it("turns no faster than the turn rate", () => {
      expect(turning().apply(7, Math.PI, 10.1)).toBeCloseTo(TURN_RATE * 0.1);
    });

    it("arrives and stays", () => {
      const turns = turning();
      turns.apply(7, 1, 10.1);
      expect(turns.apply(7, 1, 11)).toBeCloseTo(1);
    });

    it("turns the short way round", () => {
      const turns = new Turns();
      turns.apply(7, 3, 10);
      expect(turns.apply(7, -3, 10.01)).toBeCloseTo(3 + TURN_RATE * 0.01);
    });

    it("turns each person on their own", () => {
      const turns = turning();
      expect(turns.apply(8, Math.PI, 10.1)).toBe(Math.PI);
    });
  });

  describe("when a person has been out of sight", () => {
    it("forgets them, so they return facing their way", () => {
      const turns = new Turns();
      turns.apply(7, 0, 10);
      turns.prune(12);
      expect(turns.apply(7, 2, 12)).toBe(2);
    });
  });
});
