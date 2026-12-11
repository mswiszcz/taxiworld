import { describe, expect, it } from "vitest";
import { CabFxTracker, type CabFxInput } from "./cabFx.ts";

const cruising: CabFxInput = {
  speed: 10,
  topSpeed: 40,
  drifting: false,
  handbrake: false,
  throttle: 0,
  forwardSpeed: 10,
  airborne: false,
  airTime: 0,
  boosting: false,
  overdrive: false,
};

const DT = 1 / 60;

describe("CabFxTracker", () => {
  describe("when cruising", () => {
    it("emits no smoke, trail or lines", () => {
      const fx = new CabFxTracker().update(cruising, DT);
      expect(fx).toMatchObject({
        smokeRate: 0,
        skidding: false,
        marking: false,
        trailReach: 0,
        speedLines: 0,
      });
    });
  });

  describe("when drifting fast", () => {
    it("smokes and leaves skid marks", () => {
      const fx = new CabFxTracker().update({ ...cruising, speed: 25, drifting: true }, DT);
      expect(fx.skidding).toBe(true);
      expect(fx.marking).toBe(true);
      expect(fx.smokeRate).toBeGreaterThan(0);
    });

    it("smokes harder at higher speed", () => {
      const tracker = new CabFxTracker();
      const slow = tracker.update({ ...cruising, speed: 12, handbrake: true }, DT);
      const fast = tracker.update({ ...cruising, speed: 36, handbrake: true }, DT);
      expect(fast.smokeRate).toBeGreaterThan(slow.smokeRate);
    });
  });

  describe("when sliding above spark speed", () => {
    it("throws sparks, more the faster it goes", () => {
      const tracker = new CabFxTracker();
      const slow = tracker.update({ ...cruising, speed: 16, drifting: true }, DT);
      const fast = tracker.update({ ...cruising, speed: 36, drifting: true }, DT);
      expect(slow.sparkRate).toBeGreaterThan(0);
      expect(fast.sparkRate).toBeGreaterThan(slow.sparkRate);
    });
  });

  describe("when sliding below spark speed", () => {
    it("throws no sparks", () => {
      const fx = new CabFxTracker().update({ ...cruising, speed: 12, drifting: true }, DT);
      expect(fx.skidding).toBe(true);
      expect(fx.sparkRate).toBe(0);
    });
  });

  describe("when airborne and sliding", () => {
    it("throws no sparks", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 30, drifting: true, airborne: true },
        DT,
      );
      expect(fx.sparkRate).toBe(0);
    });
  });

  describe("when handbraking at a crawl", () => {
    it("does not skid", () => {
      const fx = new CabFxTracker().update({ ...cruising, speed: 3, handbrake: true }, DT);
      expect(fx.skidding).toBe(false);
      expect(fx.marking).toBe(false);
    });
  });

  describe("when braking hard", () => {
    it("marks the road without smoke or sparks", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 25, forwardSpeed: 25, throttle: -1 },
        DT,
      );
      expect(fx.marking).toBe(true);
      expect(fx.skidding).toBe(false);
      expect(fx.smokeRate).toBe(0);
      expect(fx.sparkRate).toBe(0);
    });

    it("leaves no marks when braking gently", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 25, forwardSpeed: 25, throttle: -0.3 },
        DT,
      );
      expect(fx.marking).toBe(false);
    });

    it("leaves no marks when braking slowly", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 6, forwardSpeed: 6, throttle: -1 },
        DT,
      );
      expect(fx.marking).toBe(false);
    });

    it("leaves no marks while reversing", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 5, forwardSpeed: -5, throttle: -1 },
        DT,
      );
      expect(fx.marking).toBe(false);
    });

    it("leaves no marks in the air", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 25, forwardSpeed: 25, throttle: -1, airborne: true },
        DT,
      );
      expect(fx.marking).toBe(false);
    });
  });

  describe("when starting off", () => {
    it("marks a full-throttle launch", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 2, forwardSpeed: 2, throttle: 1 },
        DT,
      );
      expect(fx.marking).toBe(true);
      expect(fx.skidding).toBe(false);
      expect(fx.smokeRate).toBe(0);
    });

    it("marks a nitro launch", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 2, forwardSpeed: 2, throttle: 0.2, boosting: true },
        DT,
      );
      expect(fx.marking).toBe(true);
    });

    it("leaves no marks on a gentle pull-away", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 2, forwardSpeed: 2, throttle: 0.5 },
        DT,
      );
      expect(fx.marking).toBe(false);
    });

    it("stops marking once up to speed", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 20, forwardSpeed: 20, throttle: 1 },
        DT,
      );
      expect(fx.marking).toBe(false);
    });

    it("leaves no marks launching in the air", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 2, forwardSpeed: 2, throttle: 1, airborne: true },
        DT,
      );
      expect(fx.marking).toBe(false);
    });
  });

  describe("when airborne", () => {
    it("does not skid", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 30, drifting: true, airborne: true },
        DT,
      );
      expect(fx.skidding).toBe(false);
    });
  });

  describe("when landing", () => {
    it("reports the air time after a big jump", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, airborne: true, airTime: 1.2 }, DT);
      expect(tracker.update(cruising, DT).landedAfter).toBe(1.2);
    });

    it("ignores a tiny bump", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, airborne: true, airTime: 0.1 }, DT);
      expect(tracker.update(cruising, DT).landedAfter).toBe(0);
    });

    it("reports a landing only once", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, airborne: true, airTime: 1 }, DT);
      tracker.update(cruising, DT);
      expect(tracker.update(cruising, DT).landedAfter).toBe(0);
    });
  });

  describe("when burning nitro for 3 s", () => {
    const burn = () => {
      const tracker = new CabFxTracker();
      const frames = Array.from({ length: 180 }, () =>
        tracker.update({ ...cruising, boosting: true }, DT),
      );
      return { tracker, frames };
    };

    it("boosts on every update", () => {
      expect(burn().frames.every((fx) => fx.boost)).toBe(true);
    });

    it("ignites once", () => {
      const { frames } = burn();
      expect(frames.filter((fx) => fx.ignited)).toHaveLength(1);
      expect(frames.filter((fx) => fx.onset)).toHaveLength(1);
    });

    it("keeps the full trail and lines", () => {
      const last = burn().frames.at(-1)!;
      expect(last.trailReach).toBe(10);
      expect(last.speedLines).toBeCloseTo(0.7);
    });
  });

  describe("when the burn is released", () => {
    const release = () => {
      const tracker = new CabFxTracker();
      for (let frame = 0; frame < 60; frame++) tracker.update({ ...cruising, boosting: true }, DT);
      return Array.from({ length: 30 }, () => tracker.update(cruising, DT));
    };

    it("stops boosting at once", () => {
      expect(release()[0]!.boost).toBe(false);
    });

    it("eases the trail and lines out", () => {
      const after = release();
      expect(after[0]!.trailReach).toBeGreaterThan(0);
      expect(after[0]!.speedLines).toBeGreaterThan(0);
      expect(after.at(-1)).toMatchObject({ trailReach: 0, speedLines: 0 });
    });

    it("ignites again on the next burn", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, boosting: true }, DT);
      for (let frame = 0; frame < 30; frame++) tracker.update(cruising, DT);
      expect(tracker.update({ ...cruising, boosting: true }, DT).ignited).toBe(true);
    });
  });

  describe("when a burn drops for a moment and resumes", () => {
    const run = (tracker: CabFxTracker, boosting: boolean, seconds: number) =>
      Array.from({ length: Math.round(seconds / DT) }, () =>
        tracker.update({ ...cruising, boosting }, DT),
      );

    it("ignites once when it resumes within the afterglow", () => {
      const tracker = new CabFxTracker();
      const frames = [
        ...run(tracker, true, 1),
        ...run(tracker, false, 0.1),
        ...run(tracker, true, 1),
      ];
      expect(frames.filter((fx) => fx.ignited)).toHaveLength(1);
      expect(frames.filter((fx) => fx.onset)).toHaveLength(1);
    });

    it("ignites again when it resumes after the afterglow has faded", () => {
      const tracker = new CabFxTracker();
      const frames = [
        ...run(tracker, true, 1),
        ...run(tracker, false, 0.5),
        ...run(tracker, true, 1),
      ];
      expect(frames.filter((fx) => fx.ignited)).toHaveLength(2);
    });
  });

  describe("with Turbo Tea", () => {
    it("runs full trail, lines and boost", () => {
      const fx = new CabFxTracker().update({ ...cruising, overdrive: true }, DT);
      expect(fx).toMatchObject({ boost: true, trailReach: 10, speedLines: 1 });
    });
  });

  describe("when near top speed", () => {
    it("adds a short trail and speed lines", () => {
      const fx = new CabFxTracker().update({ ...cruising, speed: 40 }, DT);
      expect(fx.trailReach).toBe(5);
      expect(fx.speedLines).toBeGreaterThan(0);
    });
  });

  describe("when airborne", () => {
    it("earns a trail after 0.35 s in the air and tracks airTime", () => {
      const tracker = new CabFxTracker();
      const air = { ...cruising, airborne: true };
      expect(tracker.update({ ...air, airTime: 0.3 }, DT)).toMatchObject({
        trailReach: 0,
        airborne: true,
        airTime: 0.3,
      });
      expect(tracker.update({ ...air, airTime: 0.4 }, DT)).toMatchObject({
        trailReach: 10,
        airTime: 0.4,
      });
      expect(tracker.update(cruising, DT).airTime).toBe(0);
    });
  });

  describe("when boost starts", () => {
    it("flags the onset on that frame only", () => {
      const tracker = new CabFxTracker();
      expect(tracker.update({ ...cruising, overdrive: true }, DT).onset).toBe(true);
      expect(tracker.update({ ...cruising, overdrive: true }, DT).onset).toBe(false);
    });

    it("flags an ignition as an onset", () => {
      const fx = new CabFxTracker().update({ ...cruising, boosting: true }, DT);
      expect(fx).toMatchObject({ ignited: true, boost: true, onset: true });
    });

    it("flags an ignition during turbo", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, overdrive: true }, DT);
      expect(tracker.update({ ...cruising, overdrive: true, boosting: true }, DT).onset).toBe(true);
    });

    it("flags nothing while cruising", () => {
      expect(new CabFxTracker().update(cruising, DT).onset).toBe(false);
    });
  });

  describe("when turbo starts during a burn", () => {
    it("flags an onset for the turbo", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, boosting: true }, DT);
      expect(tracker.update({ ...cruising, boosting: true, overdrive: true }, DT).onset).toBe(true);
    });
  });

  describe("when reset", () => {
    it("flags the onset of a running boost", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, overdrive: true }, DT);
      tracker.reset();
      expect(tracker.update({ ...cruising, overdrive: true }, DT).onset).toBe(true);
    });
  });

  describe("with drift charge tiers", () => {
    it("reports driftTier 0, 1, and 2 while drifting and resets when airborne", () => {
      const tracker = new CabFxTracker();
      expect(tracker.update({ ...cruising, drifting: true, driftCharge: 0.4 }, DT).driftTier).toBe(
        0,
      );
      const tier1 = tracker.update({ ...cruising, drifting: true, driftCharge: 0.85 }, DT);
      const tier2 = tracker.update({ ...cruising, drifting: true, driftCharge: 1.65 }, DT);
      expect(tier1.driftTier).toBe(1);
      expect(tier2.driftTier).toBe(2);
      expect(tier2.sparkRate).toBeGreaterThan(tier1.sparkRate);
      expect(
        tracker.update({ ...cruising, drifting: true, driftCharge: 2.0, airborne: true }, DT)
          .driftTier,
      ).toBe(0);
    });

    it("emits charged sparks even below SPARK_MIN_SPEED", () => {
      const fx = new CabFxTracker().update(
        { ...cruising, speed: 12, drifting: true, driftCharge: 1.0 },
        DT,
      );
      expect(fx.driftTier).toBe(1);
      expect(fx.sparkRate).toBeGreaterThan(0);
    });
  });

  describe("when drifting on the ground", () => {
    const onGround = { onGround: true };

    it("throws dust that grows with speed and drift tier", () => {
      const tracker = new CabFxTracker();
      const slow = tracker.update({ ...cruising, ...onGround, speed: 12, drifting: true }, DT);
      const fast = tracker.update({ ...cruising, ...onGround, speed: 36, drifting: true }, DT);
      const charged = tracker.update(
        { ...cruising, ...onGround, speed: 36, drifting: true, driftCharge: 1.7 },
        DT,
      );
      expect(slow.dustRate).toBeGreaterThan(0);
      expect(fast.dustRate).toBeGreaterThan(slow.dustRate);
      expect(charged.dustRate).toBeGreaterThan(fast.dustRate);
    });

    it("throws no dust on a street or pavement, or when the surface is unknown", () => {
      const tracker = new CabFxTracker();
      const skid = { ...cruising, speed: 25, drifting: true };
      expect(tracker.update({ ...skid, onGround: false }, DT).dustRate).toBe(0);
      expect(tracker.update(skid, DT).dustRate).toBe(0);
      expect(tracker.update({ ...skid, onGround: false }, DT).smokeRate).toBeGreaterThan(0);
    });

    it("throws no dust while cruising, braking or airborne", () => {
      const tracker = new CabFxTracker();
      expect(tracker.update({ ...cruising, ...onGround }, DT).dustRate).toBe(0);
      expect(
        tracker.update({ ...cruising, ...onGround, speed: 25, forwardSpeed: 25, throttle: -1 }, DT)
          .dustRate,
      ).toBe(0);
      expect(
        tracker.update({ ...cruising, ...onGround, speed: 25, drifting: true, airborne: true }, DT)
          .dustRate,
      ).toBe(0);
    });

    it("marks hardest for a charged drift, softer for braking and launching", () => {
      const tracker = new CabFxTracker();
      const drift = tracker.update(
        { ...cruising, speed: 36, drifting: true, driftCharge: 1.7 },
        DT,
      );
      const brake = tracker.update({ ...cruising, speed: 25, forwardSpeed: 25, throttle: -1 }, DT);
      const launch = tracker.update({ ...cruising, speed: 2, forwardSpeed: 2, throttle: 1 }, DT);
      expect(drift.markStrength).toBe(1);
      expect(brake.markStrength).toBeGreaterThan(launch.markStrength);
      expect(launch.markStrength).toBeGreaterThan(0);
      expect(tracker.update(cruising, DT).markStrength).toBe(0);
    });
  });

  describe("with drift tier-up edges, backfire, and brake glow", () => {
    it("emits driftTierUp only on the frame the tier steps up", () => {
      const tracker = new CabFxTracker();
      expect(
        tracker.update({ ...cruising, drifting: true, driftCharge: 0.4 }, DT).driftTierUp,
      ).toBe(0);
      expect(
        tracker.update({ ...cruising, drifting: true, driftCharge: 0.85 }, DT).driftTierUp,
      ).toBe(1);
      expect(
        tracker.update({ ...cruising, drifting: true, driftCharge: 0.9 }, DT).driftTierUp,
      ).toBe(0);
      expect(
        tracker.update({ ...cruising, drifting: true, driftCharge: 1.65 }, DT).driftTierUp,
      ).toBe(2);
      expect(
        tracker.update({ ...cruising, drifting: true, driftCharge: 1.8, airborne: true }, DT)
          .driftTierUp,
      ).toBe(0);
    });

    it("pops backfire on upshift under throttle, but never on electric cars or airborne", () => {
      const combustion = new CabFxTracker();
      combustion.update({ ...cruising, speed: 5, forwardSpeed: 5, throttle: 1 }, DT);
      const upshift = combustion.update(
        { ...cruising, speed: 12, forwardSpeed: 12, throttle: 1 },
        DT,
      );
      expect(upshift.backfire).toBe(true);

      const electric = new CabFxTracker();
      electric.update({ ...cruising, speed: 5, forwardSpeed: 5, throttle: 1, electric: true }, DT);
      expect(
        electric.update(
          { ...cruising, speed: 12, forwardSpeed: 12, throttle: 1, electric: true },
          DT,
        ).backfire,
      ).toBe(false);

      const airborne = new CabFxTracker();
      airborne.update({ ...cruising, speed: 5, forwardSpeed: 5, throttle: 1, airborne: true }, DT);
      expect(
        airborne.update(
          { ...cruising, speed: 12, forwardSpeed: 12, throttle: 1, airborne: true },
          DT,
        ).backfire,
      ).toBe(false);
    });

    it("lights brakingGlow only while braking forward on the ground", () => {
      const tracker = new CabFxTracker();
      expect(
        tracker.update({ ...cruising, speed: 20, forwardSpeed: 20, braking: true }, DT).brakingGlow,
      ).toBe(true);
      expect(
        tracker.update({ ...cruising, speed: 4, forwardSpeed: 4, braking: true }, DT).brakingGlow,
      ).toBe(false);
      expect(
        tracker.update(
          { ...cruising, speed: 20, forwardSpeed: 20, braking: true, airborne: true },
          DT,
        ).brakingGlow,
      ).toBe(false);
    });
  });
});
