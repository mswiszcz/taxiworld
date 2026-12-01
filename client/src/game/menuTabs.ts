export const MENU_TABS = ["howTo", "controls", "settings"] as const;
export type MenuTab = (typeof MENU_TABS)[number];

export const MENU_TAB_LABELS: Readonly<Record<MenuTab, string>> = {
  howTo: "How to play",
  controls: "Controls",
  settings: "Settings",
};

export function tabForKey(current: MenuTab, key: string): MenuTab | undefined {
  const index = MENU_TABS.indexOf(current);
  const last = MENU_TABS.length - 1;
  const targets: Readonly<Record<string, number>> = {
    ArrowRight: index === last ? 0 : index + 1,
    ArrowLeft: index === 0 ? last : index - 1,
    Home: 0,
    End: last,
  };
  const target = targets[key];
  return target === undefined ? undefined : MENU_TABS[target];
}
