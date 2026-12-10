import type {
  ChallengeBoard,
  ChallengesResponse,
  CityId,
  PassportResponse,
} from "@taxiworld/shared";
import { fetchChallenges, fetchPassport } from "../app/api.ts";
import {
  challengeRow,
  endsIn,
  passportView,
  STAMP_STATE_TEXT,
  type PassportTile,
  type StampState,
} from "../game/garage.ts";
import type { PanelEntry } from "../game/garageMenu.ts";
import { el, setText } from "./dom.ts";
import { PANEL_ICONS, PANEL_LABELS, SCHOOL_ICON, WHEEL_ICON, icon } from "./garageLabels.ts";
import { videoIcon } from "./icons.ts";
import { leaderboardPanel } from "./leaderboard.ts";

export interface GaragePanels {
  element: HTMLElement;
  show(entry: PanelEntry | undefined, tabs?: readonly PanelEntry[]): void;
  setPerks(perks: {
    wheelFree?: boolean;
    coinBoostShifts?: number;
    challengeReady?: boolean;
    busy?: boolean;
  }): void;
  focusOwner(): HTMLElement;
  containsNav(target: Element | null): boolean;
}

const STAMP_MARKS: Record<StampState, string> = { empty: "○", stamped: "●", gold: "★" };

function board(title: string, data: ChallengeBoard): HTMLElement {
  const rows = data.goals.map((goal) => {
    const row = challengeRow(goal);
    const percent = Math.round(row.fraction * 100);
    return el(
      "li",
      { class: `garage-challenge${row.done ? " is-done" : ""}` },
      el("span", { class: "garage-challenge-text" }, row.text),
      el(
        "span",
        {
          class: "garage-progress",
          role: "progressbar",
          "aria-label": row.text,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": percent,
          "aria-valuetext": row.progress,
        },
        el("span", { class: "garage-progress-fill", style: `width:${percent}%` }),
      ),
      el(
        "span",
        { class: "garage-challenge-meta" },
        el("span", {}, row.progress),
        el("span", { class: "garage-reward" }, row.done ? "Done · paid" : row.reward),
      ),
    );
  });
  return el(
    "section",
    { class: "garage-group" },
    el(
      "h3",
      {},
      title,
      el("span", { class: "garage-ends" }, ` · ${endsIn(data.endsAt, new Date())}`),
    ),
    el("ol", { class: "garage-challenges" }, ...rows),
  );
}

function stampTile(tile: PassportTile): HTMLElement {
  return el(
    "li",
    { class: `garage-stamp is-${tile.state}`, title: tile.label },
    el("span", { class: "garage-stamp-mark", "aria-hidden": "true" }, STAMP_MARKS[tile.state]),
    el("span", { class: "garage-stamp-name" }, tile.name),
    el("span", { class: "sr-only" }, `: ${STAMP_STATE_TEXT[tile.state]}`),
  );
}

function passportPage(response: PassportResponse): HTMLElement[] {
  const page = passportView(response);
  return [
    el("p", { class: "muted garage-note" }, page.rewards),
    el(
      "section",
      { class: "garage-group" },
      el(
        "h3",
        {},
        "London",
        el("span", { class: "garage-ends" }, ` · ${page.progress} · ${page.gold} gold`),
      ),
      el("ol", { class: "garage-passport" }, ...page.tiles.map(stampTile)),
    ),
  ];
}

function challengesPage(response: ChallengesResponse): HTMLElement[] {
  return [
    el("p", { class: "muted garage-note" }, "Same goals for every driver. Paid on completion."),
    board("Daily", response.daily),
    board("Weekly", response.weekly),
  ];
}

export function garagePanels(options: {
  token: () => string | undefined;
  city: CityId;
  highlight: string | undefined;
  message: (error: unknown) => string;
  party: boolean;
  school: boolean;
  portalAds?: boolean;
  onPickTab: (entry: PanelEntry) => void;
  onOpenWheel?: () => void;
  onClaimCoinBoost?: () => Promise<void>;
  onStartSchool?: () => void;
}): GaragePanels {
  const title = el(
    "h3",
    { class: "garage-panel-title", id: "garage-panel-title" },
    "Rewards & Goals",
  );
  const wheelBadge = el("span", { class: "perk-badge", hidden: true }, "FREE");
  const wheelBtn = el(
    "button",
    { type: "button", class: "btn garage-panel-action", hidden: true },
    icon(WHEEL_ICON),
    "Daily Wheel",
    wheelBadge,
  );
  const boostBtn = el(
    "button",
    { type: "button", class: "btn btn-reward garage-panel-action", hidden: true },
    videoIcon("results-double-icon"),
    "2× Coins (2 shifts)",
  );
  const boostBadge = el("span", { class: "perk-active-badge", hidden: true });
  const schoolBtn = el(
    "button",
    { type: "button", class: "btn garage-panel-action", hidden: true },
    icon(SCHOOL_ICON),
    "Driving School",
  );
  const actionsRow = el(
    "div",
    { class: "garage-panel-actions", hidden: true },
    wheelBtn,
    boostBtn,
    boostBadge,
    schoolBtn,
  );
  const tabButtons = new Map<PanelEntry, HTMLButtonElement>();
  const challengeDot = el("span", { class: "garage-tab-dot", "aria-hidden": "true", hidden: true });
  for (const tab of ["challenges", "passport", "leaderboard"] as const) {
    const button = el(
      "button",
      {
        type: "button",
        role: "tab",
        id: `garage-panel-tab-${tab}`,
        class: "garage-panel-tab",
        "aria-controls": "garage-panel-body",
      },
      icon(PANEL_ICONS[tab]),
      el("span", {}, PANEL_LABELS[tab]),
      tab === "challenges" ? challengeDot : null,
    );
    button.addEventListener("click", () => options.onPickTab(tab));
    tabButtons.set(tab, button);
  }
  const tabBar = el(
    "div",
    {
      class: "garage-panel-tabs",
      role: "tablist",
      "aria-label": "Rewards & Goals sections",
      "aria-orientation": "horizontal",
    },
    ...tabButtons.values(),
  );
  const body = el("div", {
    class: "garage-panel-body",
    id: "garage-panel-body",
    role: "tabpanel",
  });
  const element = el(
    "section",
    {
      class: "garage-panel",
      id: "garage-panel",
      tabindex: 0,
      "aria-labelledby": "garage-panel-title",
    },
    el("div", { class: "garage-panel-head" }, title, actionsRow),
    tabBar,
    body,
  );
  let shown: PanelEntry | undefined;
  let activeTabs: readonly PanelEntry[] = ["challenges", "passport", "leaderboard"];
  let challenges: Promise<ChallengesResponse> | undefined;
  let passport: Promise<PassportResponse> | undefined;
  let board: HTMLElement | undefined;
  let wheelFree = false;
  let coinBoostShifts = 0;
  let challengeReady = false;
  let busy = false;

  function renderActions(): void {
    const token = options.token();
    const canWheel = Boolean(token && options.onOpenWheel);
    const canBoost = Boolean(
      token && options.portalAds && options.onClaimCoinBoost && coinBoostShifts <= 0,
    );
    const showBoostBadge = coinBoostShifts > 0;
    const canSchool = Boolean(!options.party && options.school && options.onStartSchool);
    wheelBtn.hidden = !canWheel;
    wheelBtn.classList.toggle("is-free", wheelFree);
    wheelBtn.disabled = busy;
    wheelBadge.hidden = !wheelFree;
    boostBtn.hidden = !canBoost;
    boostBtn.disabled = busy;
    boostBadge.hidden = !showBoostBadge;
    if (showBoostBadge) {
      setText(
        boostBadge,
        `⚡ 2× Coins (${coinBoostShifts} shift${coinBoostShifts === 1 ? "" : "s"} left)`,
      );
    }
    schoolBtn.hidden = !canSchool;
    schoolBtn.disabled = busy;
    challengeDot.hidden = !challengeReady;
    actionsRow.hidden = !canWheel && !canBoost && !showBoostBadge && !canSchool;
  }

  wheelBtn.addEventListener("click", () => options.onOpenWheel?.());
  boostBtn.addEventListener("click", () => {
    if (busy || !options.onClaimCoinBoost) return;
    boostBtn.disabled = true;
    void options.onClaimCoinBoost().finally(() => renderActions());
  });
  schoolBtn.addEventListener("click", () => {
    if (!busy) options.onStartSchool?.();
  });

  function load<T>(
    entry: PanelEntry,
    pending: Promise<T>,
    page: (response: T) => HTMLElement[],
    forget: () => void,
  ): void {
    pending
      .then((response) => {
        if (shown === entry) body.replaceChildren(...page(response));
      })
      .catch((error: unknown) => {
        forget();
        if (shown === entry)
          body.replaceChildren(el("p", { class: "muted" }, options.message(error)));
      });
  }

  function fill(entry: PanelEntry): HTMLElement[] {
    if (entry === "leaderboard") {
      board ??= leaderboardPanel(options.highlight);
      return [board];
    }
    const token = options.token();
    if (!token) {
      const text =
        entry === "passport"
          ? "Drive a shift to start your passport."
          : "Drive a shift to start tracking challenges.";
      return [el("p", { class: "muted" }, text)];
    }
    if (entry === "passport") {
      passport ??= fetchPassport(token, options.city);
      load(entry, passport, passportPage, () => (passport = undefined));
      return [el("p", { class: "muted" }, "Loading passport…")];
    }
    challenges ??= fetchChallenges(token);
    load(entry, challenges, challengesPage, () => (challenges = undefined));
    return [el("p", { class: "muted" }, "Loading challenges…")];
  }

  return {
    element,
    setPerks(perks) {
      if (perks.wheelFree !== undefined) wheelFree = perks.wheelFree;
      if (perks.coinBoostShifts !== undefined) coinBoostShifts = perks.coinBoostShifts;
      if (perks.challengeReady !== undefined) challengeReady = perks.challengeReady;
      if (perks.busy !== undefined) busy = perks.busy;
      renderActions();
    },
    focusOwner() {
      return (shown && tabButtons.get(shown)) ?? element;
    },
    containsNav(target) {
      return Boolean(target && (target === element || tabBar.contains(target)));
    },
    show(entry, tabs = activeTabs) {
      activeTabs = tabs;
      element.hidden = !entry;
      renderActions();
      for (const [tab, button] of tabButtons) {
        const available = tabs.includes(tab);
        const selected = tab === entry;
        button.hidden = !available;
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
      if (entry === shown) return;
      shown = entry;
      if (!entry) return body.replaceChildren();
      body.setAttribute("aria-labelledby", `garage-panel-tab-${entry}`);
      body.replaceChildren(...fill(entry));
    },
  };
}
