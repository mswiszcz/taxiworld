import {
  DEFAULT_QUICK_CHAT_WHEEL,
  QUICK_CHAT_IDS,
  QUICK_CHAT_WHEEL_SIZE,
  sanitiseQuickChatWheel,
  type QuickChatId,
} from "@taxiworld/shared";

export const WHEEL_SLOTS = QUICK_CHAT_WHEEL_SIZE;
export const WHEEL_DEAD_ZONE_PX = 24;

const ALL_EMOTES: ReadonlySet<string> = new Set(QUICK_CHAT_IDS);

export function resolveQuickChatWheel(
  wheel: readonly QuickChatId[] | null | undefined,
  owned?: ReadonlySet<string>,
): QuickChatId[] {
  return sanitiseQuickChatWheel(wheel, owned ?? ALL_EMOTES);
}

export function slotFromOffset(
  dx: number,
  dy: number,
  deadZone = WHEEL_DEAD_ZONE_PX,
): number | undefined {
  if (Math.hypot(dx, dy) < deadZone) return undefined;
  const step = (Math.PI * 2) / WHEEL_SLOTS;
  // Offset by +pi/2 so slot 0 sits at 12 o'clock and advances clockwise.
  const angle = Math.atan2(dy, dx) + Math.PI / 2 + step / 2;
  const wrapped = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(wrapped / step) % WHEEL_SLOTS;
}

export function slotPosition(index: number, radius: number): { x: number; y: number } {
  const angle = (index * Math.PI * 2) / WHEEL_SLOTS - Math.PI / 2;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
  };
}

export function digitToSlot(code: string): number | undefined {
  const match = /^(?:Digit|Numpad)([1-8])$/.exec(code);
  if (!match) return undefined;
  return Number(match[1]) - 1;
}

export class QuickChatState {
  open = false;
  hovered: number | undefined = undefined;
  held = false;
  latched = false;
  private slots: readonly QuickChatId[];

  constructor(slots: readonly QuickChatId[] = DEFAULT_QUICK_CHAT_WHEEL) {
    this.slots = slots.length === WHEEL_SLOTS ? [...slots] : [...DEFAULT_QUICK_CHAT_WHEEL];
  }

  onKeyDownT(): void {
    if (!this.open) {
      this.open = true;
      this.held = true;
      this.latched = false;
      this.hovered = undefined;
      return;
    }
    if (this.latched) {
      this.close();
    }
  }

  onKeyUpT(): QuickChatId | undefined {
    if (!this.open || !this.held) return undefined;
    this.held = false;
    if (this.hovered !== undefined) {
      const picked = this.slots[this.hovered];
      this.close();
      return picked;
    }
    this.latched = true;
    return undefined;
  }

  hover(index: number | undefined): void {
    if (!this.open) return;
    if (index === undefined || (index >= 0 && index < WHEEL_SLOTS)) {
      this.hovered = index;
    }
  }

  pick(index: number): QuickChatId | undefined {
    if (index < 0 || index >= WHEEL_SLOTS) return undefined;
    const picked = this.slots[index];
    this.close();
    return picked;
  }

  close(): void {
    this.open = false;
    this.held = false;
    this.latched = false;
    this.hovered = undefined;
  }
}
