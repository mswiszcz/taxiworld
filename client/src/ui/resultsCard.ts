import {
  CARS,
  EMPTY_PROGRESS,
  HOT_SHIFT_MEDALS,
  ITEMS,
  nextLicenceGrade,
  nextTierForRep,
  tierForRep,
  tierSpec,
  type CarId,
  type ChallengesResponse,
  type GarageTier,
  type HotShiftShiftSummary,
  type LicenceGrade,
  type OwnerProgress,
  type PodiumEntry,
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
import { PODIUM_SLOTS, podiumDisplayOrder } from "../game/podiumLayout.ts";
import { doubleCoinsGoalLabel, nextCab, podiumBoostGoalLabel } from "../game/nextCab.ts";
import { resultsPassportLine, type ShiftPassport } from "../game/passportCopy.ts";
import { POLAROID_HEIGHT, POLAROID_WIDTH, type ShiftPhoto } from "../game/shiftPhotos.ts";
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
  hotShift?: HotShiftShiftSummary;
  solo?: { mode: "rookie" | "solo" };
  podium?: readonly PodiumEntry[];
  selfNet?: number;
  guest: boolean;
  passport: ShiftPassport | undefined;
  photos?: readonly ShiftPhoto[];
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

export interface ResultsCallout {
  text: string;
  tone: "tier" | "best" | "near";
}

export interface ResultsGoal {
  label: string;
  meta: string;
  percent: number;
  ready: boolean;
}

export type RewardedCtaKind = "podiumBoost" | "doubleCoins" | "testDrive" | "none";

const TICK_SECONDS = 0.07;
const DOUBLE_COINS_MIN_PAYOUT = 30;

export function resultsCallout(results: ResultsCard): ResultsCallout {
  const tierUp =
    results.tierAfter !== undefined &&
    results.tierBefore !== undefined &&
    results.tierAfter > results.tierBefore;
  const promoted =
    tierUp && results.tierAfter ? tierSpec(results.tierAfter as GarageTier) : undefined;
  if (promoted) {
    return {
      text: `TIER UP! ${promoted.badge} ${promoted.name} — ${promoted.tagline}`,
      tone: "tier",
    };
  }
  const nextGrade = nextLicenceGrade(results.money);
  if (!nextGrade) {
    return { text: "TOP LICENCE S EARNED!", tone: "best" };
  }
  if (results.rank === 1 && results.ranked > 1) {
    return {
      text: `1ST PLACE! · Only ${formatMoney(nextGrade.remaining)} from Grade ${nextGrade.grade}`,
      tone: "best",
    };
  }
  return {
    text: `Only ${formatMoney(nextGrade.remaining)} away from Grade ${nextGrade.grade}!`,
    tone: "near",
  };
}

export function closestGoal(
  results: ResultsCard,
  balance = results.shop.balance,
): ResultsGoal | null {
  const next = nextCab(balance, results.shop.owned, results.shop.progress);
  if (next) {
    if (next.short === 0) {
      return {
        label: `Ready to buy: ${next.name}!`,
        meta: formatCoins(next.price),
        percent: 100,
        ready: true,
      };
    }
    return {
      label: `Next Cab: ${next.name}`,
      meta: `${next.short} more`,
      percent: Math.min(100, Math.max(0, (balance / Math.max(1, next.price)) * 100)),
      ready: false,
    };
  }
  const progress =
    results.shop.progress ?? (results.repEarned !== undefined ? EMPTY_PROGRESS : undefined);
  if (progress) {
    const currentTier = tierForRep(progress.rep);
    const nextTier = nextTierForRep(progress.rep);
    if (nextTier) {
      const pct = Math.min(
        100,
        Math.max(
          0,
          ((progress.rep - currentTier.minRep) /
            Math.max(1, nextTier.minRep - currentTier.minRep)) *
            100,
        ),
      );
      return {
        label: `Next Rank: ${nextTier.badge} ${nextTier.name}`,
        meta: `${progress.rep} / ${nextTier.minRep} REP`,
        percent: pct,
        ready: false,
      };
    }
  }
  const nextGrade = nextLicenceGrade(results.money);
  if (!nextGrade) return null;
  const pct = Math.min(
    100,
    Math.max(
      0,
      ((results.money - nextGrade.floor) / Math.max(1, nextGrade.target - nextGrade.floor)) * 100,
    ),
  );
  return {
    label: `Grade ${nextGrade.grade}`,
    meta: `${formatMoney(results.money)} / ${formatMoney(nextGrade.target)}`,
    percent: pct,
    ready: false,
  };
}

export function chooseRewardedCta(
  payoutTotal: number,
  balance: number,
  owned: ReadonlySet<string>,
  progress: OwnerProgress | undefined,
  extras: ResultsExtras,
  wasTestDrive = false,
  isSolo = false,
): RewardedCtaKind {
  if (isSolo) return "none";
  const coinOffer = extras.podiumBoost ? "podiumBoost" : extras.doubleCoins ? "doubleCoins" : null;
  const next = nextCab(balance, owned, progress);
  const unlocksCab = Boolean(next && next.short > 0 && next.short <= payoutTotal);
  const canTestDrive = Boolean(extras.testDrive && !wasTestDrive);
  if (coinOffer && (unlocksCab || payoutTotal >= DOUBLE_COINS_MIN_PAYOUT || !canTestDrive)) {
    return coinOffer;
  }
  if (canTestDrive) return "testDrive";
  return "none";
}

function walletLines(payout: Payout, repEarned?: number): HTMLElement[] {
  return [
    ...payout.lines.map((line) =>
      el("span", { class: "results-wallet-line ink" }, `+${line.amount} ${line.label}`),
    ),
    el("span", { class: "results-wallet-total ink" }, `Total ${formatCoins(payout.total)}`),
    ...(repEarned !== undefined && repEarned > 0
      ? [el("span", { class: "results-rep-pill" }, `+${repEarned} Rep`)]
      : []),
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
    rank: stat("Rank", rank),
    fares: stat("Fares", fares),
    poaches: stat("Poaches", poaches),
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
  const solo = results.solo;
  const bonusExtras = {
    firstShiftBonus: results.firstShiftBonus,
    coinBoostBonus: results.coinBoostBonus,
    medalCoins: results.hotShift?.medalCoins,
  };
  const payout = shiftPayoutLines(results.walletEarned, results.payout, bonusExtras);
  const wallet = el(
    "div",
    { class: "results-wallet", "aria-hidden": "true" },
    ...(solo
      ? [el("span", { class: "results-wallet-line ink" }, "Practice mode · 0 Cab Coins")]
      : walletLines(payout, results.repEarned)),
  );
  const callout = resultsCallout(results);
  const calloutBox = el(
    "p",
    { class: "results-callout ink", "data-tone": callout.tone, "aria-hidden": "true" },
    callout.text,
  );
  const goalBox = el("div", { class: "results-goal", "aria-hidden": "true" });
  const renderGoal = (balance: number) => {
    if (solo) {
      goalBox.hidden = true;
      return goalBox.replaceChildren();
    }
    const goal = closestGoal(results, balance);
    goalBox.hidden = !goal;
    goalBox.classList.toggle("is-ready", Boolean(goal?.ready));
    if (!goal) return goalBox.replaceChildren();
    goalBox.replaceChildren(
      el(
        "div",
        { class: "results-goal-head" },
        el("span", {}, goal.label),
        el("span", { class: "results-goal-meta" }, goal.meta),
      ),
      el(
        "div",
        { class: "results-progress-track" },
        el("span", {
          class: "results-progress-fill",
          style: `width:${goal.percent.toFixed(1)}%`,
        }),
      ),
    );
  };
  renderGoal(results.shop.balance);

  const keepPrompt = guestKeepPrompt(platform);
  const loginHint = guestLoginHint(platform);
  const footnoteText = solo
    ? "Practice mode does not award Cab Coins or leaderboard score."
    : results.hotShift
      ? "Saved to today's Daily Hot Shift leaderboard."
      : results.guest
        ? [keepPrompt, loginHint].filter(Boolean).join(" · ")
        : "Saved to your London leaderboard.";
  const notice = el("p", { class: "results-notice ink", role: "status" });

  let disposed = false;
  const challengePill = el("p", { class: "results-challenges-pill", hidden: true });
  if (extras.challenges) {
    void extras.challenges.then((data) => {
      if (disposed || !data) return;
      const doneCount = data.daily.goals.filter((goal) => goal.done).length;
      if (doneCount <= 0) return;
      challengePill.hidden = false;
      setText(challengePill, `✓ ${doneCount} daily challenge${doneCount === 1 ? "" : "s"} done!`);
    });
  }

  const ctaKind = chooseRewardedCta(
    payout.total,
    results.shop.balance,
    results.shop.owned,
    results.shop.progress,
    extras,
    Boolean(results.testDrive),
    Boolean(solo),
  );
  const applyDoubleCoins = (walletBalance: number) => {
    const doubled = shiftPayoutLines(results.walletEarned, results.payout, {
      ...bonusExtras,
      adBonus: payout.total,
    });
    wallet.replaceChildren(...walletLines(doubled, results.repEarned));
    renderGoal(walletBalance);
    return doubled;
  };
  let rewardButton: HTMLButtonElement | null = null;
  if (ctaKind === "podiumBoost" && extras.podiumBoost) {
    const label = podiumBoostGoalLabel(
      payout.total,
      results.shop.balance,
      results.shop.owned,
      results.shop.progress,
    );
    rewardButton = rewardCoinsButton(label, extras.podiumBoost, (outcome) => {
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
    });
  } else if (ctaKind === "doubleCoins" && extras.doubleCoins) {
    const label = doubleCoinsGoalLabel(
      payout.total,
      results.shop.balance,
      results.shop.owned,
      results.shop.progress,
    );
    rewardButton = rewardCoinsButton(label, extras.doubleCoins, (outcome) => {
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
  } else if (ctaKind === "testDrive" && extras.testDrive && !results.testDrive) {
    rewardButton = testDriveButton(
      extras.testDrive.name,
      extras.testDrive.perkName,
      extras.testDrive.run,
      (outcome) => {
        if (disposed) return;
        if (outcome === "unavailable") setText(notice, "No ad available right now");
        else if (outcome === "failed") setText(notice, "Couldn't start test drive right now.");
      },
    );
  }

  const spokenWallet = payout.lines.map((line) => `plus ${line.amount} ${line.label}`).join(", ");
  const passportLine = results.passport && resultsPassportLine(results.passport);
  const summary = el(
    "p",
    { class: "sr-only" },
    `Earned ${formatMoney(results.money)}, ${results.fares} fares, ${results.poaches} poaches, rank ${formatRank(results.rank, results.ranked)}, licence grade ${results.grade}. ${callout.text} ${spokenWallet}: ${spokenCoins(payout.total)} in total.${passportLine ? ` ${passportLine}.` : ""}`,
  );
  const hasPodium = Boolean(results.podium && results.podium.length > 0);
  const pinnedPhotos = results.photos?.slice(0, 2) ?? [];
  const hasPhotos = pinnedPhotos.length > 0;
  const photosPanel = hasPhotos
    ? el(
        "div",
        { class: "results-photos", role: "region", "aria-label": "Shift snapshots" },
        ...pinnedPhotos.map((photo, index) => {
          const canvas = el("canvas", {
            class: "results-polaroid-canvas",
            width: String(POLAROID_WIDTH),
            height: String(POLAROID_HEIGHT),
          }) as HTMLCanvasElement;
          const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
          if (ctx) ctx.drawImage(photo.canvas, 0, 0, POLAROID_WIDTH, POLAROID_HEIGHT);
          return el(
            "figure",
            { class: `results-polaroid is-shot-${index} is-kind-${photo.kind}` },
            el("span", { class: "results-polaroid-pin", "aria-hidden": "true" }),
            canvas,
            el("figcaption", { class: "sr-only" }, `${photo.headline} — ${photo.subline}`),
          );
        }),
      )
    : undefined;
  const podiumStrip =
    results.podium && results.podium.length > 0
      ? el(
          "div",
          { class: "results-podium-strip", "aria-label": "Top 3 drivers" },
          ...podiumDisplayOrder(results.podium).map(({ entry, rank: place }) => {
            const slot = PODIUM_SLOTS[place - 1]!;
            const self = results.selfNet !== undefined && entry.net === results.selfNet;
            return el(
              "div",
              { class: `podium-chip is-rank-${place}${self ? " is-self" : ""}` },
              el("span", { class: "podium-medal ink" }, slot.medal),
              el("span", { class: "podium-driver" }, self ? `${entry.name} (YOU)` : entry.name),
              el("span", { class: "podium-car muted" }, CARS[entry.car].name),
              el("span", { class: "podium-money ink" }, formatMoney(entry.money)),
            );
          }),
        )
      : undefined;
  const hotShiftMedals = results.hotShift
    ? (() => {
        const earned = new Set(results.hotShift.medals);
        const fresh = new Set(results.hotShift.newMedals);
        return el(
          "div",
          { class: "results-hotshift-medals", "aria-label": "Daily Hot Shift medals" },
          ...HOT_SHIFT_MEDALS.map((medal) =>
            el(
              "span",
              {
                class: [
                  "results-hotshift-medal",
                  earned.has(medal.id) ? "is-earned" : "",
                  fresh.has(medal.id) ? "is-new" : "",
                ]
                  .filter(Boolean)
                  .join(" "),
              },
              `${medal.name}${fresh.has(medal.id) ? " NEW!" : ""}`,
            ),
          ),
        );
      })()
    : null;
  const card = el(
    "div",
    {
      class: [
        "panel modal-card results-card",
        hasPodium ? "results-card-podium" : "",
        hasPhotos ? "has-photos" : "",
      ]
        .filter(Boolean)
        .join(" "),
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "results-title",
    },
    summary,
    podiumStrip,
    el(
      "div",
      { class: "results-col-main" },
      el(
        "div",
        { class: "results-head" },
        el(
          "p",
          { class: "results-kicker ink", "aria-hidden": "true" },
          solo
            ? solo.mode === "rookie"
              ? "Rookie run"
              : "Solo practice"
            : results.hotShift
              ? `Daily Hot Shift · ${results.hotShift.day}`
              : "Meter off",
        ),
        el(
          "h2",
          { id: "results-title", class: "results-title ink" },
          solo
            ? solo.mode === "rookie"
              ? "Ready for London!"
              : "Solo shift complete!"
            : results.hotShift
              ? "Hot Shift complete!"
              : results.testDrive
                ? "Test drive complete!"
                : "Shift complete!",
        ),
      ),
      hotShiftMedals,
      results.testDrive &&
        el("p", { class: "results-testdrive-note ink" }, "Buy this cab in the Garage!"),
      solo &&
        el(
          "p",
          { class: "results-solo-pitch ink" },
          solo.mode === "rookie"
            ? "Live London waves award Cab Coins, REP & new passengers."
            : "Play Live London rounds to earn Cab Coins & climb the leaderboard.",
        ),
      el(
        "div",
        { class: "results-body", "aria-hidden": "true" },
        grade,
        el("dl", { class: "results" }, stats.money, stats.rank, stats.fares, stats.poaches),
      ),
      calloutBox,
      goalBox,
    ),
    el(
      "div",
      { class: "results-col-cta" },
      wallet,
      passportLine &&
        el("p", { class: "results-passport ink", "aria-hidden": "true" }, passportLine),
      challengePill,
      el("div", { class: "results-actions" }, primary, rewardButton, ...rest),
      ctaKind !== "none" && notice,
      footnoteText && el("p", { class: "muted results-footnote" }, footnoteText),
    ),
    photosPanel,
  );

  const reduced =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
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
