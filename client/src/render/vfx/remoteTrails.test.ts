import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../../game/cabLook.ts";
import { RemoteTrails, remoteTrailCab, type RemoteTrailCab } from "./remoteTrails.ts";

const STEP = 1 / 60;
const EYE = new Vector3(0, 5, 0);

function cab(net: number, over: Partial<RemoteTrailCab> = {}): RemoteTrailCab {
  return {
    net,
    x: 10 + net,
    y: 0,
    z: 0,
    heading: 0,
    speed: 20,
    topSpeed: 40,
    boost: true,
    height: 0,
    trail: undefined,
    ...over,
  };
}

function trails(live: (slot: number) => boolean = () => true): RemoteTrails {
  return new RemoteTrails(live);
}

describe("RemoteTrails", () => {
  describe("when a cab cruises", () => {
    it("gets no ribbon", () => {
      const result = trails().update([cab(1, { boost: false })], EYE, STEP);
      expect(result.ribbons).toEqual([]);
    });
  });

  describe("when a cab boosts within 60 m", () => {
    it("gets a full ribbon", () => {
      const result = trails().update([cab(1, { x: 55 })], EYE, STEP);
      expect(result.ribbons).toHaveLength(1);
      expect(result.ribbons[0]).toMatchObject({ reach: 10, airborne: false });
    });

    it("measures range in three dimensions from the camera", () => {
      const result = trails().update([cab(1, { x: 0, y: 0, z: 66 })], EYE, STEP);
      expect(result.ribbons).toEqual([]);
    });
  });

  describe("when a cab boosts beyond 60 m", () => {
    it("gets no ribbon", () => {
      expect(trails().update([cab(1, { x: 61 })], EYE, STEP).ribbons).toEqual([]);
    });
  });

  describe("with more than six boosting cabs", () => {
    it("serves the six nearest", () => {
      const cabs = Array.from({ length: 9 }, (_, i) => cab(i + 1, { x: 50 - i * 4 }));
      const { ribbons } = trails().update(cabs, EYE, STEP);
      expect(ribbons).toHaveLength(6);
      expect(ribbons.map((r) => r.cab.net).sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9]);
      expect(new Set(ribbons.map((r) => r.slot)).size).toBe(6);
    });
  });

  describe("across frames", () => {
    it("keeps a cab in the same slot", () => {
      const feed = trails();
      const first = feed.update([cab(1), cab(2)], EYE, STEP).ribbons;
      const second = feed.update([cab(2), cab(1), cab(3)], EYE, STEP).ribbons;
      const slotOf = (ribbons: typeof first, net: number) =>
        ribbons.find((r) => r.cab.net === net)?.slot;
      expect(slotOf(second, 1)).toBe(slotOf(first, 1));
      expect(slotOf(second, 2)).toBe(slotOf(first, 2));
    });

    it("releases a cab that leaves range", () => {
      const feed = trails();
      const slot = feed.update([cab(1)], EYE, STEP).ribbons[0]!.slot;
      expect(feed.update([cab(1, { x: 90 })], EYE, STEP).released).toEqual([slot]);
    });

    it("releases a cab that disappears", () => {
      const feed = trails();
      const slot = feed.update([cab(1)], EYE, STEP).ribbons[0]!.slot;
      expect(feed.update([], EYE, STEP).released).toEqual([slot]);
    });

    it("lets the ribbon retract after the boost ends", () => {
      const feed = trails();
      feed.update([cab(1)], EYE, STEP);
      const after = feed.update([cab(1, { boost: false })], EYE, STEP);
      expect(after.ribbons[0]).toMatchObject({ reach: 0 });
      expect(after.released).toEqual([]);
    });

    it("frees the slot once the ribbon has gone", () => {
      let live = true;
      const feed = trails(() => live);
      const slot = feed.update([cab(1)], EYE, STEP).ribbons[0]!.slot;
      live = false;
      const after = feed.update([cab(1, { boost: false })], EYE, STEP);
      expect(after.released).toEqual([slot]);
      expect(after.ribbons).toEqual([]);
    });
  });

  describe("when a cab is airborne", () => {
    const air = (seconds: number): number => {
      const feed = trails();
      let reach = 0;
      for (let t = 0; t < seconds; t += STEP) {
        const [ribbon] = feed.update(
          [cab(1, { boost: false, speed: 5, height: 1 })],
          EYE,
          STEP,
        ).ribbons;
        reach = ribbon?.reach ?? 0;
      }
      return reach;
    };

    it("earns no trail at 0.3 s", () => {
      expect(air(0.3)).toBe(0);
    });

    it("earns the full trail at 0.4 s", () => {
      expect(air(0.4)).toBe(10);
    });

    it("counts only the time off the ground", () => {
      const feed = trails();
      for (let i = 0; i < 20; i++)
        feed.update([cab(1, { boost: false, speed: 5, height: 1 })], EYE, STEP);
      feed.update([cab(1, { boost: false, speed: 5, height: 0 })], EYE, STEP);
      const again = feed.update([cab(1, { boost: false, speed: 5, height: 1 })], EYE, STEP);
      expect(again.ribbons).toEqual([]);
    });
  });
});

describe("remoteTrailCab", () => {
  const source = {
    net: 7,
    x: 1,
    y: 2,
    z: 3,
    heading: 0.5,
    vx: 3,
    vy: 4,
    car: "cabbie" as const,
    effects: [] as const,
    look: { ...DEFAULT_LOOK, trail: "#ff3df0" },
  };

  it("reads speed, cosmetic trail and height above ground", () => {
    expect(remoteTrailCab(source, () => 2.5)).toMatchObject({
      speed: 5,
      trail: "#ff3df0",
      height: 0.5,
      boost: false,
    });
  });

  it("boosts with the turbo effect", () => {
    expect(remoteTrailCab({ ...source, effects: ["turbo"] }, () => 3).boost).toBe(true);
  });
});
