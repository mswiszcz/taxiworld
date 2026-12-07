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
import { HOME_LABELS } from "./garageLabels.ts";
import { leaderboardPanel } from "./leaderboard.ts";

export interface GaragePanels {
  element: HTMLElement;
  show(entry: PanelEntry | undefined): void;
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
}): GaragePanels {
  const title = el("h3", { class: "garage-panel-title", id: "garage-panel-title" });
  const body = el("div", { class: "garage-panel-body" });
  const element = el(
    "section",
    {
      class: "garage-panel",
      id: "garage-panel",
      tabindex: 0,
      "aria-labelledby": "garage-panel-title",
    },
    title,
    body,
  );
  let shown: PanelEntry | undefined;
  let challenges: Promise<ChallengesResponse> | undefined;
  let passport: Promise<PassportResponse> | undefined;
  let board: HTMLElement | undefined;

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
    show(entry) {
      element.hidden = !entry;
      if (entry === shown) return;
      shown = entry;
      if (!entry) return body.replaceChildren();
      setText(title, HOME_LABELS[entry]);
      body.replaceChildren(...fill(entry));
    },
  };
}
