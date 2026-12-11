import type { TouchLayout } from "../input/touchPad.ts";
import type { CameraView } from "./cameraView.ts";

export interface MenuSettings {
  view: CameraView;
  gps?: boolean;
  partyGpsOff?: boolean;
  guideArrow?: boolean;
  colorblind?: boolean;
  touchLayout?: TouchLayout;
}

export type MenuFeature =
  "items" | "quickChat" | "nextShift" | "retry" | "gps" | "guideArrow" | "minimap";
export type MenuSetting = "view" | "gps" | "guideArrow" | "colorblind" | "sound" | "touchLayout";

export const PARTY_GPS_NOTE = "Off for this party";
const NEEDS_GPS_NOTE = "Needs GPS";

export interface MenuContext {
  features: readonly MenuFeature[];
  note: string;
  exit: string;
}

interface ControlRow {
  action: string;
  keys: string;
  needs?: MenuFeature;
}

interface SettingRow {
  setting: MenuSetting;
  needs?: MenuFeature;
}

export const MATCH_MENU: MenuContext = {
  features: ["items", "quickChat", "nextShift", "gps", "guideArrow", "minimap"],
  note: "The meter keeps running for everyone else.",
  exit: "Back to garage",
};

export const SCHOOL_MENU: MenuContext = {
  features: ["retry"],
  note: "The lesson clock is stopped.",
  exit: "Leave lesson",
};

export const SOLO_MENU: MenuContext = {
  features: ["items", "quickChat", "gps", "guideArrow", "minimap"],
  note: "Practice mode · 0 Cab Coins.",
  exit: "Back to garage",
};

const KEYBOARD_CONTROLS: readonly ControlRow[] = [
  { action: "Drive", keys: "W A S D / arrows · RT/LT + stick" },
  { action: "Drift / Air stunt", keys: "Space · B (tap in air)" },
  { action: "Nitro", keys: "Hold Shift · X" },
  { action: "Bash / Yoink", keys: "F · A", needs: "items" },
  { action: "Use item", keys: "E · Y", needs: "items" },
  { action: "Quick chat", keys: "Hold Q", needs: "quickChat" },
  { action: "Next shift", keys: "Enter · Start", needs: "nextShift" },
  { action: "Retry lesson", keys: "R", needs: "retry" },
  { action: "Menu", keys: "Esc / P" },
  { action: "Camera view", keys: "C · View" },
  { action: "Guide arrow", keys: "G", needs: "guideArrow" },
  { action: "Minimap mode", keys: "N", needs: "minimap" },
  { action: "Full map", keys: "M", needs: "minimap" },
];

const TOUCH_CONTROLS: readonly ControlRow[] = [
  { action: "Drive", keys: "Auto-accelerate · Left/Right steer" },
  { action: "Brake / reverse", keys: "Hold BRAKE" },
  { action: "Drift / Air stunt", keys: "Hold DRIFT · Tap FLIP in air" },
  { action: "Nitro", keys: "Hold NITRO" },
  { action: "Bash / Yoink", keys: "Tap YOINK", needs: "items" },
  { action: "Use item", keys: "Tap ITEM", needs: "items" },
  { action: "Menu", keys: "Pause button, top right" },
];

const SETTINGS: readonly SettingRow[] = [
  { setting: "view" },
  { setting: "gps", needs: "gps" },
  { setting: "guideArrow", needs: "guideArrow" },
  { setting: "colorblind" },
  { setting: "sound" },
];

function offered<T extends { needs?: MenuFeature }>(rows: readonly T[], context: MenuContext): T[] {
  return rows.filter((row) => !row.needs || context.features.includes(row.needs));
}

export function controlRows(context: MenuContext, touch: boolean): [string, string][] {
  return offered(touch ? TOUCH_CONTROLS : KEYBOARD_CONTROLS, context).map((row) => [
    row.action,
    row.keys,
  ]);
}

export function menuSettings(context: MenuContext, touch = false): MenuSetting[] {
  const settings = offered(SETTINGS, context).map((row) => row.setting);
  return touch ? [...settings, "touchLayout"] : settings;
}

export function arrowHold(settings: Pick<MenuSettings, "gps" | "partyGpsOff">): string | undefined {
  if (settings.partyGpsOff) return PARTY_GPS_NOTE;
  if (settings.gps === false) return NEEDS_GPS_NOTE;
  return undefined;
}
