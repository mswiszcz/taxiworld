import { describe, expect, it } from "vitest";
import {
  DriveInputSampler,
  GAMEPAD_BUTTONS,
  NEUTRAL_CONTROLS,
  STICK_DEAD_ZONE,
  TRIGGER_DEAD_ZONE,
  actionForKey,
  applyDeadZone,
  gamepadControls,
  keyboardControls,
  lockedInput,
  mergeControls,
  type Action,
  type GamepadReading,
} from "./mapping.ts";

function keys(...codes: string[]): Set<Action> {
  return new Set(codes.map((code) => actionForKey(code)!));
}

function pad(axes: number[], pressed: Partial<Record<number, number>> = {}): GamepadReading {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: (pressed[i] ?? 0) > 0.5,
    value: pressed[i] ?? 0,
  }));
  return { axes, buttons };
}

describe("keyboardControls", () => {
  it("maps W and D to throttle and right", () => {
    const controls = keyboardControls(keys("KeyW", "KeyD"));
    expect(controls.throttle).toBe(1);
    expect(controls.steer).toBe(-1);
  });

  it("steers left as positive", () => {
    expect(keyboardControls(keys("ArrowLeft")).steer).toBe(1);
  });

  describe("with opposing keys", () => {
    it("cancels out", () => {
      expect(keyboardControls(keys("KeyW", "ArrowDown")).throttle).toBe(0);
    });
  });

  it("ignores unbound keys", () => {
    expect(actionForKey("KeyZ")).toBeUndefined();
  });

  it("maps E to the item", () => {
    expect(keyboardControls(keys("KeyE")).itemHeld).toBe(true);
  });

  it("maps C to the camera", () => {
    expect(actionForKey("KeyC")).toBe("camera");
  });

  it("maps G to the guide arrow", () => {
    expect(actionForKey("KeyG")).toBe("guideArrow");
  });

  it("maps M to the full map", () => {
    expect(actionForKey("KeyM")).toBe("fullMap");
  });

  it("maps N to the minimap", () => {
    expect(actionForKey("KeyN")).toBe("minimap");
  });

  it("maps Q to quick chat, F to bash, A button on gamepad to bash, and leaves T unbound", () => {
    expect(actionForKey("KeyQ")).toBe("quickChat");
    expect(actionForKey("KeyF")).toBe("bash");
    expect(keyboardControls(keys("KeyF")).bashHeld).toBe(true);
    expect(gamepadControls(pad([0], { [GAMEPAD_BUTTONS.a]: 1 })).bashHeld).toBe(true);
    expect(actionForKey("KeyT")).toBeUndefined();
  });
});

describe("gamepadControls", () => {
  describe("when the stick is inside the dead zone", () => {
    it("does not steer", () => {
      expect(gamepadControls(pad([STICK_DEAD_ZONE * 0.9])).steer).toBe(0);
    });
  });

  describe("when the stick is outside the dead zone", () => {
    it("rescales from zero", () => {
      expect(applyDeadZone(STICK_DEAD_ZONE + 0.01, STICK_DEAD_ZONE)).toBeCloseTo(0.01 / 0.85);
    });

    it("steers left for a left stick", () => {
      expect(gamepadControls(pad([-1])).steer).toBe(1);
    });
  });

  it("subtracts LT from RT", () => {
    const controls = gamepadControls(
      pad([0], { [GAMEPAD_BUTTONS.rightTrigger]: 1, [GAMEPAD_BUTTONS.leftTrigger]: 0.5 }),
    );
    expect(controls.throttle).toBeCloseTo(1 - applyDeadZone(0.5, TRIGGER_DEAD_ZONE));
  });

  it("maps B and X to handbrake and nitro", () => {
    const controls = gamepadControls(pad([0], { [GAMEPAD_BUTTONS.b]: 1, [GAMEPAD_BUTTONS.x]: 1 }));
    expect([controls.handbrake, controls.nitroHeld]).toEqual([true, true]);
  });

  it("maps Y to the item", () => {
    expect(gamepadControls(pad([0], { [GAMEPAD_BUTTONS.y]: 1 })).itemHeld).toBe(true);
  });

  it("maps View to the camera", () => {
    expect(gamepadControls(pad([0], { [GAMEPAD_BUTTONS.view]: 1 })).cameraHeld).toBe(true);
  });

  describe("without axes or buttons", () => {
    it("reads as neutral", () => {
      expect(gamepadControls({ axes: [], buttons: [] })).toEqual(NEUTRAL_CONTROLS);
    });
  });
});

describe("mergeControls", () => {
  it("clamps combined axes", () => {
    const full = { ...NEUTRAL_CONTROLS, throttle: 1, steer: 1 };
    expect(mergeControls(full, full)).toMatchObject({ throttle: 1, steer: 1 });
  });
});

describe("DriveInputSampler", () => {
  const holding = { ...NEUTRAL_CONTROLS, nitroHeld: true };

  describe("when nitro is held", () => {
    it("sends nitro on every sample", () => {
      const sampler = new DriveInputSampler();
      sampler.update(holding);
      const samples = [sampler.sample(), sampler.sample(), sampler.sample()];
      expect(samples.map((input) => input.nitro)).toEqual([true, true, true]);
    });
  });

  describe("when nitro is released", () => {
    it("stops on the next sample", () => {
      const sampler = new DriveInputSampler();
      sampler.update(holding);
      sampler.sample();
      sampler.update(NEUTRAL_CONTROLS);
      expect(sampler.sample().nitro).toBe(false);
    });
  });

  describe("when nitro is tapped between samples", () => {
    it("does not send it", () => {
      const sampler = new DriveInputSampler();
      sampler.update(holding);
      sampler.update(NEUTRAL_CONTROLS);
      expect(sampler.sample().nitro).toBe(false);
    });
  });
});

describe("lockedInput", () => {
  describe("when nitro, throttle and steer are held", () => {
    const input = { throttle: 1, steer: -0.5, handbrake: true, nitro: true };

    it("clears throttle, steer and nitro", () => {
      expect(lockedInput(input)).toEqual({ throttle: 0, steer: 0, handbrake: true, nitro: false });
    });
  });
});
