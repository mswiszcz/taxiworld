import {
  CHAOS_ORBS,
  CHAOS_ORB_KINDS,
  ITEM_COLORS,
  ITEM_IDS,
  ITEM_TIERS,
  ITEMS,
  type ChaosOrbKind,
  type ItemId,
  type ItemTier,
} from "@taxiworld/shared";
import { el, setText } from "../ui/dom.ts";
import { itemIcon } from "../ui/icons.ts";
import type { DevBridge, DevPowerState } from "./devBridge.ts";

const REFRESH_MS = 250;

const TIER_LABELS: Record<ItemTier, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
};

function summarizePowers(state: DevPowerState | undefined): string {
  if (!state) return "No active drive session.\nStart a match or Solo shift to test powers.";
  const slot = state.item ? ITEMS[state.item].name : "Empty";
  const effects =
    state.effects.length > 0
      ? state.effects.map((e) => `${e.kind} (${e.remaining.toFixed(1)}s)`).join(", ")
      : "None";
  const orbLine = state.chaosOrb
    ? `${CHAOS_ORBS[state.chaosOrb.kind].name} (${state.chaosOrb.phase}, ${state.chaosOrb.remaining.toFixed(1)}s)`
    : "None";
  return `Slot    ${slot}\nFare    ${state.hasFare ? "Carrying" : "Empty"}\nActive  ${effects}\nOrb     ${orbLine}`;
}

export function powerToolsPanel(
  bridge: Pick<DevBridge, "powers" | "onChange">,
  onToast: (message: string, ok?: boolean) => void,
): { element: HTMLElement; refresh(): void } {
  let mode: "trigger" | "grant" = "trigger";
  let orbMode: "spawn" | "trigger" = "spawn";

  const triggerBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "true" },
    "Trigger Now",
  );
  const grantBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "false" },
    "Grant to Slot (Q)",
  );
  const clearBtn = el("button", { type: "button", class: "dev-btn" }, "Clear Effects");
  const nitroBtn = el("button", { type: "button", class: "dev-btn" }, "Fill Nitro");
  const spawnOrbModeBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "true" },
    "Spawn Live Orb",
  );
  const triggerOrbModeBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "false" },
    "Trigger Orb Now",
  );
  const readout = el("pre", { class: "dev-readout" });

  const powerButtons: HTMLButtonElement[] = [];

  const syncMode = (): void => {
    triggerBtn.setAttribute("aria-pressed", String(mode === "trigger"));
    grantBtn.setAttribute("aria-pressed", String(mode === "grant"));
  };

  const syncOrbMode = (): void => {
    spawnOrbModeBtn.setAttribute("aria-pressed", String(orbMode === "spawn"));
    triggerOrbModeBtn.setAttribute("aria-pressed", String(orbMode === "trigger"));
  };

  const requireController = () => {
    const controller = bridge.powers();
    if (!controller) onToast("Start a drive first", false);
    return controller;
  };

  triggerBtn.addEventListener("click", () => {
    mode = "trigger";
    syncMode();
  });
  grantBtn.addEventListener("click", () => {
    mode = "grant";
    syncMode();
  });
  spawnOrbModeBtn.addEventListener("click", () => {
    orbMode = "spawn";
    syncOrbMode();
  });
  triggerOrbModeBtn.addEventListener("click", () => {
    orbMode = "trigger";
    syncOrbMode();
  });
  clearBtn.addEventListener("click", () => {
    const controller = requireController();
    if (!controller) return;
    controller.clear();
    onToast("Cleared active powers & slot", true);
  });
  nitroBtn.addEventListener("click", () => {
    const controller = requireController();
    if (!controller) return;
    controller.fillNitro();
    onToast("Filled nitro to 100%", true);
  });

  const makePowerButton = (item: ItemId): HTMLButtonElement => {
    const button = el(
      "button",
      { type: "button", class: "dev-btn dev-power-btn", "data-item": item },
      itemIcon(item, "dev-power-icon"),
      el("span", {}, ITEMS[item].name),
    );
    button.style.borderLeftColor = ITEM_COLORS[item];
    button.addEventListener("click", () => {
      const controller = requireController();
      if (!controller) return;
      if (mode === "trigger") {
        controller.trigger(item);
        onToast(`Triggered ${ITEMS[item].name}`, true);
      } else {
        controller.grant(item);
        onToast(`Granted ${ITEMS[item].name} (Q)`, true);
      }
    });
    powerButtons.push(button);
    return button;
  };

  const tierSections = ITEM_TIERS.map((tier) => {
    const buttons = ITEM_IDS.filter((item) => ITEMS[item].tier === tier).map(makePowerButton);
    return el(
      "section",
      { class: "dev-section" },
      el("h3", {}, TIER_LABELS[tier]),
      el("div", { class: "dev-power-grid" }, ...buttons),
    );
  });

  const makeOrbButton = (orb: ChaosOrbKind): HTMLButtonElement => {
    const spec = CHAOS_ORBS[orb];
    const button = el(
      "button",
      { type: "button", class: "dev-btn dev-power-btn", "data-orb": orb },
      el("span", {}, `${spec.icon} ${spec.name}`),
    );
    button.style.borderLeftColor = spec.color;
    button.addEventListener("click", () => {
      const controller = requireController();
      if (!controller) return;
      if (orbMode === "spawn") {
        controller.spawnOrb(orb);
        onToast(`Spawned ${spec.name} Orb`, true);
      } else {
        controller.triggerOrb(orb);
        onToast(`Triggered ${spec.name} Orb`, true);
      }
    });
    powerButtons.push(button);
    return button;
  };

  const chaosOrbSection = el(
    "section",
    { class: "dev-section" },
    el("h3", {}, "Chaos Orbs (Global)"),
    el("div", { class: "dev-actions" }, spawnOrbModeBtn, triggerOrbModeBtn),
    el("div", { class: "dev-power-grid" }, ...CHAOS_ORB_KINDS.map(makeOrbButton)),
  );

  const element = el(
    "div",
    {},
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Power Test Controls"),
      el("div", { class: "dev-actions" }, triggerBtn, grantBtn, clearBtn, nitroBtn),
    ),
    el("section", { class: "dev-section" }, el("h3", {}, "Live State"), readout),
    chaosOrbSection,
    ...tierSections,
  );

  const refresh = (): void => {
    const controller = bridge.powers();
    const hasSession = controller !== undefined;
    setText(readout, summarizePowers(controller?.state()));
    clearBtn.disabled = !hasSession;
    nitroBtn.disabled = !hasSession;
    for (const button of powerButtons) button.disabled = !hasSession;
  };

  bridge.onChange(refresh);
  setInterval(() => {
    if (!element.isConnected || element.closest?.(".dev-panel[hidden]")) return;
    refresh();
  }, REFRESH_MS);
  refresh();

  return { element, refresh };
}
