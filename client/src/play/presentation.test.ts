import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DropoffResult } from "../game/presentation.ts";

const callouts = vi.hoisted(() => ({
  pushed: [] as { kind: string }[],
  announced: [] as string[],
}));

vi.mock("../ui/callouts.ts", () => ({
  Callouts: class {
    root = {};
    live = {};
    push(callout: { kind: string }) {
      callouts.pushed.push(callout);
    }
    announce(text: string) {
      callouts.announced.push(text);
    }
    beat() {}
    update() {}
    clear() {}
  },
  dropoffCallout: (breakdown: unknown) => ({ kind: "dropoff", breakdown, seconds: 3 }),
  missionCallout: () => ({ kind: "mission", seconds: 2 }),
}));

vi.mock("./chatter.ts", () => ({
  Chatter: class {
    root = {};
    say() {}
    sayPower() {}
    sayChaosClaimed() {}
    sayChaosStarted() {}
    react() {}
    hush() {}
    update() {}
  },
}));

const onGo = vi.fn();

vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });

const { Presentation } = await import("./presentation.ts");

const RESULT: DropoffResult = {
  rating: "speedy",
  earned: 31,
  timeBonus: 0,
  passenger: "regular",
  tips: 0,
  bonus: 0,
  stopsLeft: 0,
  next: null,
  landmark: 2,
};
function setup() {
  const cue = vi.fn();
  const show = new Presentation({ layer() {} } as never, { cue } as never, false, onGo);
  return { show, cue };
}

describe("Presentation pickup and dropoff", () => {
  beforeEach(() => {
    callouts.pushed.length = 0;
    callouts.announced.length = 0;
  });

  describe("on a pickup", () => {
    it("keeps the pickup screen-reader text", () => {
      const { show } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular");
      expect(callouts.announced).toEqual([expect.stringMatching(/^Pick up! .* fare to Big Ben$/)]);
    });

    it("leaves no HUD callout behind", () => {
      const { show } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular");
      expect(callouts.pushed).toEqual([]);
    });
  });

  describe("on a delivery", () => {
    it("keeps the breakdown in the HUD", () => {
      const { show } = setup();
      show.dropoff(8, RESULT);
      expect(callouts.pushed).toEqual([expect.objectContaining({ kind: "dropoff" })]);
    });
  });
});

describe("Presentation countdown", () => {
  beforeEach(() => {
    onGo.mockClear();
  });

  describe("when a beat counts down", () => {
    it("plays countdown beep cues for 3, 2, 1", () => {
      const { show, cue } = setup();
      show.countdown({ index: 0, label: "3", go: false });
      show.countdown({ index: 1, label: "2", go: false });
      show.countdown({ index: 2, label: "1", go: false });
      expect(cue).toHaveBeenCalledTimes(3);
      expect(cue).toHaveBeenNthCalledWith(1, "beep");
      expect(cue).toHaveBeenNthCalledWith(2, "beep");
      expect(cue).toHaveBeenNthCalledWith(3, "beep");
      expect(onGo).not.toHaveBeenCalled();
    });
  });

  describe("when the beat is GO", () => {
    it("starts the shift immediately on GO and plays the go cue", () => {
      const { show, cue } = setup();
      show.countdown({ index: 3, label: "GO!", go: true });
      expect(cue).toHaveBeenCalledWith("go");
      expect(onGo).toHaveBeenCalledOnce();
    });

    it("fires once while GO holds", () => {
      const { show } = setup();
      show.countdown({ index: 3, label: "GO!", go: true });
      show.countdown({ index: 3, label: "GO!", go: true });
      expect(onGo).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a solo next shift starts", () => {
    it("starts the shift on the ceremony's GO", () => {
      const { show } = setup();
      show.shift(true, 0);
      show.shift(false, 1);
      show.shift(true, 2);
      show.overlay(2, {} as never, undefined, undefined);
      expect(onGo).toHaveBeenCalledOnce();
    });
  });
});

describe("Presentation ceremony", () => {
  describe("when a fresh shift starts", () => {
    it("runs the ceremony", () => {
      const { show } = setup();
      show.welcome(false);
      show.shift(true, 0);
      expect(show.ceremonyRunning).toBe(true);
    });
  });

  describe("when the welcome resumes a shift", () => {
    it("skips the ceremony", () => {
      const { show } = setup();
      show.welcome(true);
      show.shift(true, 0);
      expect(show.ceremonyRunning).toBe(false);
    });
  });
});
