import type { DriveInput } from "@taxiworld/shared";

export type Action =
  | "throttle"
  | "brake"
  | "left"
  | "right"
  | "handbrake"
  | "dash"
  | "hop"
  | "startShift"
  | "useItem"
  | "menu"
  | "mute"
  | "camera"
  | "guideArrow";

const KEY_BINDINGS: Readonly<Record<string, Action>> = {
  KeyW: "throttle",
  ArrowUp: "throttle",
  KeyS: "brake",
  ArrowDown: "brake",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  Space: "handbrake",
  ShiftLeft: "dash",
  ShiftRight: "dash",
  KeyE: "hop",
  ControlLeft: "hop",
  ControlRight: "hop",
  Enter: "startShift",
  NumpadEnter: "startShift",
  KeyQ: "useItem",
  Escape: "menu",
  KeyP: "menu",
  KeyM: "mute",
  KeyC: "camera",
  KeyG: "guideArrow",
};

export const GAMEPAD_BUTTONS = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  leftTrigger: 6,
  rightTrigger: 7,
  view: 8,
  start: 9,
} as const;

export const STICK_DEAD_ZONE = 0.15;
export const TRIGGER_DEAD_ZONE = 0.05;

export interface ControlState {
  throttle: number;
  steer: number;
  handbrake: boolean;
  hopHeld: boolean;
  dashHeld: boolean;
  startHeld: boolean;
  itemHeld: boolean;
  cameraHeld: boolean;
}

export interface ControlSource {
  poll(): ControlState;
  takeCommands(): Action[];
}

export interface GamepadReading {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export const NEUTRAL_CONTROLS: ControlState = {
  throttle: 0,
  steer: 0,
  handbrake: false,
  hopHeld: false,
  dashHeld: false,
  startHeld: false,
  itemHeld: false,
  cameraHeld: false,
};

export function actionForKey(code: string): Action | undefined {
  return KEY_BINDINGS[code];
}

export function keyboardControls(held: ReadonlySet<Action>): ControlState {
  const axis = (positive: Action, negative: Action) =>
    (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);
  return {
    throttle: axis("throttle", "brake"),
    steer: axis("left", "right"),
    handbrake: held.has("handbrake"),
    hopHeld: held.has("hop"),
    dashHeld: held.has("dash"),
    startHeld: held.has("startShift"),
    itemHeld: held.has("useItem"),
    cameraHeld: held.has("camera"),
  };
}

export function applyDeadZone(value: number, deadZone: number): number {
  const magnitude = Math.abs(value);
  if (magnitude <= deadZone) return 0;
  const scaled = (Math.min(magnitude, 1) - deadZone) / (1 - deadZone);
  return Math.sign(value) * scaled;
}

export function gamepadControls(pad: GamepadReading): ControlState {
  const button = (index: number) => pad.buttons[index];
  const trigger = (index: number) => applyDeadZone(button(index)?.value ?? 0, TRIGGER_DEAD_ZONE);
  const pressed = (index: number) => button(index)?.pressed ?? false;
  return {
    throttle: trigger(GAMEPAD_BUTTONS.rightTrigger) - trigger(GAMEPAD_BUTTONS.leftTrigger),
    steer: applyDeadZone(-(pad.axes[0] ?? 0), STICK_DEAD_ZONE),
    handbrake: pressed(GAMEPAD_BUTTONS.b),
    hopHeld: pressed(GAMEPAD_BUTTONS.a),
    dashHeld: pressed(GAMEPAD_BUTTONS.x),
    startHeld: pressed(GAMEPAD_BUTTONS.start),
    itemHeld: pressed(GAMEPAD_BUTTONS.y),
    cameraHeld: pressed(GAMEPAD_BUTTONS.view),
  };
}

export function mergeControls(a: ControlState, b: ControlState): ControlState {
  const clampAxis = (value: number) => Math.max(-1, Math.min(1, value));
  return {
    throttle: clampAxis(a.throttle + b.throttle),
    steer: clampAxis(a.steer + b.steer),
    handbrake: a.handbrake || b.handbrake,
    hopHeld: a.hopHeld || b.hopHeld,
    dashHeld: a.dashHeld || b.dashHeld,
    startHeld: a.startHeld || b.startHeld,
    itemHeld: a.itemHeld || b.itemHeld,
    cameraHeld: a.cameraHeld || b.cameraHeld,
  };
}

export class EdgeTrigger {
  private wasHeld = false;
  private latched = false;

  update(held: boolean): void {
    if (held && !this.wasHeld) this.latched = true;
    this.wasHeld = held;
  }

  consume(): boolean {
    const fired = this.latched;
    this.latched = false;
    return fired;
  }
}

export class DriveInputSampler {
  private readonly hop = new EdgeTrigger();
  private readonly dash = new EdgeTrigger();
  private controls: ControlState = NEUTRAL_CONTROLS;

  update(controls: ControlState): void {
    this.controls = controls;
    this.hop.update(controls.hopHeld);
    this.dash.update(controls.dashHeld);
  }

  sample(): DriveInput {
    return {
      throttle: this.controls.throttle,
      steer: this.controls.steer,
      handbrake: this.controls.handbrake,
      hop: this.hop.consume(),
      dash: this.dash.consume(),
    };
  }
}
