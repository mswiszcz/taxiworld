import { createCarState, type CarState, type Shortcut } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import type { Fare } from "./cab.ts";
import { ShortcutTracker, type ShortcutStep } from "./shortcuts.ts";

function shortcutAlong(id: string, xs: number[], extra: Partial<Shortcut> = {}): Shortcut {
  return {
    id,
    name: id.toUpperCase(),
    path: [
      [xs[0]!, 0],
      [xs.at(-1)!, 0],
    ],
    gates: xs.map((x) => ({ left: [x, 5], right: [x, -5] })),
    maxSeconds: 10,
    ...extra,
  };
}

const dash = shortcutAlong("dash", [0, 100]);
const loop = shortcutAlong("loop", [0, 50, 100]);

interface Leg {
  to: number;
  at: number;
  y?: number;
  car?: CarState;
  splashed?: boolean;
  smashed?: boolean;
}

function driver(shortcuts: Shortcut[], startX: number) {
  const tracker = new ShortcutTracker(shortcuts);
  let car = createCarState([startX, 0]);
  return {
    tracker,
    drive(...legs: Leg[]): string[] {
      return legs.flatMap(({ to, at, y = 0, car: next, splashed = false, smashed = false }) => {
        const previous = { x: car.x, y: car.y };
        if (next) car = next;
        Object.assign(car, { x: to, y });
        const step: ShortcutStep = { previous, car, now: at, splashed, smashed };
        return tracker.step(step);
      });
    },
  };
}

function fare(customerId: number): Fare {
  return { customerId } as Fare;
}

describe("ShortcutTracker", () => {
  describe("with two gates", () => {
    it("completes driving east", () => {
      const { drive } = driver([dash], -5);
      expect(drive({ to: 50, at: 1 }, { to: 105, at: 5 })).toEqual(["dash"]);
    });

    it("completes driving west", () => {
      const { drive } = driver([dash], 105);
      expect(drive({ to: 50, at: 1 }, { to: -5, at: 5 })).toEqual(["dash"]);
    });

    it("completes on the step it ends", () => {
      const { drive } = driver([dash], -5);
      expect(drive({ to: 50, at: 1 })).toEqual([]);
      expect(drive({ to: 105, at: 5 })).toEqual(["dash"]);
    });

    it("completes at exactly maxSeconds", () => {
      const { drive } = driver([dash], -5);
      expect(drive({ to: 50, at: 1 }, { to: 105, at: 11 })).toEqual(["dash"]);
    });

    it("times out just past maxSeconds", () => {
      const { drive } = driver([dash], -5);
      expect(drive({ to: 50, at: 1 }, { to: 105, at: 11.05 })).toEqual([]);
    });

    it("needs a start gate", () => {
      const { drive } = driver([dash], 50);
      expect(drive({ to: 105, at: 1 })).toEqual([]);
    });

    it("completes one long step over both", () => {
      expect(driver([dash], -5).drive({ to: 105, at: 1 })).toEqual(["dash"]);
      expect(driver([dash], 105).drive({ to: -5, at: 1 })).toEqual(["dash"]);
    });

    it("does not complete again on the far gate", () => {
      const { drive } = driver([dash], -5);
      drive({ to: 50, at: 1 }, { to: 105, at: 2 });
      expect(drive({ to: 110, at: 3 }, { to: 120, at: 4 })).toEqual([]);
    });

    it("runs back after re-crossing the far gate", () => {
      const { drive } = driver([dash], -5);
      drive({ to: 50, at: 1 }, { to: 105, at: 2 });
      expect(drive({ to: 95, at: 3 }, { to: -5, at: 6 })).toEqual(["dash"]);
    });

    describe("when re-crossing the start gate", () => {
      it("restarts the clock", () => {
        const { drive } = driver([dash], -5);
        const legs = [
          { to: 20, at: 1 },
          { to: -5, at: 8 },
          { to: 20, at: 9 },
          { to: 105, at: 15 },
        ];
        expect(drive(...legs)).toEqual(["dash"]);
      });
    });

    describe("when the cab splashes", () => {
      it("voids the run", () => {
        const { drive } = driver([dash], -5);
        expect(
          drive({ to: 50, at: 1 }, { to: 60, at: 2, splashed: true }, { to: 105, at: 3 }),
        ).toEqual([]);
      });

      it("voids a run ending that step", () => {
        const { drive } = driver([dash], -5);
        expect(drive({ to: 50, at: 1 }, { to: 105, at: 2, splashed: true })).toEqual([]);
      });
    });

    describe("when the car is replaced", () => {
      it("voids the run", () => {
        const { drive } = driver([dash], -5);
        const fresh = createCarState([60, 0]);
        expect(drive({ to: 50, at: 1 }, { to: 105, at: 2, car: fresh })).toEqual([]);
      });
    });

    describe("with noSmash", () => {
      const guarded = shortcutAlong("guarded", [0, 100], { noSmash: true });

      it("voids the run on a smash", () => {
        const { drive } = driver([guarded], -5);
        expect(
          drive({ to: 50, at: 1 }, { to: 60, at: 2, smashed: true }, { to: 105, at: 3 }),
        ).toEqual([]);
      });

      it("completes without a smash", () => {
        const { drive } = driver([guarded], -5);
        expect(drive({ to: 50, at: 1 }, { to: 105, at: 3 })).toEqual(["guarded"]);
      });
    });

    describe("without noSmash", () => {
      it("completes despite a smash", () => {
        const { drive } = driver([dash], -5);
        const legs = [
          { to: 50, at: 1 },
          { to: 60, at: 2, smashed: true },
          { to: 105, at: 3 },
        ];
        expect(drive(...legs)).toEqual(["dash"]);
      });
    });
  });

  describe("with three gates", () => {
    it("completes driving east", () => {
      const { drive } = driver([loop], -5);
      expect(drive({ to: 25, at: 1 }, { to: 75, at: 2 }, { to: 105, at: 3 })).toEqual(["loop"]);
    });

    it("completes driving west", () => {
      const { drive } = driver([loop], 105);
      expect(drive({ to: 75, at: 1 }, { to: 25, at: 2 }, { to: -5, at: 3 })).toEqual(["loop"]);
    });

    it("completes one long step over all", () => {
      expect(driver([loop], -5).drive({ to: 105, at: 1 })).toEqual(["loop"]);
    });

    it("orders gates crossed in one step", () => {
      const { drive } = driver([loop], 120);
      expect(drive({ to: 30, at: 1 }, { to: -5, at: 2 })).toEqual(["loop"]);
    });

    it("needs the checkpoint", () => {
      const { drive } = driver([loop], -5);
      const legs = [
        { to: 25, at: 1 },
        { to: 25, at: 2, y: 20 },
        { to: 75, at: 3, y: 20 },
        { to: 75, at: 4 },
        { to: 105, at: 5 },
      ];
      expect(drive(...legs)).toEqual([]);
    });
  });

  describe("with oneWay", () => {
    const jump: Shortcut = { ...loop, id: "jump", oneWay: true };

    it("completes forwards from gate 0 to the end", () => {
      const { drive } = driver([jump], -5);
      expect(drive({ to: 25, at: 1 }, { to: 75, at: 2 }, { to: 105, at: 3 })).toEqual(["jump"]);
    });

    it("does not start or complete in reverse", () => {
      const { drive } = driver([jump], 105);
      expect(drive({ to: 75, at: 1 }, { to: 25, at: 2 }, { to: -5, at: 3 })).toEqual([]);
    });
  });

  describe("with two shortcuts sharing a step", () => {
    it("completes both", () => {
      const other = shortcutAlong("other", [-20, 120]);
      const { drive } = driver([dash, other], -30);
      expect(drive({ to: 50, at: 1 }, { to: 130, at: 2 })).toEqual(["dash", "other"]);
    });
  });

  describe("claim", () => {
    it("pays once per customer per shortcut", () => {
      const { tracker } = driver([dash, loop], 0);
      const first = fare(1);
      expect(tracker.claim(first, "dash", 0)).toBe(true);
      expect(tracker.claim(first, "dash", 0)).toBe(false);
      expect(tracker.claim(first, "loop", 0)).toBe(true);
    });

    it("refuses another customer 59 s later", () => {
      const { tracker } = driver([dash], 0);
      tracker.claim(fare(1), "dash", 0);
      expect(tracker.claim(fare(2), "dash", 59)).toBe(false);
    });

    it("pays another customer at exactly 60 s", () => {
      const { tracker } = driver([dash], 0);
      tracker.claim(fare(1), "dash", 0);
      expect(tracker.claim(fare(2), "dash", 60)).toBe(true);
    });

    it("does not block a different shortcut", () => {
      const { tracker } = driver([dash, loop], 0);
      tracker.claim(fare(1), "dash", 0);
      expect(tracker.claim(fare(2), "loop", 1)).toBe(true);
    });

    it("does not pay again for the same customer in a new fare object", () => {
      const { tracker } = driver([dash], 0);
      tracker.claim(fare(1), "dash", 0);
      tracker.claim(fare(2), "dash", 60);
      expect(tracker.claim(fare(1), "dash", 120)).toBe(true);
      expect(tracker.claim(fare(1), "dash", 120)).toBe(false);
    });
  });

  describe("when the cab is far from every gate", () => {
    it("completes nothing from afar", () => {
      const { drive } = driver([dash], 500);
      expect(drive({ to: 600, at: 1 }, { to: -200, at: 2, y: 300 })).toEqual([]);
    });

    it("times out a run while the cab is away", () => {
      const { drive } = driver([dash], -5);
      drive({ to: 50, at: 1 });
      drive({ to: 1000, at: 2, y: 500 }, { to: 1000, at: 3, y: 0 });
      expect(drive({ to: 50, at: 20 })).toEqual([]);
    });
  });
});
