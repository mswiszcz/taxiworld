import { WALLET, type LicenceGrade } from "@taxiworld/shared";
import { doubleCoinsNotice, type DoubleCoinsOutcome } from "../game/doubleCoins.ts";
import {
  formatCoins,
  formatMoney,
  formatRank,
  guestKeepPrompt,
  guestLoginHint,
  spokenCoins,
} from "../game/format.ts";
import { easeOut, resultsDone, resultsReveal, type ResultsStage } from "../game/presentation.ts";
import { nextCab, nextCabLine } from "../game/nextCab.ts";
import { resultsPassportLine, type ShiftPassport } from "../game/passportCopy.ts";
import { platform } from "../platform/index.ts";
import { shiftPayoutLines, type Payout } from "../game/wallet.ts";
import type { BannerSlot } from "./bannerSlot.ts";
import { el, setText } from "./dom.ts";
import { videoIcon } from "./icons.ts";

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
  passport: ShiftPassport | undefined;
  shop: { balance: number; owned: ReadonlySet<string> };
}

export interface ResultsCues {
  tick(): void;
  slam(): void;
}

export interface ResultsExtras {
  doubleCoins?: () => Promise<DoubleCoinsOutcome>;
  banner?: BannerSlot;
}

export interface ResultsView {
  card: HTMLElement;
  focus: HTMLElement;
  dispose(): void;
}

const TICK_SECONDS = 0.07;

function walletLines(payout: Payout): HTMLElement[] {
  return [
    ...payout.lines.map((line) =>
      el("span", { class: "results-wallet-line ink" }, `+${line.amount} ${line.label}`),
    ),
    el("span", { class: "results-wallet-total ink" }, `Total ${formatCoins(payout.total)}`),
  ];
}

export function resultsView(
  results: ResultsCard,
  [primary, ...rest]: HTMLElement[],
  cues: ResultsCues,
  extras: ResultsExtras = {},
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
    ...walletLines(payout),
  );
  const keepPrompt = guestKeepPrompt(platform, WALLET.currency);
  const loginHint = guestLoginHint(platform);
  const notice = el("p", { class: "results-notice ink", role: "status" });
  const nextCabNote = el("p", { class: "results-next-cab ink" });
  const showNextCab = (balance: number) => {
    const next = nextCab(balance, results.shop.owned);
    setText(nextCabNote, next ? nextCabLine(next) : "");
    nextCabNote.hidden = !next;
  };
  showNextCab(results.shop.balance);
  let disposed = false;
  const double =
    extras.doubleCoins &&
    doubleCoinsButton(payout.total, extras.doubleCoins, (outcome) => {
      if (disposed) return;
      primary?.focus();
      if (outcome.kind !== "claimed") {
        setText(notice, doubleCoinsNotice(outcome));
        return;
      }
      const doubled = shiftPayoutLines(results.walletEarned, results.payout, payout.total);
      wallet.replaceChildren(...walletLines(doubled));
      showNextCab(outcome.wallet);
      setText(
        notice,
        `Coins doubled! Total ${formatCoins(doubled.total)}. Balance ${formatCoins(outcome.wallet)}.`,
      );
    });
  const spokenWallet = payout.lines.map((line) => `plus ${line.amount} ${line.label}`).join(", ");
  const passportLine = results.passport && resultsPassportLine(results.passport);
  const summary = el(
    "p",
    { class: "sr-only" },
    `Earned ${formatMoney(results.money)}, ${results.fares} fares, ${results.poaches} poaches, rank ${formatRank(results.rank, results.ranked)}, licence grade ${results.grade}. ${spokenWallet}: ${spokenCoins(payout.total)} in total.${passportLine ? ` ${passportLine}.` : ""}`,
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
    nextCabNote,
    passportLine && el("p", { class: "results-passport ink", "aria-hidden": "true" }, passportLine),
    results.guest && keepPrompt && el("p", { class: "results-register ink" }, keepPrompt),
    results.guest
      ? loginHint && el("p", { class: "muted" }, loginHint)
      : el("p", { class: "muted" }, "Saved to your London leaderboard."),
    primary,
    double,
    ...rest,
    extras.doubleCoins && notice,
    extras.banner?.element,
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
    focus: primary ?? card,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frame);
      extras.banner?.dispose();
    },
  };
}

function doubleCoinsButton(
  amount: number,
  watch: () => Promise<DoubleCoinsOutcome>,
  done: (outcome: DoubleCoinsOutcome) => void,
): HTMLButtonElement {
  const button = el(
    "button",
    { type: "button", class: "btn btn-primary results-double" },
    videoIcon("results-double-icon"),
    `Double coins (+${amount})`,
  );
  button.addEventListener("click", async () => {
    button.disabled = true;
    const outcome = await watch();
    button.hidden = true;
    done(outcome);
  });
  return button;
}
