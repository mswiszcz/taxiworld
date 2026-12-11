import {
  EdgeTrigger,
  actionForKey,
  gamepadControls,
  keyboardControls,
  mergeControls,
  NEUTRAL_CONTROLS,
  type Action,
  type ControlSource,
  type ControlState,
} from "./mapping.ts";

const COMMANDS: ReadonlySet<Action> = new Set([
  "startShift",
  "useItem",
  "bash",
  "menu",
  "minimap",
  "fullMap",
  "camera",
  "guideArrow",
]);

export class Controls {
  private readonly held = new Set<Action>();
  private readonly tapped = new Set<Action>();
  private readonly commands: Action[] = [];
  private readonly padStart = new EdgeTrigger();
  private readonly padItem = new EdgeTrigger();
  private readonly padBash = new EdgeTrigger();
  private readonly padCamera = new EdgeTrigger();

  constructor(
    private readonly sources: readonly ControlSource[] = [],
    private readonly target: Window = window,
  ) {
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.onBlur);
  }

  poll(): ControlState {
    const keyboard = keyboardControls(new Set([...this.held, ...this.tapped]));
    this.tapped.clear();
    const pad = this.gamepad();
    this.padStart.update(pad.startHeld);
    if (this.padStart.consume()) this.commands.push("startShift");
    this.padItem.update(pad.itemHeld);
    if (this.padItem.consume()) this.commands.push("useItem");
    this.padBash.update(pad.bashHeld);
    if (this.padBash.consume()) this.commands.push("bash");
    this.padCamera.update(pad.cameraHeld);
    if (this.padCamera.consume()) this.commands.push("camera");
    return this.sources.reduce(
      (merged, source) => mergeControls(merged, source.poll()),
      mergeControls(keyboard, pad),
    );
  }

  takeCommands(): Action[] {
    return [...this.commands.splice(0), ...this.sources.flatMap((source) => source.takeCommands())];
  }

  dispose(): void {
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("blur", this.onBlur);
  }

  private gamepad(): ControlState {
    const pads = navigator.getGamepads?.() ?? [];
    const pad = pads.find((candidate) => candidate?.connected);
    return pad ? gamepadControls(pad) : NEUTRAL_CONTROLS;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const action = actionForKey(event.code);
    if (!action || (isInteractive(event.target) && action !== "menu")) return;
    event.preventDefault();
    if (event.repeat) return;
    if (COMMANDS.has(action)) this.commands.push(action);
    this.held.add(action);
    this.tapped.add(action);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const action = actionForKey(event.code);
    if (action) this.held.delete(action);
  };

  private readonly onBlur = (): void => {
    this.held.clear();
  };
}

function isInteractive(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement
  );
}
