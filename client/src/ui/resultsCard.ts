import {
  EMPTY_PROGRESS,
  HOT_SHIFT_MEDALS,
  ITEMS,
  QUICK_CHAT_MAP,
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
  type QuickChatId,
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
import { digitToSlot } from "../game/quickChatWheel.ts";
import {
  DEFAULT_PHOTO_FILTER,
  PHOTO_FILTER_IDS,
  PHOTO_FILTER_LABELS,
  gradePhotoCanvas,
  gradePhotoCanvases,
  type TrailerPresetId,
} from "../game/photoGrade.ts";
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  canCopyPngToClipboard,
  canNativeSharePng,
  copyPhotoCardToClipboard,
  downloadPhotoCard,
  renderShareCard,
  sharePhotoCard,
  type ShareCardContext,
  type ShareCardMode,
} from "../game/photoShareCard.ts";
import { PHOTO_CAPTURE_HEIGHT, PHOTO_CAPTURE_WIDTH, type ShiftPhoto } from "../game/shiftPhotos.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { platform } from "../platform/index.ts";
import { shiftPayoutLines, type Payout } from "../game/wallet.ts";
import { el, setText } from "./dom.ts";
import { coinIcon, copyIcon, downloadIcon, shareIcon, starIcon, videoIcon } from "./icons.ts";
import { quickChatIcon } from "./quickChatIcons.ts";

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
  driverName?: string;
  cabName?: string;
  initialFilter?: TrailerPresetId;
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

export interface PodiumEmoteControls {
  slots: readonly QuickChatId[];
  onPick: (emote: QuickChatId) => void;
  isWheelOpen?: () => boolean;
}

export interface ResultsExtras {
  doubleCoins?: () => Promise<DoubleCoinsOutcome>;
  podiumBoost?: () => Promise<PodiumBoostOutcome>;
  testDrive?: ResultsTestDrive;
  challenges?: Promise<ChallengesResponse | undefined>;
  podiumEmotes?: PodiumEmoteControls;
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
const THUMB_WIDTH = 960;
const THUMB_HEIGHT = 540;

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

function walletNodes(payout: Payout, repEarned?: number): HTMLElement[] {
  const breakdown = payout.lines.map((line) => `+${line.amount} ${line.label}`).join(" · ");
  return [
    el(
      "span",
      {
        class: "results-stat-chip results-wallet-total",
        ...(breakdown ? { title: breakdown } : {}),
      },
      el(
        "span",
        { class: "results-stat-val is-coins num" },
        coinIcon("results-coin-icon"),
        `+${payout.total}`,
      ),
      el("span", { class: "results-stat-lbl" }, "Coins"),
    ),
    ...(repEarned !== undefined && repEarned > 0
      ? [el("span", { class: "results-rep-pill num" }, `+${repEarned} REP`)]
      : []),
  ];
}

function drawSnapshot(target: HTMLCanvasElement, source: HTMLCanvasElement): void {
  const ctx = typeof target.getContext === "function" ? target.getContext("2d") : null;
  if (!ctx) return;
  const dw = target.width || THUMB_WIDTH;
  const dh = target.height || THUMB_HEIGHT;
  const src = source as { width?: number; height?: number };
  const sw = src.width ?? 0;
  const sh = src.height ?? 0;
  if (sw <= 0 || sh <= 0) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const targetAspect = dw / dh;
  const srcAspect = sw / sh;
  if (Math.abs(srcAspect - targetAspect) > 0.01) {
    let sx = 0;
    let sy = 0;
    let cw = sw;
    let ch = sh;
    if (srcAspect > targetAspect) {
      cw = sh * targetAspect;
      sx = (sw - cw) / 2;
    } else {
      ch = sw / targetAspect;
      sy = (sh - ch) / 2;
    }
    ctx.drawImage(source, sx, sy, cw, ch, 0, 0, dw, dh);
  } else {
    ctx.drawImage(source, 0, 0, dw, dh);
  }
}

export function resultsView(
  results: ResultsCard,
  [primary, ...rest]: HTMLElement[],
  cues: ResultsCues,
  extras: ResultsExtras = {},
): ResultsView {
  const solo = results.solo;
  const hasPodium = Boolean(results.podium && results.podium.length > 0);
  const pinnedPhotos = results.photos?.slice(0, 2) ?? [];
  const hasPhotos = pinnedPhotos.length > 0;

  const money = el("span", { class: "results-money ink num" });
  const fares = el("span", { class: "results-stat-val results-fares num" });
  const poaches = el("span", { class: "results-stat-val results-poaches num" });
  const rank = el("span", {
    class: `results-rank num${results.rank > 3 ? " is-off-podium" : ""}`,
  });

  const stats: Record<Exclude<ResultsStage, "grade">, HTMLElement> = {
    money: el("div", { class: "results-stat results-stat-money" }, money),
    rank: el(
      "span",
      { class: "results-stat results-stat-rank", ...(solo ? { hidden: true } : {}) },
      rank,
    ),
    fares: el(
      "span",
      { class: "results-stat results-stat-chip" },
      fares,
      el("span", { class: "results-stat-lbl" }, "Fares"),
    ),
    poaches: el(
      "span",
      { class: "results-stat results-stat-chip" },
      poaches,
      el("span", { class: "results-stat-lbl" }, "Poaches"),
    ),
  };

  const grade = el(
    "div",
    { class: `results-grade${hasPhotos ? "" : " is-docked"}`, "aria-hidden": "true" },
    el("span", { class: "grade-burst", "aria-hidden": "true" }),
    el(
      "div",
      { class: "results-grade-disc" },
      el("span", { class: `grade-big grade-${results.grade} ink` }, results.grade),
      el("span", { class: "results-grade-label" }, "Licence"),
    ),
  );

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
      ? [el("span", { class: "results-wallet-line" }, "Practice mode · 0 Cab Coins")]
      : walletNodes(payout, results.repEarned)),
  );

  const callout = resultsCallout(results);
  const calloutBox = solo
    ? null
    : el(
        "p",
        { class: "results-callout", "data-tone": callout.tone, "aria-hidden": "true" },
        el("span", { class: "results-callout-dot", "aria-hidden": "true" }),
        el("span", {}, callout.text),
      );

  const soloPitch = solo
    ? el(
        "p",
        { class: "results-callout results-solo-pitch", "data-tone": "near" },
        el("span", { class: "results-callout-dot", "aria-hidden": "true" }),
        el(
          "span",
          {},
          solo.mode === "rookie"
            ? "Live London waves award Cab Coins, REP & new passengers."
            : "Play Live London rounds to earn Cab Coins & climb the leaderboard.",
        ),
      )
    : null;

  const testDriveNote = results.testDrive
    ? el("p", { class: "results-testdrive-note" }, "Buy this cab in the Garage!")
    : null;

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
        el("span", { class: "results-goal-meta num" }, goal.meta),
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
  const notice = el("p", { class: "results-notice", role: "status" });

  let disposed = false;
  const challengeLabel = el("span", {});
  const challengePill = el(
    "p",
    {
      class: `results-challenges-pill${pinnedPhotos.length >= 2 ? " is-floating" : ""}`,
      hidden: true,
    },
    starIcon("results-challenge-icon"),
    challengeLabel,
  );
  if (extras.challenges) {
    void extras.challenges.then((data) => {
      if (disposed || !data) return;
      const doneCount = data.daily.goals.filter((goal) => goal.done).length;
      if (doneCount <= 0) return;
      challengePill.hidden = false;
      setText(challengeLabel, `${doneCount} daily challenge${doneCount === 1 ? "" : "s"} done!`);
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
    wallet.replaceChildren(...walletNodes(doubled, results.repEarned));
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
  const summary = el(
    "p",
    { class: "sr-only" },
    `Earned ${formatMoney(results.money)}, ${results.fares} fares, ${results.poaches} poaches, rank ${formatRank(results.rank, results.ranked)}, licence grade ${results.grade}. ${callout.text} ${spokenWallet}: ${spokenCoins(payout.total)} in total.`,
  );

  // Full-screen interactive Polaroid Share Lightbox (created only when photos exist)
  let lightbox: HTMLElement | undefined;
  let openLightbox: ((index: number, trigger: HTMLElement) => void) | undefined;
  let closeLightbox: (() => void) | undefined;
  let showPhoto: ((idx: number) => void) | undefined;
  let activePhotoIdx = 0;
  let activeMode: ShareCardMode = "card";
  let activeFilter: TrailerPresetId = results.initialFilter ?? DEFAULT_PHOTO_FILTER;
  const gradedCache = new Map<string, HTMLCanvasElement>();
  const gradedFor = (photo: ShiftPhoto, filter: TrailerPresetId): HTMLCanvasElement => {
    if (filter === "raw") return photo.canvas;
    const key = `${photo.id}:${filter}`;
    const hit = gradedCache.get(key);
    if (hit) return hit;
    const graded = gradePhotoCanvas(photo.canvas, filter, {
      qualityName: photo.qualityName,
      width: PHOTO_CAPTURE_WIDTH,
      height: PHOTO_CAPTURE_HEIGHT,
    });
    if (graded !== photo.canvas) gradedCache.set(key, graded);
    return graded;
  };

  if (hasPhotos) {
    const batchGraded = gradePhotoCanvases(
      pinnedPhotos.map((photo) => ({
        key: `${photo.id}:${activeFilter}`,
        source: photo.canvas,
        preset: activeFilter,
        qualityName: photo.qualityName,
        width: PHOTO_CAPTURE_WIDTH,
        height: PHOTO_CAPTURE_HEIGHT,
      })),
    );
    for (const [key, graded] of batchGraded) {
      if (!pinnedPhotos.some((p) => p.canvas === graded)) {
        gradedCache.set(key, graded);
      }
    }

    const shareContext: ShareCardContext = {
      driverName: results.driverName,
      cabName: results.cabName,
      grade: results.grade,
      money: results.money,
      rank: results.rank,
      ranked: results.ranked,
      solo: Boolean(solo),
    };
    const lbCanvas = el("canvas", {
      class: "results-lightbox-canvas",
      width: String(SHARE_CARD_WIDTH),
      height: String(SHARE_CARD_HEIGHT),
    }) as HTMLCanvasElement;
    const lbFrame = el("div", { class: "results-lightbox-frame" }, lbCanvas);
    const lbTitle = el("span", { class: "results-lightbox-title" });
    const lbSub = el("span", { class: "results-lightbox-sub" });
    const lbStatus = el("span", {
      class: "results-lightbox-status",
      role: "status",
      "aria-live": "polite",
    });

    const cardModeBtn = el(
      "button",
      {
        type: "button",
        class: "results-lightbox-mode-btn is-active",
        "aria-pressed": "true",
      },
      "Card",
    ) as HTMLButtonElement;
    const cleanModeBtn = el(
      "button",
      {
        type: "button",
        class: "results-lightbox-mode-btn",
        "aria-pressed": "false",
      },
      "Clean",
    ) as HTMLButtonElement;
    const modeSwitch = el(
      "div",
      { class: "results-lightbox-mode", role: "group", "aria-label": "Export layout" },
      cardModeBtn,
      cleanModeBtn,
    );

    const filterButtons = new Map<TrailerPresetId, HTMLButtonElement>();
    const filterStrip = el(
      "div",
      { class: "results-lightbox-filters", role: "group", "aria-label": "Photo look" },
      ...PHOTO_FILTER_IDS.map((filterId) => {
        const isCurrent = filterId === activeFilter;
        const btn = el(
          "button",
          {
            type: "button",
            class: `results-lightbox-filter-btn${isCurrent ? " is-active" : ""}`,
            "aria-pressed": String(isCurrent),
          },
          PHOTO_FILTER_LABELS[filterId],
        ) as HTMLButtonElement;
        filterButtons.set(filterId, btn);
        return btn;
      }),
    );

    const lbShare = canNativeSharePng()
      ? (el(
          "button",
          { type: "button", class: "results-lightbox-share" },
          shareIcon("results-action-icon"),
          "Share",
        ) as HTMLButtonElement)
      : null;
    const lbCopy = canCopyPngToClipboard()
      ? (el(
          "button",
          { type: "button", class: "results-lightbox-copy-btn" },
          copyIcon("results-action-icon"),
          "Copy",
        ) as HTMLButtonElement)
      : null;
    const lbSave = el(
      "button",
      { type: "button", class: "results-lightbox-save" },
      downloadIcon("results-action-icon"),
      "Save PNG",
    ) as HTMLButtonElement;
    const lbSwap =
      pinnedPhotos.length > 1
        ? el("button", { type: "button", class: "results-lightbox-swap" }, "Next (1/2)")
        : null;
    const lbClose = el("button", { type: "button", class: "results-lightbox-close" }, "Close");

    const lbCard = el(
      "div",
      { class: "results-lightbox-card" },
      el(
        "div",
        { class: "results-lightbox-head" },
        el("div", { class: "results-lightbox-copy" }, lbTitle, lbSub),
        modeSwitch,
      ),
      lbFrame,
      filterStrip,
      el(
        "div",
        { class: "results-lightbox-foot" },
        lbStatus,
        el("div", { class: "results-lightbox-actions" }, lbShare, lbCopy, lbSave, lbSwap, lbClose),
      ),
    );
    lightbox = el(
      "div",
      { class: "results-lightbox", hidden: true, role: "dialog", "aria-label": "Enlarged photo" },
      el("div", { class: "results-lightbox-flash", "aria-hidden": "true" }),
      lbCard,
    );

    const renderLightboxCanvas = () => {
      const photo = pinnedPhotos[activePhotoIdx];
      if (!photo) return;
      lbFrame.classList.toggle("is-clean", activeMode === "clean");
      cardModeBtn.classList.toggle("is-active", activeMode === "card");
      cardModeBtn.setAttribute("aria-pressed", String(activeMode === "card"));
      cleanModeBtn.classList.toggle("is-active", activeMode === "clean");
      cleanModeBtn.setAttribute("aria-pressed", String(activeMode === "clean"));
      for (const [id, btn] of filterButtons) {
        const selected = id === activeFilter;
        btn.classList.toggle("is-active", selected);
        btn.setAttribute("aria-pressed", String(selected));
      }
      renderShareCard(
        lbCanvas,
        photo,
        {
          ...shareContext,
          sourceCanvas: gradedFor(photo, activeFilter),
          alreadyGraded: activeFilter !== "raw",
        },
        activeMode,
      );
    };

    showPhoto = (idx: number) => {
      const photo = pinnedPhotos[idx];
      if (!photo) return;
      activePhotoIdx = idx;
      setText(lbStatus, "");
      lbTitle.className = `results-lightbox-title is-${photo.kind}`;
      setText(lbTitle, photo.headline);
      setText(lbSub, photo.subline);
      if (lbSwap) {
        setText(lbSwap, `Next (${idx + 1}/${pinnedPhotos.length})`);
      }
      renderLightboxCanvas();
    };

    const setMode = (mode: ShareCardMode) => {
      if (activeMode === mode) return;
      activeMode = mode;
      setText(lbStatus, "");
      renderLightboxCanvas();
    };
    cardModeBtn.addEventListener("click", () => setMode("card"));
    cleanModeBtn.addEventListener("click", () => setMode("clean"));

    for (const [filterId, btn] of filterButtons) {
      btn.addEventListener("click", () => {
        if (activeFilter === filterId) return;
        activeFilter = filterId;
        setText(lbStatus, "");
        renderLightboxCanvas();
      });
    }

    lbCopy?.addEventListener("click", () => {
      setText(lbStatus, "Copying…");
      void copyPhotoCardToClipboard(lbCanvas)
        .then((ok) => {
          if (disposed) return;
          setText(
            lbStatus,
            ok ? "Copied! Paste into Discord, X, or chat" : "Copy unavailable — use Save PNG",
          );
        })
        .catch(() => {
          if (!disposed) setText(lbStatus, "Copy unavailable — use Save PNG");
        });
    });

    lbSave.addEventListener("click", () => {
      const photo = pinnedPhotos[activePhotoIdx];
      if (!photo) return;
      setText(lbStatus, "Saving PNG…");
      void downloadPhotoCard(lbCanvas, photo, activeMode)
        .then(() => {
          if (!disposed) setText(lbStatus, "Saved PNG!");
        })
        .catch(() => {
          if (!disposed) setText(lbStatus, "Couldn't save PNG right now");
        });
    });

    lbShare?.addEventListener("click", () => {
      const photo = pinnedPhotos[activePhotoIdx];
      if (!photo) return;
      setText(lbStatus, "Opening share sheet…");
      void sharePhotoCard(lbCanvas, photo, shareContext, activeMode)
        .then(async (outcome) => {
          if (disposed) return;
          if (outcome === "shared") {
            setText(lbStatus, "Shared!");
          } else if (outcome === "cancelled") {
            setText(lbStatus, "");
          } else {
            await downloadPhotoCard(lbCanvas, photo, activeMode);
            if (!disposed) setText(lbStatus, "Saved PNG!");
          }
        })
        .catch(() => {
          if (!disposed) setText(lbStatus, "Couldn't share — try Copy or Save PNG");
        });
    });

    let returnFocus: HTMLElement | undefined;
    closeLightbox = () => {
      if (!lightbox || lightbox.hidden) return;
      lightbox.hidden = true;
      lightbox.classList.remove("is-flashing");
      setText(lbStatus, "");
      (returnFocus ?? primary)?.focus();
      returnFocus = undefined;
    };
    openLightbox = (index, trigger) => {
      if (!lightbox) return;
      returnFocus = trigger;
      showPhoto?.(index);
      lightbox.hidden = false;
      lightbox.classList.remove("is-flashing");
      void lightbox.offsetWidth;
      lightbox.classList.add("is-flashing");
      lbClose.focus();
    };
    lbSwap?.addEventListener("click", () => {
      showPhoto?.((activePhotoIdx + 1) % pinnedPhotos.length);
    });
    lbClose.addEventListener("click", closeLightbox);
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeLightbox?.();
    });
  }

  const photosPanel = hasPhotos
    ? el(
        "div",
        { class: "results-photos", role: "region", "aria-label": "Shift snapshots" },
        ...pinnedPhotos.map((photo, index) => {
          const canvas = el("canvas", {
            class: "results-polaroid-canvas",
            width: String(THUMB_WIDTH),
            height: String(THUMB_HEIGHT),
          }) as HTMLCanvasElement;
          drawSnapshot(canvas, gradedFor(photo, activeFilter));

          const tapeText = photo.kind === "speedcam" ? "SPEED CAM" : "DROP-OFF SNAP";
          const trigger = el(
            "button",
            {
              type: "button",
              class: "results-polaroid-btn",
              "aria-label": `Inspect and share shift photo: ${photo.headline}`,
            },
            el(
              "span",
              { class: `results-polaroid-tape is-${photo.kind}`, "aria-hidden": "true" },
              tapeText,
            ),
            el(
              "div",
              { class: "results-polaroid-frame" },
              canvas,
              el("span", { class: `results-polaroid-badge is-${photo.kind} num` }, photo.badge),
              el(
                "span",
                { class: "results-polaroid-zoom", "aria-hidden": "true" },
                shareIcon("results-zoom-icon"),
                "Share",
              ),
            ),
            el(
              "div",
              { class: "results-polaroid-foot" },
              el("span", { class: "results-polaroid-title" }, photo.headline),
              el("span", { class: "results-polaroid-sub" }, photo.subline),
            ),
          );
          trigger.addEventListener("click", () => openLightbox?.(index, trigger));

          const figure = el(
            "figure",
            { class: `results-polaroid is-shot-${index} is-kind-${photo.kind}` },
            trigger,
            el("figcaption", { class: "sr-only" }, `${photo.headline} — ${photo.subline}`),
          );
          return el(
            "div",
            { class: `results-polaroid-slot ${index === 0 ? "is-left" : "is-right"}` },
            figure,
            index === 0 ? grade : null,
            index === 1 ? challengePill : null,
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
              el("span", { class: "podium-medal" }, slot.medal),
              el("span", { class: "podium-driver" }, self ? `${entry.name} (YOU)` : entry.name),
              el("span", { class: "podium-money num" }, formatMoney(entry.money)),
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

  const titleText = solo
    ? solo.mode === "rookie"
      ? "Ready for London!"
      : "Solo shift complete!"
    : results.hotShift
      ? "Hot Shift complete!"
      : results.testDrive
        ? "Test drive complete!"
        : "Shift complete!";

  const subButtons = [rewardButton, ...rest].filter((b): b is HTMLElement => Boolean(b));
  const subRow =
    subButtons.length > 0
      ? el(
          "div",
          { class: `results-actions-sub${subButtons.length === 1 ? " is-single" : ""}` },
          ...subButtons,
        )
      : null;

  const topBand = el(
    "header",
    { class: "results-top-band" },
    podiumStrip,
    calloutBox,
    soloPitch,
    testDriveNote,
  );

  const dock = el(
    "footer",
    { class: "results-dock" },
    el("div", { class: "results-checker-rail", "aria-hidden": "true" }),
    el(
      "div",
      { class: "results-dock-grid" },
      el(
        "div",
        { class: "results-dock-score" },
        !hasPhotos ? grade : null,
        el(
          "div",
          { class: "results-score-stack" },
          el(
            "div",
            { class: "results-title-row" },
            el("h2", { id: "results-title", class: "results-title" }, titleText),
            stats.rank,
          ),
          stats.money,
        ),
      ),
      el(
        "div",
        { class: "results-dock-mid" },
        el(
          "div",
          { class: "results-stat-strip" },
          stats.fares,
          stats.poaches,
          wallet,
          hotShiftMedals,
          pinnedPhotos.length < 2 ? challengePill : null,
        ),
        goalBox,
        el(
          "div",
          { class: "results-dock-foot" },
          footnoteText && el("p", { class: "results-footnote" }, footnoteText),
          ctaKind !== "none" && notice,
        ),
      ),
      el("div", { class: "results-dock-actions results-actions" }, primary, subRow),
    ),
  );

  const selfOnPodium = Boolean(
    hasPodium &&
    results.selfNet !== undefined &&
    results.podium!.slice(0, 3).some((entry) => entry.net === results.selfNet),
  );
  const podiumEmoteControls =
    selfOnPodium && extras.podiumEmotes && extras.podiumEmotes.slots.length > 0
      ? extras.podiumEmotes
      : undefined;
  const touchMode =
    typeof document !== "undefined" && Boolean(document.documentElement) && isTouchMode();
  let emoteBar: HTMLElement | undefined;
  let triggerEmoteSlot: ((index: number) => void) | undefined;

  if (podiumEmoteControls) {
    const emoteButtons = podiumEmoteControls.slots.map((id, index) => {
      const emote = QUICK_CHAT_MAP[id];
      const btn = el(
        "button",
        {
          type: "button",
          class: "results-emote-btn",
          "aria-label": `${emote.label} (${index + 1})`,
        },
        quickChatIcon(id, "results-emote-svg"),
        !touchMode &&
          el("span", { class: "results-emote-key", "aria-hidden": "true" }, String(index + 1)),
      ) as HTMLButtonElement;
      btn.style.setProperty("--emote-accent", emote.accent);
      btn.addEventListener("click", () => triggerEmoteSlot?.(index));
      return btn;
    });

    triggerEmoteSlot = (index: number) => {
      const id = podiumEmoteControls.slots[index];
      const btn = emoteButtons[index];
      if (!id || !btn) return;
      podiumEmoteControls.onPick(id);
      btn.classList?.remove?.("is-fired");
      void (btn as { offsetWidth?: number }).offsetWidth;
      btn.classList?.add?.("is-fired");
    };

    emoteBar = el(
      "div",
      { class: "results-emote-bar", role: "group", "aria-label": "Podium emotes" },
      el("span", { class: "results-emote-tag", "aria-hidden": "true" }, "EMOTE"),
      ...emoteButtons,
    );
  }

  let onWindowKeyDown: ((event: KeyboardEvent) => void) | undefined;
  if (
    (lightbox || emoteBar) &&
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function"
  ) {
    onWindowKeyDown = (event: KeyboardEvent) => {
      if (lightbox && !lightbox.hidden) {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeLightbox?.();
        } else if (
          pinnedPhotos.length > 1 &&
          (event.key === "ArrowRight" || event.key === "ArrowLeft")
        ) {
          event.preventDefault();
          event.stopPropagation();
          const delta = event.key === "ArrowRight" ? 1 : pinnedPhotos.length - 1;
          showPhoto?.((activePhotoIdx + delta) % pinnedPhotos.length);
        }
        return;
      }
      if (!emoteBar || !triggerEmoteSlot || !podiumEmoteControls) return;
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        podiumEmoteControls.isWheelOpen?.()
      ) {
        return;
      }
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      if (
        target &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      const slot = digitToSlot(event.code);
      if (slot === undefined || slot >= podiumEmoteControls.slots.length) return;
      event.preventDefault();
      triggerEmoteSlot(slot);
    };
    window.addEventListener("keydown", onWindowKeyDown, true);
  }

  const bottomStack = el("div", { class: "results-bottom-stack" }, emoteBar, dock);

  const card = el(
    "div",
    {
      class: [
        "results-card",
        hasPodium ? "results-card-podium" : "",
        hasPhotos ? "has-photos" : "no-photos",
        pinnedPhotos.length === 1 ? "has-single-photo" : "",
      ]
        .filter(Boolean)
        .join(" "),
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "results-title",
    },
    summary,
    topBand,
    photosPanel,
    bottomStack,
    lightbox,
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
      if (onWindowKeyDown && typeof window !== "undefined") {
        window.removeEventListener("keydown", onWindowKeyDown, true);
      }
      for (const cached of gradedCache.values()) {
        if (!pinnedPhotos.some((p) => p.canvas === cached)) {
          cached.width = 0;
          cached.height = 0;
        }
      }
      gradedCache.clear();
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
