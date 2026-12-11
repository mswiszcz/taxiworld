import {
  RUSH_PASS_MAX_TIER,
  RUSH_PASS_PREMIUM_PRICE_LABEL,
  type RushPassReward,
  type RushPassState,
  type RushPassTrack,
} from "@taxiworld/shared";
import { el } from "./dom.ts";

export interface RushPassPanelOptions {
  supportsIap: boolean;
  onClaim: (tier: number, track: RushPassTrack) => Promise<void>;
  onUnlockPremium?: () => void;
}

function rewardTag(reward: RushPassReward): string {
  switch (reward.kind) {
    case "coins":
      return "🪙";
    case "boost":
      return "⚡";
    case "cosmetic":
      return "🎨";
    case "car":
      return "🚕";
  }
}

function renderSlot(
  tier: number,
  track: RushPassTrack,
  reward: RushPassReward,
  unlocked: boolean,
  claimed: boolean,
  trackLocked: boolean,
  onClaim: (tier: number, track: RushPassTrack) => Promise<void>,
): HTMLElement {
  const canClaim = unlocked && !trackLocked && !claimed;
  const action = claimed
    ? el("span", { class: "rush-slot-state is-claimed" }, "✓ Claimed")
    : trackLocked
      ? el("span", { class: "rush-slot-state is-locked" }, "Premium")
      : !unlocked
        ? el("span", { class: "rush-slot-state is-locked" }, "Locked")
        : (() => {
            const btn = el(
              "button",
              {
                type: "button",
                class: "btn btn-primary rush-claim-btn",
                "data-tier": String(tier),
                "data-track": track,
              },
              "Claim",
            );
            btn.addEventListener("click", () => {
              btn.disabled = true;
              void onClaim(tier, track).finally(() => {
                btn.disabled = false;
              });
            });
            return btn;
          })();

  return el(
    "div",
    {
      class: [
        "rush-slot",
        `is-${track}`,
        claimed ? "is-claimed" : "",
        canClaim ? "is-claimable" : "",
        trackLocked || !unlocked ? "is-locked" : "",
      ]
        .filter(Boolean)
        .join(" "),
    },
    el("span", { class: "rush-slot-track" }, track === "free" ? "Free" : "Premium"),
    el(
      "div",
      { class: "rush-slot-reward" },
      el("span", { class: "rush-slot-glyph", "aria-hidden": "true" }, rewardTag(reward)),
      el("span", { class: "rush-slot-label" }, reward.label),
    ),
    action,
  );
}

export function renderRushPassPanel(
  state: RushPassState,
  options: RushPassPanelOptions,
): HTMLElement[] {
  const claimedFree = new Set(state.claimedFree);
  const claimedPremium = new Set(state.claimedPremium);
  const pct = Math.round(state.fraction * 100);
  const xpLabel =
    state.nextTierXp === null
      ? "MAX TIER REACHED"
      : `${state.currentTierXp} / ${state.nextTierXp} XP to Tier ${state.tier + 1}`;

  const header = el(
    "div",
    { class: "rush-header" },
    el(
      "div",
      { class: "rush-header-top" },
      el("h3", { class: "rush-season-title" }, state.seasonName),
      el("span", { class: "rush-days-left" }, `${state.daysLeft}d left`),
    ),
    el(
      "div",
      { class: "rush-tier-row" },
      el("strong", { class: "rush-tier-badge" }, `Tier ${state.tier} / ${RUSH_PASS_MAX_TIER}`),
      el("span", { class: "muted rush-xp-text" }, xpLabel),
    ),
    el(
      "div",
      {
        class: "garage-progress rush-xp-bar",
        role: "progressbar",
        "aria-label": "Rush Pass tier progress",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": pct,
      },
      el("span", { class: "garage-progress-fill", style: `width:${pct}%` }),
    ),
  );

  const premiumBanner =
    options.supportsIap && !state.premiumUnlocked
      ? (() => {
          const btn = el(
            "button",
            { type: "button", class: "btn btn-reward rush-premium-btn" },
            `Unlock Premium · ${RUSH_PASS_PREMIUM_PRICE_LABEL}`,
          );
          if (options.onUnlockPremium) {
            btn.addEventListener("click", () => options.onUnlockPremium?.());
          } else {
            btn.disabled = true;
          }
          return el(
            "div",
            { class: "rush-premium-banner" },
            el(
              "div",
              {},
              el("strong", {}, "London Rush Pass Premium"),
              el(
                "p",
                { class: "muted" },
                "Unlock 30 bonus tiers including Mayfair Stretch & Chameleon Shift.",
              ),
            ),
            btn,
          );
        })()
      : null;

  const tierList = el(
    "ol",
    { class: "rush-tiers" },
    ...state.tiers.map((spec) => {
      const unlocked = spec.tier <= state.tier;
      const freeSlot = renderSlot(
        spec.tier,
        "free",
        spec.free,
        unlocked,
        claimedFree.has(spec.tier),
        false,
        options.onClaim,
      );
      const premiumSlot = options.supportsIap
        ? renderSlot(
            spec.tier,
            "premium",
            spec.premium,
            unlocked,
            claimedPremium.has(spec.tier),
            !state.premiumUnlocked,
            options.onClaim,
          )
        : null;

      return el(
        "li",
        {
          class: `rush-tier-card${unlocked ? " is-unlocked" : ""}${spec.tier === RUSH_PASS_MAX_TIER ? " is-finale" : ""}`,
        },
        el(
          "div",
          { class: "rush-tier-num" },
          el("span", {}, `T${spec.tier}`),
          el("small", { class: "muted" }, `${spec.xpRequired} XP`),
        ),
        el("div", { class: "rush-tier-slots" }, freeSlot, premiumSlot),
      );
    }),
  );

  return [
    el(
      "p",
      { class: "muted garage-note" },
      "Earn Shift Rep, Challenges & Hot Shift medals to climb all 30 seasonal tiers.",
    ),
    header,
    ...(premiumBanner ? [premiumBanner] : []),
    tierList,
  ];
}
