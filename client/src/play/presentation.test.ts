import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlateText } from "../game/objective.ts";
import type { PlateAnchor } from "../render/plates.ts";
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
  overtimeCut: 0,
  passenger: "regular",
  tips: 0,
  bonus: 0,
  stopsLeft: 0,
  next: null,
  landmark: 2,
  stamp: null,
  stampCoins: 0,
};
const ANCHOR = { x: 4, y: 9, z: 1 };

function setup(announced = false) {
  const shown: { text: PlateText; anchor: PlateAnchor; time: number }[] = [];
  const cue = vi.fn();
  const announce = vi.fn(() => announced);
  const show = new Presentation(
    { layer() {} } as never,
    { cue, announce } as never,
    false,
    { show: (text, anchor, time) => shown.push({ text, anchor, time }) },
    onGo,
  );
  return { show, shown, cue, announce };
}

describe("Presentation plates", () => {
  beforeEach(() => {
    callouts.pushed.length = 0;
    callouts.announced.length = 0;
  });

  describe("on a pickup", () => {
    it("raises exactly one pick up plate", () => {
      const { show, shown } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular", 1, ANCHOR);
      expect(shown).toHaveLength(1);
      expect(shown[0]).toMatchObject({ time: 5, text: { kind: "pickup", title: "PICK UP!" } });
    });

    it("hangs the plate on the given spot", () => {
      const { show, shown } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular", 1, ANCHOR);
      expect(shown[0]?.anchor).toBe(ANCHOR);
    });

    it("names the destination on the plate", () => {
      const { show, shown } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular", 1, ANCHOR);
      expect(shown[0]?.text.detail).toContain("Big Ben");
    });

    it("keeps the pickup screen-reader text", () => {
      const { show } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular", 1, ANCHOR);
      expect(callouts.announced).toEqual([expect.stringMatching(/^Pick up! .* fare to Big Ben$/)]);
    });

    it("leaves no HUD callout behind", () => {
      const { show } = setup();
      show.pickup(5, 7, [0, 0], [100, 0], "Big Ben", "regular", 1, ANCHOR);
      expect(callouts.pushed).toEqual([]);
    });
  });

  describe("on a delivery", () => {
    it("raises one drop-off plate with the fare", () => {
      const { show, shown } = setup();
      show.dropoff(8, RESULT, ANCHOR);
      expect(shown).toHaveLength(1);
      expect(shown[0]).toMatchObject({
        time: 8,
        text: { kind: "dropoff", title: "DROP-OFF!", line: "+£31.00" },
      });
    });

    it("keeps the breakdown in the HUD", () => {
      const { show } = setup();
      show.dropoff(8, RESULT, ANCHOR);
      expect(callouts.pushed).toEqual([expect.objectContaining({ kind: "dropoff" })]);
    });
  });
});

describe("Presentation countdown", () => {
  beforeEach(() => {
    onGo.mockClear();
  });

  describe("when a beat counts down", () => {
    it("falls back to beep when announcer clip is missing", () => {
      const { show, cue, announce } = setup(false);
      show.countdown({ index: 0, label: "3", go: false });
      expect(announce).toHaveBeenCalledWith("count3");
      expect(cue).toHaveBeenCalledWith("beep");
      expect(onGo).not.toHaveBeenCalled();
    });

    it("skips synth beep when announcer plays", () => {
      const { show, cue, announce } = setup(true);
      show.countdown({ index: 0, label: "2", go: false });
      expect(announce).toHaveBeenCalledWith("count2");
      expect(cue).not.toHaveBeenCalled();
    });
  });

  describe("when the beat is GO", () => {
    it("starts the shift immediately on GO and falls back to cue when unannounced", () => {
      const { show, cue, announce } = setup(false);
      show.countdown({ index: 3, label: "GO!", go: true });
      expect(announce).toHaveBeenCalledWith("go");
      expect(cue).toHaveBeenCalledWith("go");
      expect(onGo).toHaveBeenCalledOnce();
    });

    it("skips synth go when announcer plays", () => {
      const { show, cue, announce } = setup(true);
      show.countdown({ index: 3, label: "GO!", go: true });
      expect(announce).toHaveBeenCalledWith("go");
      expect(cue).not.toHaveBeenCalled();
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
