export interface CapsLockKeyEvent {
  code: string;
  repeat?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  getModifierState?: (key: string) => boolean;
}

/**
 * Normalizes CapsLock toggle detection across macOS (which fires keydown when
 * engaging CapsLock and only keyup when disengaging it) and Windows/Linux
 * (which fire keydown + keyup on every press).
 */
export class CapsLockToggle {
  private lastDownMod = false;
  private sawKeyDownSinceUp = false;

  onKeyDown(event: CapsLockKeyEvent): boolean {
    if (
      event.code !== "CapsLock" ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return false;
    }
    this.lastDownMod = Boolean(event.getModifierState?.("CapsLock"));
    this.sawKeyDownSinceUp = true;
    return true;
  }

  onKeyUp(event: CapsLockKeyEvent): boolean {
    if (event.code !== "CapsLock") return false;
    const mod = Boolean(event.getModifierState?.("CapsLock"));
    const toggled = !this.sawKeyDownSinceUp || (mod === false && this.lastDownMod === true);
    this.sawKeyDownSinceUp = false;
    this.lastDownMod = mod;
    return toggled;
  }

  reset(): void {
    this.sawKeyDownSinceUp = false;
  }
}
