import { describe, expect, it } from "vitest";
import { DriveInputSampler, actionForKey, keyboardControls, mergeControls } from "./mapping.ts";
import {
  JOYSTICK_DEAD_ZONE,
  STEER_CURVE,
  STICK_RADIUS,
  TouchPad,
  joystickAxes,
} from "./touchPad.ts";

function padWithStick(dx: number, dy: number): TouchPad {
  const pad = new TouchPad({ layout: "stick" });
  pad.startStick(1, 100, 200);
  pad.moveStick(1, 100 + dx, 200 + dy);
  return pad;
}

function arcadePad(enabled = true): TouchPad {
  return new TouchPad({ layout: "arcade", enabled: () => enabled });
}

describe("joystickAxes", () => {
  describe("when inside the dead zone", () => {
    it("reads as neutral", () => {
      const small = STICK_RADIUS * JOYSTICK_DEAD_ZONE * 0.9;
      expect(joystickAxes(small, -small * 0.1)).toEqual({ steer: 0, throttle: 0 });
    });
  });

  describe("when just past the dead zone", () => {
    it("rescales from zero", () => {
      const just = STICK_RADIUS * (JOYSTICK_DEAD_ZONE + 0.01);
      expect(joystickAxes(0, -just).throttle).toBeCloseTo(0.01 / (1 - JOYSTICK_DEAD_ZONE));
    });
  });

  it("gives full throttle when pushed up", () => {
    expect(joystickAxes(0, -STICK_RADIUS)).toEqual({ steer: 0, throttle: 1 });
  });

  it("brakes when pulled down", () => {
    expect(joystickAxes(0, STICK_RADIUS / 2).throttle).toBeLessThan(0);
  });

  it("steers left as positive", () => {
    expect(joystickAxes(-STICK_RADIUS, 0).steer).toBe(1);
  });

  it("curves steering for precision", () => {
    const half = (0.5 * (1 - JOYSTICK_DEAD_ZONE) + JOYSTICK_DEAD_ZONE) * STICK_RADIUS;
    expect(joystickAxes(half, 0).steer).toBeCloseTo(-(0.5 ** STEER_CURVE));
  });

  describe("when dragged past the radius", () => {
    it("clamps to full deflection", () => {
      expect(joystickAxes(STICK_RADIUS * 3, 0).steer).toBe(-1);
    });
  });
});

describe("TouchPad stick", () => {
  it("drives from the drag vector", () => {
    const controls = padWithStick(0, -STICK_RADIUS).poll();
    expect([controls.throttle, controls.steer]).toEqual([1, 0]);
  });

  it("clamps the knob to the radius", () => {
    expect(padWithStick(STICK_RADIUS * 2, 0).stick).toMatchObject({ dx: STICK_RADIUS, dy: 0 });
  });

  describe("when released", () => {
    it("returns to neutral", () => {
      const pad = padWithStick(0, -STICK_RADIUS);
      pad.release(1);
      expect([pad.poll().throttle, pad.stick]).toEqual([0, undefined]);
    });
  });

  describe("with a second finger on the zone", () => {
    it("keeps the first stick", () => {
      const pad = padWithStick(0, -STICK_RADIUS);
      expect(pad.startStick(2, 0, 0)).toBe(false);
      pad.moveStick(2, 0, 500);
      expect(pad.poll().throttle).toBe(1);
    });
  });
});

describe("TouchPad buttons", () => {
  describe("when drift is held", () => {
    it("holds the handbrake", () => {
      const pad = new TouchPad();
      pad.press(5, "drift");
      pad.poll();
      expect(pad.poll().handbrake).toBe(true);
    });
  });

  describe("when nitro is held", () => {
    it("burns on every sample", () => {
      const pad = new TouchPad();
      const sampler = new DriveInputSampler();
      pad.press(5, "nitro");
      const samples = [pad.poll(), pad.poll()].map((controls) => {
        sampler.update(controls);
        return sampler.sample().nitro;
      });
      expect(samples).toEqual([true, true]);
    });
  });

  describe("when nitro is lifted", () => {
    it("stops the burn", () => {
      const pad = new TouchPad();
      pad.press(5, "nitro");
      pad.poll();
      pad.release(5);
      expect(pad.poll().nitroHeld).toBe(false);
    });
  });

  describe("when the page loses focus on nitro", () => {
    it("stops the burn", () => {
      const pad = new TouchPad();
      pad.press(5, "nitro");
      pad.poll();
      pad.releaseAll();
      expect(pad.poll().nitroHeld).toBe(false);
    });
  });

  it("sends useItem once per tap", () => {
    const pad = new TouchPad();
    pad.press(5, "item");
    pad.press(5, "item");
    pad.poll();
    expect([pad.takeCommands(), pad.takeCommands()]).toEqual([["useItem"], []]);
  });

  it("maps pause to the menu", () => {
    const pad = new TouchPad();
    pad.press(6, "pause");
    expect(pad.takeCommands()).toEqual(["menu"]);
  });

  it("drives stick and buttons together", () => {
    const pad = padWithStick(-STICK_RADIUS, 0);
    pad.press(2, "drift");
    expect(pad.poll()).toMatchObject({ steer: 1, handbrake: true });
  });

  describe("when the pointer is cancelled", () => {
    it("releases only that button", () => {
      const pad = new TouchPad();
      pad.press(5, "drift");
      pad.press(6, "nitro");
      pad.release(5);
      pad.poll();
      expect([pad.isPressed("drift"), pad.isPressed("nitro")]).toEqual([false, true]);
    });
  });

  describe("when everything is released", () => {
    it("drops stick, buttons and taps", () => {
      const pad = padWithStick(0, -STICK_RADIUS);
      pad.press(5, "nitro");
      pad.releaseAll();
      expect(pad.poll()).toMatchObject({ throttle: 0, nitroHeld: false });
    });
  });
});

describe("TouchPad arcade layout", () => {
  it("auto-accelerates when enabled", () => {
    expect(arcadePad(true).poll().throttle).toBe(1);
  });

  it("stays neutral on desktop when disabled", () => {
    expect(arcadePad(false).poll().throttle).toBe(0);
    expect(new TouchPad().poll().throttle).toBe(0);
    expect(new TouchPad().layout).toBe("arcade");
  });

  it("brakes and reverses when brake is held", () => {
    const pad = arcadePad(true);
    pad.press(5, "brake");
    expect(pad.poll().throttle).toBe(-1);
    expect(pad.poll().throttle).toBe(-1);
    pad.release(5);
    expect(pad.poll().throttle).toBe(1);
  });

  it("steers left and right with pure horizontal input", () => {
    const left = arcadePad();
    left.press(5, "left");
    expect(left.poll().steer).toBe(1);
    const right = arcadePad();
    right.press(6, "right");
    expect(right.poll().steer).toBe(-1);
  });

  it("uses only the horizontal axis from a stick drag, with no vertical leak", () => {
    const pad = arcadePad(true);
    pad.startStick(1, 100, 200);
    pad.moveStick(1, 100 - STICK_RADIUS, 200 - STICK_RADIUS);
    const controls = pad.poll();
    expect(controls.steer).toBeGreaterThan(0);
    expect(controls.throttle).toBe(1);
    const verticalOnly = arcadePad(true);
    verticalOnly.startStick(1, 100, 200);
    verticalOnly.moveStick(1, 100, 200 - STICK_RADIUS);
    expect(verticalOnly.poll()).toMatchObject({ steer: 0, throttle: 1 });
  });

  it("maps drift to handbrake, nitro to nitroHeld, and bash tap to bash command", () => {
    const pad = arcadePad();
    pad.press(5, "drift");
    pad.press(6, "nitro");
    pad.press(7, "bash");
    expect(pad.poll()).toMatchObject({ handbrake: true, nitroHeld: true });
    expect(pad.takeCommands()).toEqual(["bash"]);
  });

  it("falls back to stick behaviour in stick layout", () => {
    const pad = padWithStick(0, -STICK_RADIUS);
    expect(pad.layout).toBe("stick");
    expect(pad.poll()).toMatchObject({ throttle: 1, steer: 0 });
    pad.setLayout("arcade");
    expect(pad.layout).toBe("arcade");
    expect(pad.stick).toBeUndefined();
    expect(pad.poll().throttle).toBe(0);
  });
});

describe("TouchPad with keyboard", () => {
  const keyboard = (code: string) => keyboardControls(new Set([actionForKey(code)!]));

  it("lets the keyboard drive alone", () => {
    expect(mergeControls(keyboard("KeyW"), new TouchPad().poll()).throttle).toBe(1);
  });

  it("lets the stick drive alone", () => {
    const touch = padWithStick(-STICK_RADIUS, 0).poll();
    expect(mergeControls(keyboard("KeyM"), touch).steer).toBe(1);
  });
});
