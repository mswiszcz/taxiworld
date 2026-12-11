import { DRIFT_BOOST, type CarState } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import type { Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import type { CabFxInput } from "../render/vfx/cabFx.ts";
import type { Bump } from "../render/vfx/comicWords.ts";
import { CabFeel } from "./cabFeel.ts";
import { IMPACT_COOLDOWN } from "./impact.ts";
import type { LevelScene } from "./levelScene.ts";

const DT = 1 / 60;
const pose = { x: 0, y: 0, z: 0, heading: 0 } as Pose;
const CLEAR = { hitWall: false, splashed: false };
const WALL = { hitWall: true, splashed: false };
const SPLASH = { hitWall: false, splashed: true };

const cruising: CabFxInput = {
  speed: 20,
  topSpeed: 40,
  drifting: false,
  handbrake: false,
  throttle: 0,
  forwardSpeed: 20,
  airborne: false,
  airTime: 0,
  boosting: false,
  overdrive: false,
};

const car = (vx: number, vy = 0): Pick<CarState, "x" | "y" | "z" | "heading" | "vx" | "vy"> => ({
  ...pose,
  vx,
  vy,
});

const bump = (overrides: Partial<Bump> = {}): Bump => ({
  source: 7,
  own: true,
  seed: 1,
  x: 0,
  y: 2,
  z: 0,
  closing: 10,
  vx: 0,
  vy: 0,
  ...overrides,
});

function feelFor() {
  const kick = vi.fn();
  const jolt = vi.fn();
  const cue = vi.fn();
  const impact = vi.fn();
  const clash = vi.fn();
  const scrape = vi.fn();
  const driftBurst = vi.fn();
  const driftTurbo = vi.fn();
  const scene = {
    camera: { kick, jolt },
    effects: { teleported: vi.fn(), scrape, clash, splash: vi.fn(), driftBurst },
    words: { hit: vi.fn() },
    waterSurface: () => 0,
  } as unknown as LevelScene;
  const sound = { cue, impact, thud: vi.fn(), driftTurbo } as unknown as Sound;
  const music = { impact: vi.fn() };
  return {
    feel: new CabFeel(scene, sound, music),
    kick,
    jolt,
    cue,
    impact,
    clash,
    scrape,
    driftBurst,
    driftTurbo,
    music,
  };
}

describe("CabFeel boost onset", () => {
  describe("when a burn is held", () => {
    it("kicks and whooshes once", () => {
      const { feel, kick, cue } = feelFor();
      for (let frame = 0; frame < 180; frame++) {
        feel.update(pose, { ...cruising, boosting: true }, DT, 0, 0);
      }
      expect(kick).toHaveBeenCalledTimes(1);
      expect(cue).toHaveBeenCalledTimes(1);
      expect(cue).toHaveBeenCalledWith("whoosh");
    });
  });

  describe("when turbo starts without a burn", () => {
    it("kicks the camera on that frame", () => {
      const { feel, kick, cue } = feelFor();
      const fx = feel.update(pose, { ...cruising, overdrive: true }, DT, 0, 0);
      expect(fx.onset).toBe(true);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(cue).not.toHaveBeenCalled();
    });

    it("does not kick again while it lasts", () => {
      const { feel, kick } = feelFor();
      feel.update(pose, { ...cruising, overdrive: true }, DT, 0, 0);
      feel.update(pose, { ...cruising, overdrive: true }, DT, 0, 0);
      expect(kick).toHaveBeenCalledTimes(1);
    });
  });
});

describe("CabFeel wall hits", () => {
  describe("when the cab rams a wall", () => {
    it("clangs louder the harder it hits", () => {
      const soft = feelFor();
      soft.feel.step(CLEAR, 10, car(10), 0, 0);
      soft.feel.step(WALL, 10, car(-3), 0, 0);
      const hard = feelFor();
      hard.feel.step(CLEAR, 24, car(24), 0, 0);
      hard.feel.step(WALL, 24, car(-7), 0, 0);
      const strength = (spy: typeof soft.impact) => spy.mock.calls[0]![1] as number;
      expect(soft.impact).toHaveBeenCalledWith("wall", expect.any(Number));
      expect(strength(hard.impact)).toBeGreaterThan(strength(soft.impact));
    });

    it("lifts the music with the same strength", () => {
      const { feel, impact, music } = feelFor();
      feel.step(WALL, 20, car(-6), 0, 0);
      expect(music.impact).toHaveBeenCalledWith(impact.mock.calls[0]![1]);
    });

    it("rates a glancing touch below a head-on hit", () => {
      const glancing = feelFor();
      glancing.feel.step(CLEAR, 20, car(20, 2), 0, 0);
      glancing.feel.step(WALL, 20, car(20, -0.6), 0, 0);
      const headOn = feelFor();
      headOn.feel.step(CLEAR, 20, car(20), 0, 0);
      headOn.feel.step(WALL, 20, car(-6), 0, 0);
      expect(glancing.impact.mock.calls[0]![1]).toBeLessThan(headOn.impact.mock.calls[0]![1]);
    });

    it("jolts the camera off the wall", () => {
      const { feel, jolt, kick } = feelFor();
      feel.step(CLEAR, 20, car(0, 20), 0, 0);
      feel.step(WALL, 20, car(0, -6), 0, 0);
      const [x, y] = jolt.mock.calls[0] as [number, number];
      expect(x).toBeCloseTo(0);
      expect(y).toBeLessThan(0);
      expect(kick).toHaveBeenCalledWith(0, expect.any(Number));
    });

    it("jolts backwards on the very first step", () => {
      const { feel, jolt } = feelFor();
      feel.step(WALL, 20, car(-6), 0, 0);
      expect(jolt.mock.calls[0]![0]).toBeLessThan(0);
    });
  });

  describe("when the cab scrapes along a wall", () => {
    it("clangs once for the whole contact", () => {
      const { feel, impact } = feelFor();
      for (let tick = 0; tick < 30; tick++) feel.step(WALL, 20, car(18), tick / 30, 0);
      expect(impact).toHaveBeenCalledTimes(1);
    });

    it("sparks off the wall it hit", () => {
      const { feel, scrape } = feelFor();
      feel.step(CLEAR, 20, car(20), 0, 0);
      feel.step(WALL, 20, car(-6), 0.03, 0);
      const [, , away] = scrape.mock.calls[0]!;
      expect(away.x).toBeLessThan(0);
      expect(away.y).toBeCloseTo(0);
    });

    it("stays quiet on a quick second touch", () => {
      const { feel, impact, scrape } = feelFor();
      feel.step(WALL, 20, car(18), 0, 0);
      feel.step(CLEAR, 20, car(18), 0.03, 0);
      feel.step(WALL, 20, car(18), IMPACT_COOLDOWN / 2, 0);
      expect(scrape).toHaveBeenCalledTimes(2);
      expect(impact).toHaveBeenCalledTimes(1);
    });

    it("clangs again after the cooldown", () => {
      const { feel, impact } = feelFor();
      feel.step(WALL, 20, car(18), 0, 0);
      feel.step(CLEAR, 20, car(18), 0.03, 0);
      feel.step(WALL, 20, car(18), IMPACT_COOLDOWN, 0);
      expect(impact).toHaveBeenCalledTimes(2);
    });
  });

  describe("when the cab touches a wall slowly", () => {
    it("stays quiet and still", () => {
      const { feel, impact, jolt, kick } = feelFor();
      feel.step(CLEAR, 6.9, car(6.9), 0, 0);
      feel.step(WALL, 6.9, car(-2), 0, 0);
      expect(impact).not.toHaveBeenCalled();
      expect(jolt).not.toHaveBeenCalled();
      expect(kick).not.toHaveBeenCalled();
    });
  });
});

describe("CabFeel bumps", () => {
  describe("when another car hits the cab", () => {
    it("thumps, sparks and shoves the camera away", () => {
      const { feel, impact, clash, jolt } = feelFor();
      const hit = bump();
      feel.bump(hit, pose, 0);
      expect(impact).toHaveBeenCalledWith("bump", expect.any(Number));
      expect(clash).toHaveBeenCalledWith(hit, 10);
      const [x, y] = jolt.mock.calls[0] as [number, number];
      expect(x).toBeCloseTo(0);
      expect(y).toBeLessThan(0);
    });

    it("thumps louder at a higher closing speed", () => {
      const { feel, impact } = feelFor();
      feel.bump(bump({ closing: 4 }), pose, 0);
      feel.bump(bump({ closing: 16 }), pose, 1);
      expect(impact.mock.calls[0]![1]).toBeLessThan(impact.mock.calls[1]![1]);
    });
  });

  describe("when bumps pile up", () => {
    it("plays one for the pile", () => {
      const { feel, impact, clash, jolt } = feelFor();
      feel.bump(bump(), pose, 0);
      feel.bump(bump({ source: 9 }), pose, IMPACT_COOLDOWN / 2);
      expect(impact).toHaveBeenCalledTimes(1);
      expect(clash).toHaveBeenCalledTimes(1);
      expect(jolt).toHaveBeenCalledTimes(1);
    });

    it("stays quiet right after a wall hit", () => {
      const { feel, impact } = feelFor();
      feel.step(WALL, 20, car(-6), 0, 0);
      feel.bump(bump(), pose, IMPACT_COOLDOWN / 2);
      expect(impact).toHaveBeenCalledTimes(1);
    });
  });
});

describe("CabFeel splashes", () => {
  describe("when the cab drops into the water", () => {
    it("splashes once however long it sinks", () => {
      const { feel, impact } = feelFor();
      feel.step(SPLASH, 12, car(12), 0, 0);
      feel.step(SPLASH, 12, car(12), 0.03, 0);
      expect(impact).toHaveBeenCalledTimes(1);
      expect(impact).toHaveBeenCalledWith("splash", expect.any(Number));
    });

    it("lifts the music once", () => {
      const { feel, impact, music } = feelFor();
      feel.step(SPLASH, 12, car(12), 0, 0);
      feel.step(SPLASH, 12, car(12), 0.03, 0);
      expect(music.impact).toHaveBeenCalledTimes(1);
      expect(music.impact).toHaveBeenCalledWith(impact.mock.calls[0]![1]);
    });

    it("splashes right after a wall hit", () => {
      const { feel, impact } = feelFor();
      feel.step(WALL, 20, car(-6), 0, 0);
      feel.step(SPLASH, 6, car(-6), 0.03, 0);
      expect(impact).toHaveBeenLastCalledWith("splash", expect.any(Number));
    });

    it("splashes even at a standstill", () => {
      const { feel, impact } = feelFor();
      feel.step(SPLASH, 0, car(0), 0, 0);
      expect(impact.mock.calls[0]![1]).toBeGreaterThan(0);
    });
  });
});

describe("CabFeel drift mini-turbo", () => {
  it("fires audio and burst on tier 1 without camera kick", () => {
    const { feel, kick, driftBurst, driftTurbo } = feelFor();
    feel.step({ ...CLEAR, driftBoost: 1 }, 20, car(24), 0, 0);
    expect(driftTurbo).toHaveBeenCalledWith(1);
    expect(driftBurst).toHaveBeenCalledWith(expect.objectContaining({ x: 0, y: 0 }), 1);
    expect(kick).not.toHaveBeenCalled();
  });

  it("adds a camera kick on tier 2", () => {
    const { feel, kick, driftBurst, driftTurbo } = feelFor();
    feel.step({ ...CLEAR, driftBoost: 2 }, 20, car(27), 0, 0);
    expect(driftTurbo).toHaveBeenCalledWith(2);
    expect(driftBurst).toHaveBeenCalledWith(expect.objectContaining({ x: 0, y: 0 }), 2);
    expect(kick).toHaveBeenCalledTimes(1);
  });
});

describe("CabFeel ground dust", () => {
  function feelOnGround(onGround: boolean) {
    const scene = {
      camera: { kick: vi.fn(), jolt: vi.fn() },
      effects: {
        teleported: vi.fn(),
        scrape: vi.fn(),
        clash: vi.fn(),
        splash: vi.fn(),
        driftBurst: vi.fn(),
      },
      words: { hit: vi.fn() },
      waterSurface: () => 0,
      cityView: { onOpenGround: () => onGround },
    } as unknown as LevelScene;
    const sound = {
      cue: vi.fn(),
      impact: vi.fn(),
      thud: vi.fn(),
      driftTurbo: vi.fn(),
    } as unknown as Sound;
    const music = { impact: vi.fn() };
    return new CabFeel(scene, sound, music);
  }

  const skidding: CabFxInput = { ...cruising, speed: 25, drifting: true };

  it("throws dust when the city view puts the cab on open ground", () => {
    expect(feelOnGround(true).update(pose, skidding, DT, 0, 0).dustRate).toBeGreaterThan(0);
  });

  it("throws no dust on a street or pavement", () => {
    expect(feelOnGround(false).update(pose, skidding, DT, 0, 0).dustRate).toBe(0);
  });

  it("keeps an explicit surface over the city view", () => {
    const input: CabFxInput = { ...skidding, onGround: false };
    expect(feelOnGround(true).update(pose, input, DT, 0, 0).dustRate).toBe(0);
  });
});

describe("CabFeel closeShave and hitstop", () => {
  it("triggers closeShave VFX without camera kick, jolt, or body punch", () => {
    const closeShave = vi.fn();
    const kick = vi.fn();
    const jolt = vi.fn();
    const punch = vi.fn();
    const scene = {
      camera: { kick, jolt },
      effects: {
        teleported: vi.fn(),
        scrape: vi.fn(),
        clash: vi.fn(),
        splash: vi.fn(),
        driftBurst: vi.fn(),
        closeShave,
      },
      words: { hit: vi.fn() },
      waterSurface: () => 0,
      reducedMotion: false,
    } as unknown as LevelScene;
    const closeShaveSound = vi.fn();
    const feel = new CabFeel(
      scene,
      {
        cue: vi.fn(),
        impact: vi.fn(),
        thud: vi.fn(),
        driftTurbo: vi.fn(),
        closeShave: closeShaveSound,
      } as unknown as Sound,
      { impact: vi.fn() },
    );
    feel.onPunch = punch;

    const grazed = { x: 0, y: 2, z: 0 };
    feel.closeShave(pose, grazed, 1);
    expect(closeShave).toHaveBeenCalledWith(pose, grazed);
    expect(closeShaveSound).toHaveBeenCalledWith(expect.objectContaining({ gain: 1 }));
    expect(kick).not.toHaveBeenCalled();
    expect(jolt).not.toHaveBeenCalled();
    expect(punch).not.toHaveBeenCalled();
  });

  it("fires driftTier on tier-up and nitroEmpty on a fresh empty-tank boost tap", () => {
    const driftTier = vi.fn();
    const nitroEmpty = vi.fn();
    const scene = {
      camera: { kick: vi.fn(), jolt: vi.fn() },
      effects: {
        teleported: vi.fn(),
        scrape: vi.fn(),
        clash: vi.fn(),
        splash: vi.fn(),
        driftBurst: vi.fn(),
      },
      words: { hit: vi.fn() },
      waterSurface: () => 0,
      reducedMotion: false,
    } as unknown as LevelScene;
    const feel = new CabFeel(
      scene,
      {
        cue: vi.fn(),
        impact: vi.fn(),
        thud: vi.fn(),
        driftTurbo: vi.fn(),
        driftTier,
        nitroEmpty,
      } as unknown as Sound,
      { impact: vi.fn() },
    );

    feel.update(
      pose,
      { ...cruising, drifting: true, driftCharge: DRIFT_BOOST.tier1Seconds },
      DT,
      1,
      0,
    );
    feel.update(
      pose,
      { ...cruising, drifting: true, driftCharge: DRIFT_BOOST.tier2Seconds },
      DT,
      1.02,
      0,
    );
    expect(driftTier).toHaveBeenNthCalledWith(1, 1);
    expect(driftTier).toHaveBeenNthCalledWith(2, 2);

    feel.update(pose, { ...cruising, boosting: false, boostHeld: true }, DT, 2, 0);
    feel.update(pose, { ...cruising, boosting: false, boostHeld: true }, DT, 2.02, 0);
    expect(nitroEmpty).toHaveBeenCalledTimes(1);
  });

  it("suppresses boost-onset camera kick after closeShave or mid-hold nitro refill", () => {
    const { feel, kick } = feelFor();
    const punch = vi.fn();
    feel.onPunch = punch;

    feel.closeShave(pose, { x: 0, y: 2, z: 0 }, 1);
    feel.update(pose, { ...cruising, boosting: true, boostHeld: true }, DT, 1.1, 0);
    expect(kick).not.toHaveBeenCalled();
    expect(punch).not.toHaveBeenCalled();

    // Holding boost through empty tank into a refill without a fare also stays smooth
    for (let i = 0; i < 30; i++) {
      feel.update(pose, { ...cruising, boosting: false, boostHeld: true }, DT, 2 + i * DT, 0);
    }
    feel.update(pose, { ...cruising, boosting: true, boostHeld: true }, DT, 3, 0);
    expect(kick).not.toHaveBeenCalled();

    // Releasing boost and pressing fresh after afterglow still kicks normally
    for (let i = 0; i < 30; i++) {
      feel.update(pose, { ...cruising, boosting: false, boostHeld: false }, DT, 4 + i * DT, 0);
    }
    feel.update(pose, { ...cruising, boosting: true, boostHeld: true }, DT, 5, 0);
    expect(kick).toHaveBeenCalledTimes(1);

    // Turbo Tea onset right after a close shave still kicks
    feel.closeShave(pose, { x: 0, y: 2, z: 0 }, 6);
    feel.update(pose, { ...cruising, overdrive: true }, DT, 6.1, 0);
    expect(kick).toHaveBeenCalledTimes(2);
  });

  it("holds pose during heavy impact hitstop then resumes, and skips under reducedMotion", () => {
    const make = (reducedMotion: boolean) => {
      const punch = vi.fn();
      const scene = {
        camera: { kick: vi.fn(), jolt: vi.fn() },
        effects: {
          teleported: vi.fn(),
          scrape: vi.fn(),
          clash: vi.fn(),
          splash: vi.fn(),
          driftBurst: vi.fn(),
        },
        words: { hit: vi.fn() },
        waterSurface: () => 0,
        reducedMotion,
      } as unknown as LevelScene;
      const feel = new CabFeel(
        scene,
        { cue: vi.fn(), impact: vi.fn(), thud: vi.fn(), driftTurbo: vi.fn() } as unknown as Sound,
        { impact: vi.fn() },
      );
      feel.onPunch = punch;
      return { feel, punch };
    };

    const active = make(false);
    const first = active.feel.placePose(pose, DT);
    expect(first.pose).toEqual(pose);
    active.feel.bump(bump({ closing: 18 }), pose, 1);
    expect(active.punch).toHaveBeenCalledWith("impact", 1);

    const moved = { ...pose, x: 5 };
    const frozen = active.feel.placePose(moved, 0.016);
    expect(frozen.dt).toBe(0);
    expect(frozen.pose).toEqual(pose);

    const resumed = active.feel.placePose(moved, 0.05);
    expect(resumed.dt).toBe(0.05);
    expect(resumed.pose).toEqual(moved);

    const calm = make(true);
    calm.feel.placePose(pose, DT);
    calm.feel.bump(bump({ closing: 18 }), pose, 1);
    expect(calm.punch).not.toHaveBeenCalled();
    expect(calm.feel.placePose(moved, 0.016).dt).toBe(0.016);
  });
});
