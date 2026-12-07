import { describe, expect, it } from "vitest";
import { CabFxTracker, ONSET_WAIT_SECONDS, OnsetGate, type CabFxInput } from "./cabFx.ts";

const cruising: CabFxInput = {
  speed: 10,
  topSpeed: 40,
  drifting: false,
  handbrake: false,
  airborne: false,
  airTime: 0,
  dashCooldown: 0,
  turbo: false,
};

const DT = 1 / 60;

describe("CabFxTracker", () => {
  describe("when cruising", () => {
    it("emits no smoke, trail or lines", () => {
      const fx = new CabFxTracker().update(cruising, DT);
      expect(fx).toMatchObject({ smokeRate: 0, skidding: false, trailReach: 0, speedLines: 0 });
    });
  });

  describe("when drifting fast", () => {
    it("smokes and leaves skid marks", () => {
      const fx = new CabFxTracker().update({ ...cruising, speed: 25, drifting: true }, DT);
      expect(fx.skidding).toBe(true);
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

  describe("when dashing", () => {
    it("fires once as the cooldown starts", () => {
      const tracker = new CabFxTracker();
      expect(tracker.update({ ...cruising, dashCooldown: 0.5 }, DT).dashed).toBe(true);
      expect(tracker.update({ ...cruising, dashCooldown: 0.48 }, DT).dashed).toBe(false);
    });

    it("boosts briefly then stops", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, dashCooldown: 0.5 }, DT);
      expect(tracker.update({ ...cruising, dashCooldown: 0.3 }, 0.2).boost).toBe(true);
      expect(tracker.update({ ...cruising, dashCooldown: 0 }, 0.5).boost).toBe(false);
    });
  });

  describe("with Turbo Tea", () => {
    it("runs full trail, lines and boost", () => {
      const fx = new CabFxTracker().update({ ...cruising, turbo: true }, DT);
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

  describe("when dashing at low speed", () => {
    it("earns the full trail till boost ends", () => {
      const tracker = new CabFxTracker();
      expect(tracker.update({ ...cruising, dashCooldown: 0.5 }, DT).trailReach).toBe(10);
      expect(tracker.update({ ...cruising, dashCooldown: 0 }, 0.7).trailReach).toBe(0);
    });
  });

  describe("when airborne", () => {
    it("earns a trail after 0.35 s in the air", () => {
      const tracker = new CabFxTracker();
      const air = { ...cruising, airborne: true };
      expect(tracker.update({ ...air, airTime: 0.3 }, DT)).toMatchObject({
        trailReach: 0,
        airborne: true,
      });
      expect(tracker.update({ ...air, airTime: 0.4 }, DT).trailReach).toBe(10);
    });
  });

  describe("when boost starts", () => {
    it("flags the onset on that frame only", () => {
      const tracker = new CabFxTracker();
      expect(tracker.update({ ...cruising, turbo: true }, DT).onset).toBe(true);
      expect(tracker.update({ ...cruising, turbo: true }, DT).onset).toBe(false);
    });

    it("flags a dash as an onset", () => {
      const fx = new CabFxTracker().update({ ...cruising, dashCooldown: 1 }, DT);
      expect(fx).toMatchObject({ dashed: true, boost: true, onset: true });
    });

    it("flags a dash during boost again", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, turbo: true }, DT);
      expect(tracker.update({ ...cruising, turbo: true, dashCooldown: 1 }, DT).onset).toBe(true);
    });

    it("flags nothing while cruising", () => {
      expect(new CabFxTracker().update(cruising, DT).onset).toBe(false);
    });
  });

  describe("when a nitro starts in the tail of a dash", () => {
    it("flags an onset for the nitro", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, dashCooldown: 1 }, DT);
      expect(tracker.update({ ...cruising, dashCooldown: 0.9, turbo: true }, DT).onset).toBe(true);
    });
  });

  describe("when reset", () => {
    it("flags the onset of a running boost", () => {
      const tracker = new CabFxTracker();
      tracker.update({ ...cruising, turbo: true }, DT);
      tracker.reset();
      expect(tracker.update({ ...cruising, turbo: true }, DT).onset).toBe(true);
    });
  });
});

describe("OnsetGate", () => {
  const FRAME = 1 / 60;

  describe("with the flame granted", () => {
    it("fires on the onset frame", () => {
      const gate = new OnsetGate();
      gate.update(true, true, FRAME);
      expect(gate.fired).toBe(true);
      expect(gate.pending).toBe(false);
    });

    it("fires once", () => {
      const gate = new OnsetGate();
      gate.update(true, true, FRAME);
      gate.update(false, true, FRAME);
      expect(gate.fired).toBe(false);
    });
  });

  describe("with the flame refused", () => {
    it("waits", () => {
      const gate = new OnsetGate();
      gate.update(true, false, FRAME);
      expect(gate.fired).toBe(false);
      expect(gate.pending).toBe(true);
    });

    it("fires the frame it is granted", () => {
      const gate = new OnsetGate();
      gate.update(true, false, FRAME);
      gate.update(false, false, FRAME);
      gate.update(false, true, FRAME);
      expect(gate.fired).toBe(true);
    });

    it("fires without it after the wait", () => {
      const gate = new OnsetGate();
      gate.update(true, false, FRAME);
      let frames = 0;
      while (!gate.fired && frames < 60) {
        gate.update(false, false, FRAME);
        frames++;
      }
      expect(frames * FRAME).toBeCloseTo(ONSET_WAIT_SECONDS, 1);
    });
  });

  describe("without an onset", () => {
    it("never fires", () => {
      const gate = new OnsetGate();
      gate.update(false, true, FRAME);
      expect(gate.fired).toBe(false);
    });
  });

  describe("when reset", () => {
    it("drops a waiting onset", () => {
      const gate = new OnsetGate();
      gate.update(true, false, FRAME);
      gate.reset();
      gate.update(false, true, FRAME);
      expect(gate.fired).toBe(false);
    });
  });
});
