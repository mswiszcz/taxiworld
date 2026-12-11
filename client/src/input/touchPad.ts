import { NEUTRAL_CONTROLS, type Action, type ControlSource, type ControlState } from "./mapping.ts";

export const STICK_RADIUS = 60;
export const JOYSTICK_DEAD_ZONE = 0.12;
export const STEER_CURVE = 1.4;

export type TouchLayout = "arcade" | "stick";

export type TouchButton =
  "left" | "right" | "brake" | "drift" | "nitro" | "item" | "bash" | "pause";

const BUTTON_COMMANDS: Partial<Record<TouchButton, Action>> = {
  item: "useItem",
  bash: "bash",
  pause: "menu",
};

export interface Stick {
  originX: number;
  originY: number;
  dx: number;
  dy: number;
}

export interface JoystickAxes {
  steer: number;
  throttle: number;
}

export function clampToRadius(dx: number, dy: number, radius: number): [number, number] {
  const length = Math.hypot(dx, dy);
  if (length <= radius) return [dx, dy];
  const scale = radius / length;
  return [dx * scale, dy * scale];
}

export function joystickAxes(dx: number, dy: number, radius = STICK_RADIUS): JoystickAxes {
  const [cx, cy] = clampToRadius(dx, dy, radius);
  const x = cx / radius;
  const y = cy / radius;
  const magnitude = Math.hypot(x, y);
  if (magnitude <= JOYSTICK_DEAD_ZONE) return { steer: 0, throttle: 0 };
  const scale = (magnitude - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE) / magnitude;
  const sx = x * scale;
  const sy = y * scale;
  return {
    steer: -Math.sign(sx) * Math.abs(sx) ** STEER_CURVE || 0,
    throttle: -sy || 0,
  };
}

function horizontalSteer(dx: number, radius = STICK_RADIUS): number {
  const clamped = Math.max(-radius, Math.min(radius, dx));
  const x = clamped / radius;
  const magnitude = Math.abs(x);
  if (magnitude <= JOYSTICK_DEAD_ZONE) return 0;
  const rescaled = (magnitude - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE);
  return -Math.sign(x) * rescaled ** STEER_CURVE || 0;
}

export class TouchPad implements ControlSource {
  private currentLayout: TouchLayout;
  private readonly enabledFn: () => boolean;
  private stickPointer: number | undefined;
  private stickState: Stick | undefined;
  private readonly pressed = new Map<number, TouchButton>();
  private readonly tapped = new Set<TouchButton>();
  private readonly commands: Action[] = [];

  constructor(options: { layout?: TouchLayout; enabled?: () => boolean } = {}) {
    this.currentLayout = options.layout ?? "arcade";
    this.enabledFn = options.enabled ?? (() => false);
  }

  get layout(): TouchLayout {
    return this.currentLayout;
  }

  setLayout(layout: TouchLayout): void {
    this.currentLayout = layout;
    this.releaseAll();
  }

  get stick(): Stick | undefined {
    return this.stickState;
  }

  startStick(pointer: number, x: number, y: number): boolean {
    if (this.stickPointer !== undefined || this.pressed.has(pointer)) return false;
    this.stickPointer = pointer;
    this.stickState = { originX: x, originY: y, dx: 0, dy: 0 };
    return true;
  }

  moveStick(pointer: number, x: number, y: number): void {
    const stick = this.stickState;
    if (pointer !== this.stickPointer || !stick) return;
    [stick.dx, stick.dy] = clampToRadius(x - stick.originX, y - stick.originY, STICK_RADIUS);
  }

  press(pointer: number, button: TouchButton): void {
    if (pointer === this.stickPointer || this.pressed.has(pointer)) return;
    this.pressed.set(pointer, button);
    this.tapped.add(button);
    const command = BUTTON_COMMANDS[button];
    if (command) this.commands.push(command);
  }

  release(pointer: number): void {
    if (pointer === this.stickPointer) {
      this.stickPointer = undefined;
      this.stickState = undefined;
    }
    this.pressed.delete(pointer);
  }

  releaseAll(): void {
    this.stickPointer = undefined;
    this.stickState = undefined;
    this.pressed.clear();
    this.tapped.clear();
  }

  isPressed(button: TouchButton): boolean {
    return [...this.pressed.values()].includes(button);
  }

  poll(): ControlState {
    const held = new Set([...this.pressed.values(), ...this.tapped]);
    this.tapped.clear();
    if (this.currentLayout === "stick") {
      const axes = this.stickState
        ? joystickAxes(this.stickState.dx, this.stickState.dy)
        : undefined;
      return {
        ...NEUTRAL_CONTROLS,
        throttle: axes?.throttle ?? 0,
        steer: axes?.steer ?? 0,
        handbrake: held.has("drift"),
        nitroHeld: held.has("nitro"),
      };
    }
    const left = held.has("left");
    const right = held.has("right");
    let steer = 0;
    if (left && !right) steer = 1;
    else if (right && !left) steer = -1;
    else if (this.stickState) steer = horizontalSteer(this.stickState.dx);
    const throttle = held.has("brake") ? -1 : this.enabledFn() ? 1 : 0;
    return {
      ...NEUTRAL_CONTROLS,
      throttle,
      steer,
      handbrake: held.has("drift"),
      nitroHeld: held.has("nitro"),
    };
  }

  takeCommands(): Action[] {
    return this.commands.splice(0);
  }
}
