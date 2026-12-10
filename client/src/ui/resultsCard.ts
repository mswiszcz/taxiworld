import {
  EMPTY_PROGRESS,
  ITEMS,
  nextLicenceGrade,
  nextTierForRep,
  nextUnlockTeaser,
  tierForRep,
  tierSpec,
  type CarId,
  type ChallengesResponse,
  type GarageTier,
  type LicenceGrade,
  type OwnerProgress,
} from "@taxiworld/shared";
import {
  doubleCoinsNotice,
  podiumBoostNotice,
  type DoubleCoinsOutcome,
  type PodiumBoostOutcome,
} from "../game/doubleCoins.ts";
import {
  formatCoins,
  formatMoney,
  formatRank,
  guestKeepPrompt,
  guestLoginHint,
  spokenCoins,
} from "../game/format.ts";
import { easeOut, resultsDone, resultsReveal, type ResultsStage } from "../game/presentation.ts";
import {
  doubleCoinsGoalLabel,
  nextCab,
  nextCabLine,
  podiumBoostGoalLabel,
} from "../game/nextCab.ts";
import { resultsPassportLine, type ShiftPassport } from "../game/passportCopy.ts";
import { platform } from "../platform/index.ts";
import { shiftPayoutLines, type Payout } from "../game/wallet.ts";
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
  repEarned?: number;
  tierBefore?: number;
  tierAfter?: number;
  firstShiftBonus?: number;
  coinBoostBonus?: number;
  testDrive?: boolean;
  guest: boolean;
  passport: ShiftPassport | undefined;
  shop: { balance: number; owned: ReadonlySet<string>; progress?: OwnerProgress };
}

export interface ResultsCues {
  tick(): void;
  slam(): void;
}

export interface ResultsTestDrive {
  car: CarId;
  name: string;
  perkName?: string;
  run: () => Promise<"started" | "unavailable" | "failed">;
}

export interface ResultsExtras {
  doubleCoins?: () => Promise<DoubleCoinsOutcome>;
  podiumBoost?: () => Promise<PodiumBoostOutcome>;
  testDrive?: ResultsTestDrive;
  challenges?: Promise<ChallengesResponse | undefined>;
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
  const bonusExtras = {
    firstShiftBonus: results.firstShiftBonus,
    coinBoostBonus: results.coinBoostBonus,
  };
  const payout = shiftPayoutLines(results.walletEarned, results.payout, bonusExtras);
  const wallet = el(
    "div",
    { class: "results-wallet", "aria-hidden": "true" },
    ...walletLines(payout),
  );
  const nextGrade = nextLicenceGrade(results.money);
  const gradeProgressPct = nextGrade
    ? Math.min(
        100,
        Math.max(
          0,
          ((results.money - nextGrade.floor) / Math.max(1, nextGrade.target - nextGrade.floor)) *
            100,
        ),
      )
    : 100;
  const nextGradeBar = nextGrade
    ? el(
        "div",
        { class: "results-next-grade", "aria-hidden": "true" },
        el(
          "div",
          { class: "results-next-grade-head" },
          el("span", {}, `${formatMoney(nextGrade.remaining)} more for Grade ${nextGrade.grade}`),
          el(
            "span",
            { class: "results-next-grade-target" },
            `${formatMoney(results.money)} / ${formatMoney(nextGrade.target)}`,
          ),
        ),
        el(
          "div",
          { class: "results-progress-track" },
          el("span", {
            class: "results-progress-fill",
            style: `width:${gradeProgressPct.toFixed(1)}%`,
          }),
        ),
      )
    : el(
        "p",
        { class: "results-next-grade-top ink", "aria-hidden": "true" },
        "Top licence S earned!",
      );
  const keepPrompt = guestKeepPrompt(platform);
  const loginHint = guestLoginHint(platform);
  const notice = el("p", { class: "results-notice ink", role: "status" });
  const nextCabNote = el("p", { class: "results-next-cab ink" });
  const showNextCab = (balance: number) => {
    const next = nextCab(balance, results.shop.owned, results.shop.progress);
    setText(nextCabNote, next ? nextCabLine(next) : "");
    nextCabNote.hidden = !next;
  };
  showNextCab(results.shop.balance);
  const progress =
    results.shop.progress ?? (results.repEarned !== undefined ? EMPTY_PROGRESS : undefined);
  let repBox: HTMLElement | null = null;
  if (progress) {
    const currentTier = tierForRep(progress.rep);
    const nextTier = nextTierForRep(progress.rep);
    const pct = nextTier
      ? Math.min(
          100,
          Math.max(
            0,
            ((progress.rep - currentTier.minRep) /
              Math.max(1, nextTier.minRep - currentTier.minRep)) *
              100,
          ),
        )
      : 100;
    const tierUp =
      results.tierAfter !== undefined &&
      results.tierBefore !== undefined &&
      results.tierAfter > results.tierBefore;
    const promoted =
      tierUp && results.tierAfter ? tierSpec(results.tierAfter as GarageTier) : undefined;
    const teaser = nextUnlockTeaser(progress, results.shop.owned);
    repBox = el(
      "div",
      { class: "results-rep", "aria-hidden": "true" },
      promoted
        ? el(
            "p",
            { class: "results-tier-up ink" },
            `TIER UP! ${promoted.badge} ${promoted.name} — ${promoted.tagline}`,
          )
        : null,
      el(
        "div",
        { class: "results-rep-head" },
        el(
          "span",
          { class: "results-rep-badge" },
          results.repEarned !== undefined && results.repEarned > 0
            ? `+${results.repEarned} Street Rep`
            : `${currentTier.badge} ${currentTier.name}`,
        ),
        el(
          "span",
          { class: "results-next-grade-target" },
          nextTier
            ? `${progress.rep} / ${nextTier.minRep} REP`
            : `${currentTier.badge} ${currentTier.name}`,
        ),
      ),
      el(
        "div",
        { class: "results-progress-track" },
        el("span", {
          class: "results-progress-fill results-rep-fill",
          style: `width:${pct.toFixed(1)}%`,
        }),
      ),
      teaser ? el("p", { class: "results-rep-teaser" }, `Next unlock: ${teaser.headline}`) : null,
    );
  }
  let disposed = false;
  const challengeBox = el("div", { class: "results-challenges", hidden: true });
  if (extras.challenges) {
    void extras.challenges.then((data) => {
      if (disposed || !data || data.daily.goals.length === 0) return;
      challengeBox.hidden = false;
      challengeBox.replaceChildren(
        el("p", { class: "results-challenges-title" }, "Daily challenges"),
        ...data.daily.goals.slice(0, 3).map((goal) => {
          const capped = Math.min(goal.progress, goal.target);
          const pct = goal.target > 0 ? Math.min(100, (capped / goal.target) * 100) : 0;
          return el(
            "div",
            { class: `results-challenge${goal.done ? " is-done" : ""}` },
            el(
              "div",
              { class: "results-challenge-row" },
              el("span", { class: "results-challenge-text" }, goal.text),
              el(
                "span",
                { class: "results-challenge-meta" },
                goal.done ? "DONE" : `${capped}/${goal.target} · +${goal.reward}◉`,
              ),
            ),
            el(
              "div",
              { class: "results-progress-track" },
              el("span", { class: "results-progress-fill", style: `width:${pct.toFixed(1)}%` }),
            ),
          );
        }),
      );
    });
  }
  const doubleLabel = extras.podiumBoost
    ? podiumBoostGoalLabel(
        payout.total,
        results.shop.balance,
        results.shop.owned,
        results.shop.progress,
      )
    : doubleCoinsGoalLabel(
        payout.total,
        results.shop.balance,
        results.shop.owned,
        results.shop.progress,
      );
  const applyDoubleCoins = (walletBalance: number) => {
    const doubled = shiftPayoutLines(results.walletEarned, results.payout, {
      ...bonusExtras,
      adBonus: payout.total,
    });
    wallet.replaceChildren(...walletLines(doubled));
    showNextCab(walletBalance);
    return doubled;
  };
  const double = extras.podiumBoost
    ? rewardCoinsButton(doubleLabel, extras.podiumBoost, (outcome) => {
        if (disposed) return;
        primary?.focus();
        if (outcome.kind !== "claimed") {
          setText(notice, podiumBoostNotice(outcome));
          return;
        }
        applyDoubleCoins(outcome.wallet);
        setText(
          notice,
          `Coins doubled & Charged Start ready! Next round: 2× Coins + ${ITEMS[outcome.startItem].name}. Balance ${formatCoins(outcome.wallet)}.`,
        );
      })
    : extras.doubleCoins &&
      rewardCoinsButton(doubleLabel, extras.doubleCoins, (outcome) => {
        if (disposed) return;
        primary?.focus();
        if (outcome.kind !== "claimed") {
          setText(notice, doubleCoinsNotice(outcome));
          return;
        }
        const doubled = applyDoubleCoins(outcome.wallet);
        setText(
          notice,
          `Coins doubled! Total ${formatCoins(doubled.total)}. Balance ${formatCoins(outcome.wallet)}.`,
        );
      });
  const testDriveBtn =
    extras.testDrive &&
    !results.testDrive &&
    testDriveButton(
      extras.testDrive.name,
      extras.testDrive.perkName,
      extras.testDrive.run,
      (outcome) => {
        if (disposed) return;
        if (outcome === "unavailable") setText(notice, "No ad available right now");
        else if (outcome === "failed") setText(notice, "Couldn't start test drive right now.");
      },
    );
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
    results.testDrive &&
      el(
        "p",
        { class: "results-testdrive-note ink" },
        "Test drive complete · Buy this cab in the Garage!",
      ),
    summary,
    el(
      "div",
      { class: "results-body", "aria-hidden": "true" },
      grade,
      el("dl", { class: "results" }, stats.money, stats.fares, stats.poaches, stats.rank),
    ),
    nextGradeBar,
    repBox,
    wallet,
    nextCabNote,
    challengeBox,
    passportLine && el("p", { class: "results-passport ink", "aria-hidden": "true" }, passportLine),
    results.guest && keepPrompt && el("p", { class: "results-register ink" }, keepPrompt),
    results.guest
      ? loginHint && el("p", { class: "muted" }, loginHint)
      : el("p", { class: "muted" }, "Saved to your London leaderboard."),
    primary,
    double,
    testDriveBtn,
    ...rest,
    (extras.podiumBoost || extras.doubleCoins || extras.testDrive) && notice,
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
    },
  };
}

function rewardCoinsButton<T>(
  label: string,
  watch: () => Promise<T>,
  done: (outcome: T) => void,
): HTMLButtonElement {
  const button = el(
    "button",
    { type: "button", class: "btn btn-reward results-double" },
    videoIcon("results-double-icon"),
    label,
  );
  button.addEventListener("click", async () => {
    button.disabled = true;
    const outcome = await watch();
    button.hidden = true;
    done(outcome);
  });
  return button;
}

function testDriveButton(
  name: string,
  perkName: string | undefined,
  watch: () => Promise<"started" | "unavailable" | "failed">,
  done: (outcome: "started" | "unavailable" | "failed") => void,
): HTMLButtonElement {
  const button = el(
    "button",
    { type: "button", class: "btn btn-reward results-testdrive" },
    videoIcon("results-double-icon"),
    `Free test drive: ${name}${perkName ? ` · ${perkName}` : ""}`,
  );
  button.addEventListener("click", async () => {
    button.disabled = true;
    const outcome = await watch();
    if (outcome !== "started") button.disabled = false;
    else button.hidden = true;
    done(outcome);
  });
  return button;
}
