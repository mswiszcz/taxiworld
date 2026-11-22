import {
  CARS,
  DRIVERS,
  LEADERBOARD_PERIODS,
  type LeaderboardEntry,
  type LeaderboardPeriod,
} from "@taxiworld/shared";
import { fetchLeaderboard } from "../app/api.ts";
import { formatMoney } from "../game/format.ts";
import { el } from "./dom.ts";

const PERIOD_LABELS: Record<LeaderboardPeriod, string> = {
  day: "Day",
  week: "Week",
  all: "All time",
};

export function renderLeaderboard(
  entries: readonly LeaderboardEntry[],
  highlight?: string,
): HTMLElement {
  if (entries.length === 0) {
    return el("p", { class: "muted" }, "No shifts logged yet. Be the first!");
  }
  const rows = entries.map((entry, index) =>
    el(
      "tr",
      { class: entry.username === highlight ? "is-me" : undefined },
      el("td", {}, String(index + 1)),
      el(
        "td",
        {},
        el("span", { class: "board-name" }, entry.username),
        el(
          "span",
          { class: "board-ride" },
          `${DRIVERS[entry.driver]?.name ?? entry.driver} · ${CARS[entry.car]?.name ?? entry.car}`,
        ),
      ),
      el("td", { class: "num" }, formatMoney(entry.money)),
      el("td", { class: "num" }, String(entry.fares)),
      el(
        "td",
        { class: "grade-cell" },
        el("span", { class: `grade grade-${entry.grade}` }, entry.grade),
      ),
    ),
  );
  return el(
    "table",
    { class: "leaderboard" },
    el(
      "thead",
      {},
      el(
        "tr",
        {},
        el("th", { scope: "col" }, "#"),
        el("th", { scope: "col" }, "Driver"),
        el("th", { scope: "col", class: "num" }, "Money"),
        el("th", { scope: "col", class: "num" }, "Fares"),
        el("th", { scope: "col" }, el("abbr", { title: "Licence grade" }, "Lic.")),
      ),
    ),
    el("tbody", {}, ...rows),
  );
}

export function leaderboardPanel(highlight: string | undefined): HTMLElement {
  const body = el("div", { class: "leaderboard-body", role: "tabpanel", id: "board-panel" });
  const tabs = LEADERBOARD_PERIODS.map((period) =>
    el(
      "button",
      {
        type: "button",
        role: "tab",
        class: "tab",
        id: `board-tab-${period}`,
        "aria-controls": "board-panel",
      },
      PERIOD_LABELS[period],
    ),
  );
  let request = 0;

  function select(index: number): void {
    const period = LEADERBOARD_PERIODS[index]!;
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    body.setAttribute("aria-labelledby", `board-tab-${period}`);
    body.replaceChildren(el("p", { class: "muted" }, "Loading…"));
    const current = ++request;
    fetchLeaderboard("london", period)
      .then((entries) => {
        if (current === request) body.replaceChildren(renderLeaderboard(entries, highlight));
      })
      .catch(() => {
        if (current === request) {
          body.replaceChildren(el("p", { class: "muted" }, "Leaderboard unavailable right now."));
        }
      });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(index));
    tab.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step === 0) return;
      const next = (index + step + tabs.length) % tabs.length;
      select(next);
      tabs[next]!.focus();
    });
  });
  select(0);

  return el(
    "section",
    { class: "panel leaderboard-panel", "aria-labelledby": "board-title" },
    el("h2", { id: "board-title" }, "Top drivers · London"),
    el("div", { class: "tabs", role: "tablist", "aria-label": "Leaderboard period" }, ...tabs),
    body,
    el("p", { class: "muted board-note" }, "Accounts only. Guests show on the live board in-game."),
  );
}
