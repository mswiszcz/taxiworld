import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { RemoteTrails, type RemoteSource, type RemoteState } from "./remoteTrails.ts";

const STEP = 1 / 60;
const EYE = new Vector3(0, 5, 0);
const ground = (): number => 0;

interface Fed {
  slot: number;
  net: number;
  reach: number;
  airborne: boolean;
}

function cab(net: number, over: Partial<RemoteSource> = {}): RemoteSource {
  return {
    net,
    x: 10 + net,
    y: 0,
    z: 0,
    heading: 0,
    vx: 30,
    vy: 0,
    car: "cabbie",
    effects: ["overdrive"],
    look: { trail: undefined },
    ...over,
  };
}

function rig() {
  const fed: Fed[] = [];
  const dropped: number[] = [];
  const live = new Set<number>();
  const trails = new RemoteTrails({
    isLive: (slot) => live.has(slot),
    feed: (slot: number, state: RemoteState, reach: number, airborne: boolean) => {
      fed.push({ slot, net: state.net, reach, airborne });
      if (reach > 0) live.add(slot);
    },
    drop: (slot) => {
      dropped.push(slot);
      live.delete(slot);
    },
  });
  return {
    fed,
    dropped,
    live,
    step(cabs: RemoteSource[], dt = STEP): Fed[] {
      fed.length = 0;
      trails.update(cabs, EYE, dt, ground);
      return [...fed];
    },
  };
}

describe("RemoteTrails", () => {
  describe("when a cab cruises", () => {
    it("gets no ribbon", () => {
      expect(rig().step([cab(1, { effects: [], vx: 10 })])).toEqual([]);
    });
  });

  describe("when a cab boosts within 30 m", () => {
    it("gets a full ribbon", () => {
      expect(rig().step([cab(1, { x: 25 })])).toMatchObject([
        { net: 1, reach: 10, airborne: false },
      ]);
    });
  });

  describe("when a cab of another model boosts", () => {
    it("hands its model to the sink", () => {
      const models: string[] = [];
      const trails = new RemoteTrails({
        isLive: () => false,
        drop: () => undefined,
        feed: (_slot, state) => models.push(`${state.car}:${state.bus}`),
      });
      trails.update([cab(1, { car: "limo" })], EYE, STEP, ground);
      trails.update(
        [cab(2, { car: "tuktuk", effects: ["overdrive", "juggernaut"] })],
        EYE,
        STEP,
        ground,
      );
      expect(models).toEqual(["limo:false", "tuktuk:true"]);
    });
  });

  describe("when a cab boosts between 30 m and 60 m", () => {
    it("gets a shorter ribbon", () => {
      expect(rig().step([cab(1, { x: 55 })])).toMatchObject([
        { net: 1, reach: 5, airborne: false },
      ]);
    });

    it("measures range in 3D from the camera", () => {
      expect(rig().step([cab(1, { x: 0, y: 0, z: 66 })])).toEqual([]);
    });
  });

  describe("when a cab boosts beyond 60 m", () => {
    it("gets no ribbon", () => {
      expect(rig().step([cab(1, { x: 61 })])).toEqual([]);
    });
  });

  describe("with more than six boosting cabs", () => {
    it("serves the six nearest", () => {
      const cabs = Array.from({ length: 9 }, (_, i) => cab(i + 1, { x: 50 - i * 4 }));
      const fed = rig().step(cabs);
      expect(fed.map((f) => f.net).sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9]);
      expect(new Set(fed.map((f) => f.slot)).size).toBe(6);
    });
  });

  describe("with cabs across frames", () => {
    it("keeps a cab in the same slot", () => {
      const r = rig();
      const first = r.step([cab(1), cab(2)]);
      const second = r.step([cab(2), cab(1), cab(3)]);
      const slotOf = (fed: Fed[], net: number) => fed.find((f) => f.net === net)?.slot;
      expect(slotOf(second, 1)).toBe(slotOf(first, 1));
      expect(slotOf(second, 2)).toBe(slotOf(first, 2));
    });

    it("lets a ribbon leaving range run out", () => {
      const r = rig();
      const slot = r.step([cab(1, { x: 59.5 })])[0]!.slot;
      const after = r.step([cab(1, { x: 60.5 })]);
      expect(after).toEqual([{ slot, net: 1, reach: 0, airborne: false }]);
      expect(r.dropped).toEqual([]);
    });

    it("lets a vanished cab ribbon run out", () => {
      const r = rig();
      r.step([cab(1)]);
      expect(r.step([])).toEqual([]);
      expect(r.dropped).toEqual([]);
    });

    it("keeps a retracting slot from others", () => {
      const r = rig();
      const slot = r.step([cab(1)])[0]!.slot;
      const fed = r.step([cab(2)]);
      expect(fed[0]!.slot).not.toBe(slot);
    });

    it("hands a gone ribbon slot to another cab", () => {
      const r = rig();
      const slot = r.step([cab(1)])[0]!.slot;
      r.live.delete(slot);
      r.step([]);
      expect(r.step([cab(2)])[0]!.slot).toBe(slot);
    });

    it("lets the ribbon retract after boost", () => {
      const r = rig();
      r.step([cab(1)]);
      expect(r.step([cab(1, { effects: [], vx: 10 })])).toMatchObject([{ reach: 0 }]);
      expect(r.dropped).toEqual([]);
    });
  });

  describe("when a cab jumps further than it can drive", () => {
    it("drops the old ribbon, starts a new one", () => {
      const r = rig();
      const slot = r.step([cab(1, { x: 10 })])[0]!.slot;
      const after = r.step([cab(1, { x: 28 })]);
      expect(r.dropped).toEqual([slot]);
      expect(after).toMatchObject([{ net: 1, reach: 10 }]);
    });

    it("keeps the ribbon at top speed", () => {
      const r = rig();
      r.step([cab(1, { x: 10 })]);
      r.step([cab(1, { x: 10.5 })]);
      expect(r.dropped).toEqual([]);
    });

    it("drops a cab that returns somewhere else", () => {
      const r = rig();
      const slot = r.step([cab(1, { x: 10 })])[0]!.slot;
      r.step([]);
      r.step([cab(1, { x: 50 })]);
      expect(r.dropped).toEqual([slot]);
    });
  });

  describe("when a cab is airborne", () => {
    const air = (seconds: number): number | undefined => {
      const r = rig();
      let last: Fed[] = [];
      for (let t = 0; t < seconds; t += STEP) {
        last = r.step([cab(1, { effects: [], vx: 5, z: 1 })]);
      }
      return last[0]?.reach;
    };

    it("earns no trail at 0.3 s", () => {
      expect(air(0.3)).toBeUndefined();
    });

    it("earns the full trail at 0.4 s", () => {
      expect(air(0.4)).toBe(10);
    });

    it("counts only the time off the ground", () => {
      const r = rig();
      const aloft = cab(1, { effects: [], vx: 5, z: 1 });
      for (let i = 0; i < 20; i++) r.step([aloft]);
      r.step([{ ...aloft, z: 0 }]);
      expect(r.step([aloft])).toEqual([]);
    });
  });
});
