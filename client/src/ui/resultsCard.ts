import { WALLET, type LicenceGrade } from "@taxiworld/shared";
import { formatCoins, formatMoney, formatRank, spokenCoins } from "../game/format.ts";
import { easeOut, resultsDone, resultsReveal, type ResultsStage } from "../game/presentation.ts";
import { shiftPayoutLines } from "../game/wallet.ts";
import { el, setText } from "./dom.ts";

export interface ResultsCard {
  money: number;
  fares: number;
  poaches: number;
  rank: number;
  ranked: number;
  grade: LicenceGrade;
  payout: number;
  walletEarned: number;
  guest: boolean;
}

export interface ResultsCues {
  tick(): void;
  slam(): void;
}

export interface ResultsView {
  card: HTMLElement;
  focus: HTMLElement;
  dispose(): void;
}

const TICK_SECONDS = 0.07;

export function resultsView(
  results: ResultsCard,
  buttons: HTMLElement[],
  cues: ResultsCues,
): ResultsView {
  const value = (stage: ResultsStage) => el("dd", { class: `ink results-${stage}` });
  const money = value("money");
  const fares = value("fares");
  const poaches = value("poaches");
  const rank = value("rank");
  const stat = (label: string, node: HTMLElement) =>
    el("div", { class: "results-stat" }, el("dt", {}, label), node);
  const stats = {
    money: stat("Earned", money),
    fares: stat("Fares", fares),
    poaches: stat("Poaches", poaches),
    rank: stat("Rank", rank),
  };
  const grade = el(
    "div",
    { class: "results-grade" },
    el("span", { class: "grade-burst", "aria-hidden": "true" }),
    el(
      "span",
      { class: `grade-big grade-${results.grade} ink`, "aria-hidden": "true" },
      results.grade,
    ),
    el("span", { class: "results-grade-label ink" }, "Licence"),
  );
  const payout = shiftPayoutLines(results.walletEarned, results.payout);
  const wallet = el(
    "div",
    { class: "results-wallet", "aria-hidden": "true" },
    ...payout.lines.map((line) =>
      el("span", { class: "results-wallet-line ink" }, `+${line.amount} ${line.label}`),
    ),
    el("span", { class: "results-wallet-total ink" }, `Total ${formatCoins(payout.total)}`),
  );
  const spokenWallet = payout.lines.map((line) => `plus ${line.amount} ${line.label}`).join(", ");
  const summary = el(
    "p",
    { class: "sr-only" },
    `Earned ${formatMoney(results.money)}, ${results.fares} fares, ${results.poaches} poaches, rank ${formatRank(results.rank, results.ranked)}, licence grade ${results.grade}. ${spokenWallet}: ${spokenCoins(payout.total)} in total.`,
  );
  const card = el(
    "div",
    {
      class: "panel modal-card results-card",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "results-title",
    },
    el("p", { class: "results-kicker ink", "aria-hidden": "true" }, "Meter off"),
    el("h2", { id: "results-title", class: "results-title ink" }, "Shift complete!"),
    summary,
    el(
      "div",
      { class: "results-body", "aria-hidden": "true" },
      grade,
      el("dl", { class: "results" }, stats.money, stats.fares, stats.poaches, stats.rank),
    ),
    wallet,
    results.guest &&
      el("p", { class: "results-register ink" }, `Register to keep your ${WALLET.currency}`),
    results.guest
      ? el("p", { class: "muted" }, "Playing as a guest. Log in from the garage to keep scores.")
      : el("p", { class: "muted" }, "Saved to your London leaderboard."),
    ...buttons,
  );

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const started = performance.now();
  let frame = 0;
  let lastTick = 0;
  let slammed = false;

  const render = (elapsed: number) => {
    const reveal = (stage: ResultsStage) => resultsReveal(stage, elapsed);
    for (const stage of ["money", "fares", "poaches", "rank"] as const) {
      stats[stage].classList.toggle("is-shown", reveal(stage).shown);
    }
    const counting = (stage: ResultsStage, target: number) =>
      target * easeOut(reveal(stage).progress);
    setText(money, formatMoney(counting("money", results.money)));
    setText(fares, String(Math.round(counting("fares", results.fares))));
    setText(poaches, String(Math.round(counting("poaches", results.poaches))));
    setText(rank, formatRank(results.rank, results.ranked));
    wallet.classList.toggle("is-shown", reveal("rank").shown);
    const gradeShown = reveal("grade").shown;
    grade.classList.toggle("is-shown", gradeShown);
    if (gradeShown && !slammed) {
      slammed = true;
      if (!reduced) cues.slam();
    }
    const moneyReveal = reveal("money");
    if (
      !reduced &&
      moneyReveal.shown &&
      moneyReveal.progress < 1 &&
      elapsed - lastTick > TICK_SECONDS
    ) {
      lastTick = elapsed;
      cues.tick();
    }
  };

  const loop = () => {
    const elapsed = (performance.now() - started) / 1000;
    render(elapsed);
    if (!resultsDone(elapsed)) frame = requestAnimationFrame(loop);
  };

  if (reduced) render(Infinity);
  else loop();
  card.classList.toggle("is-staged", !reduced);

  return {
    card,
    focus: buttons[0] ?? card,
    dispose: () => cancelAnimationFrame(frame),
  };
}
