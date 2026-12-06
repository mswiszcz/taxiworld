export type MenuFeature = "items" | "nextShift" | "retry" | "guideArrow" | "minimap";
export type MenuSetting = "view" | "guideArrow" | "sound";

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
  features: ["items", "nextShift", "guideArrow", "minimap"],
  note: "The meter keeps running for everyone else.",
  exit: "Back to garage",
};

export const SCHOOL_MENU: MenuContext = {
  features: ["retry"],
  note: "The lesson clock is stopped.",
  exit: "Leave lesson",
};

const KEYBOARD_CONTROLS: readonly ControlRow[] = [
  { action: "Drive", keys: "W A S D / arrows · RT/LT + stick" },
  { action: "Handbrake", keys: "Space · B" },
  { action: "Crazy Dash", keys: "Shift · X" },
  { action: "Use item", keys: "Q · Y", needs: "items" },
  { action: "Next shift", keys: "Enter · Start", needs: "nextShift" },
  { action: "Retry lesson", keys: "R", needs: "retry" },
  { action: "Menu", keys: "Esc / P" },
  { action: "Camera view", keys: "C · View" },
  { action: "Guide arrow", keys: "G", needs: "guideArrow" },
  { action: "Map size", keys: "M", needs: "minimap" },
];

const TOUCH_CONTROLS: readonly ControlRow[] = [
  { action: "Drive", keys: "Left thumb: drag anywhere on the left half" },
  { action: "Handbrake", keys: "Hold DRIFT" },
  { action: "Crazy Dash", keys: "Tap DASH" },
  { action: "Use item", keys: "Tap ITEM", needs: "items" },
  { action: "Menu", keys: "Pause button, top right" },
];

const SETTINGS: readonly SettingRow[] = [
  { setting: "view" },
  { setting: "guideArrow", needs: "guideArrow" },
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

export function menuSettings(context: MenuContext): MenuSetting[] {
  return offered(SETTINGS, context).map((row) => row.setting);
}
