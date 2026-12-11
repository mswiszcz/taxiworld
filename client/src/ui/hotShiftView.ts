import {
  CARS,
  type HotShiftLeaderboardEntry,
  type HotShiftMedalId,
  type HotShiftStatus,
} from "@taxiworld/shared";
import { formatCoins, formatMoney } from "../game/format.ts";
import { el } from "./dom.ts";

export interface HotShiftPanelOptions {
  highlight?: string;
  onPlay: () => void;
}

const MEDAL_EMOJI: Record<HotShiftMedalId, string> = {
  bronze: "🥉",
  silver: "🥈",
  gold: "🥇",
  ace: "🏆",
};

function renderHotShiftBoard(
  entries: readonly HotShiftLeaderboardEntry[],
  highlight?: string,
): HTMLElement {
  if (entries.length === 0) {
    return el("p", { class: "muted" }, "No runs logged today yet. Set the benchmark!");
  }
  return el(
    "table",
    { class: "leaderboard hot-shift-board" },
    el(
      "thead",
      {},
      el(
        "tr",
        {},
        el("th", { scope: "col" }, "#"),
        el("th", { scope: "col" }, "Driver"),
        el("th", { scope: "col", class: "num" }, "Money"),
        el("th", { scope: "col" }, "Medal"),
      ),
    ),
    el(
      "tbody",
      {},
      ...entries.map((entry, index) =>
        el(
          "tr",
          { class: entry.username === highlight ? "is-me" : undefined },
          el("td", {}, String(index + 1)),
          el(
            "td",
            {},
            el("span", { class: "board-name" }, entry.username),
            el("span", { class: "board-ride" }, CARS[entry.car]?.name ?? entry.car),
          ),
          el("td", { class: "num" }, formatMoney(entry.money)),
          el("td", {}, entry.medal ? MEDAL_EMOJI[entry.medal] : "—"),
        ),
      ),
    ),
  );
}

export function renderHotShiftPanel(
  status: HotShiftStatus,
  entries: readonly HotShiftLeaderboardEntry[],
  options: HotShiftPanelOptions,
): HTMLElement[] {
  const earned = new Set(status.medals);
  const playBtn = el(
    "button",
    { type: "button", class: "btn btn-primary hot-shift-play-btn" },
    status.attempts > 0 ? "Retry Daily Hot Shift" : "Play Daily Hot Shift",
  );
  playBtn.addEventListener("click", () => options.onPlay());

  const medalCards = el(
    "ol",
    { class: "hot-shift-medals", "aria-label": "Daily Hot Shift medals" },
    ...status.allMedals.map((medal) => {
      const done = earned.has(medal.id);
      return el(
        "li",
        { class: `hot-shift-medal${done ? " is-earned" : ""}` },
        el("span", { class: "hot-shift-medal-icon", "aria-hidden": "true" }, MEDAL_EMOJI[medal.id]),
        el("strong", {}, medal.name),
        el("span", { class: "hot-shift-medal-target" }, formatMoney(medal.minMoney)),
        el(
          "span",
          { class: "hot-shift-medal-reward" },
          done ? "✓ Paid" : `+${formatCoins(medal.coins)}`,
        ),
      );
    }),
  );

  const summary = el(
    "div",
    { class: "hot-shift-summary" },
    el(
      "div",
      {},
      el("p", { class: "hot-shift-seed" }, `Daily Seed · ${status.day} · Westminster`),
      el(
        "p",
        { class: "muted hot-shift-best" },
        status.attempts > 0
          ? `Best today: ${formatMoney(status.bestMoney)}${status.bestGrade ? ` (Grade ${status.bestGrade})` : ""} · ${status.attempts} run${status.attempts === 1 ? "" : "s"}`
          : "Fixed spawn, identical customers, solo seeded run.",
      ),
    ),
    playBtn,
  );

  return [
    el(
      "p",
      { class: "muted garage-note" },
      "Same UTC seed for every driver. Hit medal targets once per day for bonus Cab Coins & Rush Pass XP.",
    ),
    summary,
    medalCards,
    el(
      "section",
      { class: "garage-group" },
      el("h3", {}, "Today's Hot Shift Leaderboard"),
      renderHotShiftBoard(entries, options.highlight),
    ),
  ];
}
