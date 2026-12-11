import {
  STREAK_REWARDS,
  type StreakClaimResponse,
  type StreakDayReward,
  type StreakRewardResult,
  type StreakState,
} from "@taxiworld/shared";
import { el, setText } from "./dom.ts";
import { prefersReducedMotion, springAnimate } from "./spring.ts";

export interface StreakModalOptions {
  initialState: StreakState;
  reducedMotion?: boolean;
  claim: () => Promise<StreakClaimResponse | "error">;
  onReward: (response: StreakClaimResponse) => void;
  onStateChange?: (state: StreakState) => void;
}

export interface StreakModal {
  dialog: HTMLDialogElement;
  open: (state?: StreakState) => void;
  close: () => void;
  dispose: () => void;
}

export function shouldAutoOpenStreak(input: {
  state: StreakState;
  party: boolean;
  lastAutoShownDay: string | null;
}): boolean {
  if (input.party) return false;
  if (!input.state.canClaim) return false;
  return input.lastAutoShownDay !== input.state.today;
}

export function streakRewardMessage(reward: StreakRewardResult): string {
  switch (reward.kind) {
    case "coins":
      return `Claimed +${reward.amount} Cab Coins!`;
    case "cosmetic":
      return `Unlocked ${reward.name}!`;
    case "boost":
      return `Activated 2× Cab Coins for ${reward.shifts} shifts!`;
  }
}

function dayRewardGlyph(reward: StreakDayReward): string {
  switch (reward.kind) {
    case "coins":
      return "🪙";
    case "cosmetic":
      return reward.day === 7 ? "👑" : "✨";
    case "boost":
      return "⚡";
  }
}

export function createStreakModal(options: StreakModalOptions): StreakModal {
  let state = options.initialState;
  let claiming = false;

  const graceNote = el(
    "p",
    { class: "streak-grace-note", hidden: true },
    "Grace day saved your streak!",
  );
  const grid = el("ol", { class: "streak-grid", "aria-label": "7-day login streak" });
  const result = el("p", { class: "streak-result ink", role: "status" });
  const claimBtn = el(
    "button",
    { type: "button", class: "btn btn-primary streak-claim-btn" },
    "Claim",
  );
  const closeBtn = el("button", { type: "button", class: "btn streak-close" }, "Close");

  const dialog = el(
    "dialog",
    { class: "panel modal-card streak-modal", "aria-labelledby": "streak-title" },
    el("p", { class: "results-kicker ink" }, "Daily Login Bonus"),
    el("h2", { id: "streak-title", class: "results-title ink" }, "7-Day Cab Streak"),
    graceNote,
    grid,
    result,
    el("div", { class: "streak-actions" }, claimBtn, closeBtn),
  );

  function closeDialog(): void {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    dialog.removeAttribute("open");
  }

  function render(): void {
    const rewards = state.rewards.length > 0 ? state.rewards : STREAK_REWARDS;
    graceNote.hidden = !state.graceUsed || state.claimedToday;
    grid.replaceChildren(
      ...rewards.map((reward, index) => {
        const isToday = index === state.activeDayIndex;
        const isClaimed = state.claimedToday
          ? index <= state.activeDayIndex
          : index < state.activeDayIndex;
        const statusText = isClaimed ? "Claimed" : isToday ? "Today" : "Locked";
        return el(
          "li",
          {
            class: [
              "streak-day",
              reward.day === 7 ? "is-jackpot" : "",
              isClaimed ? "is-claimed" : "",
              isToday && state.canClaim ? "is-today" : "",
            ]
              .filter(Boolean)
              .join(" "),
          },
          el("span", { class: "streak-day-num" }, `Day ${reward.day}`),
          el("span", { class: "streak-day-icon", "aria-hidden": "true" }, dayRewardGlyph(reward)),
          el("span", { class: "streak-day-label" }, reward.label),
          el("span", { class: "streak-day-status" }, statusText),
        );
      }),
    );

    claimBtn.hidden = !state.canClaim;
    claimBtn.disabled = claiming || !state.canClaim;
    setText(claimBtn, `Claim Day ${state.activeDayIndex + 1}`);
    closeBtn.disabled = claiming;
  }

  async function triggerClaim(): Promise<void> {
    if (claiming || !state.canClaim) return;
    claiming = true;
    setText(result, "");
    render();
    const outcome = await options.claim();
    claiming = false;
    if (outcome === "error") {
      setText(result, "Couldn't claim today's streak reward right now.");
      render();
      return;
    }
    state = outcome.state;
    setText(result, streakRewardMessage(outcome.reward));
    const reduced = options.reducedMotion ?? prefersReducedMotion();
    if (!reduced) {
      springAnimate(
        result,
        (s) => ({
          opacity: Math.min(1, s * 2.4),
          transform: `scale(${(0.75 + s * 0.25).toFixed(3)})`,
        }),
        { duration: 340, stiffness: 360, damping: 14 },
      );
    }
    options.onReward(outcome);
    options.onStateChange?.(state);
    render();
  }

  claimBtn.addEventListener("click", () => void triggerClaim());
  closeBtn.addEventListener("click", () => {
    if (!claiming) closeDialog();
  });
  dialog.addEventListener("cancel", (event) => {
    if (claiming) event.preventDefault();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && !claiming) closeDialog();
  });

  render();

  return {
    dialog,
    open(next?: StreakState) {
      if (next) state = next;
      setText(result, "");
      render();
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      if (!(options.reducedMotion ?? prefersReducedMotion())) {
        springAnimate(
          dialog,
          (s) => ({
            opacity: Math.min(1, s * 2.2),
            transform: `scale(${(0.86 + s * 0.14).toFixed(3)})`,
          }),
          { duration: 360, stiffness: 320, damping: 16 },
        );
      }
      const primary = !claimBtn.hidden ? claimBtn : closeBtn;
      primary.focus?.();
    },
    close() {
      closeDialog();
    },
    dispose() {
      dialog.remove();
    },
  };
}
