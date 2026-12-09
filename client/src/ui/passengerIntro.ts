import {
  PASSENGERS,
  PASSENGER_UNLOCK_TIER,
  newlyUnlockedPassengers,
  tierSpec,
  type PassengerKind,
} from "@taxiworld/shared";
import { PASSENGER_HEX } from "../render/models/people.ts";
import { el } from "./dom.ts";
import { passengerIcon } from "./icons.ts";

export interface PassengerIntroCopy {
  colorName: string;
  rulePitch: string;
  roadCue: string;
}

export const PASSENGER_INTRO_DETAILS: Partial<Record<PassengerKind, PassengerIntroCopy>> = {
  thrill: {
    colorName: "Orange",
    rulePitch: "Every drift, close shave, smash & air-time stunt tip pays DOUBLE while aboard.",
    roadCue: "Look for glowing Orange kerb rings and bolt pins on the road & minimap.",
  },
  tourist: {
    colorName: "Teal",
    rulePitch:
      "Drive past London landmarks on the way to the drop-off for instant sightseeing bonus tips!",
    roadCue: "Look for glowing Teal kerb rings and camera pins on the road & minimap.",
  },
  group: {
    colorName: "Purple",
    rulePitch:
      "Multi-stop party chains — deliver one stop after another for stacking route bonuses.",
    roadCue: "Look for glowing Purple kerb rings and crowd pins on the road & minimap.",
  },
  nervous: {
    colorName: "Sky Blue",
    rulePitch:
      "No stunt tips — instead earn a big Clean Ride bonus for avoiding traffic collisions and heavy hits!",
    roadCue: "Look for glowing Sky Blue kerb rings and heart pins on the road & minimap.",
  },
};

export interface PassengerIntroOptions {
  index: number;
  total: number;
  onContinue: () => void;
}

export interface PassengerIntroView {
  card: HTMLElement;
  focus: HTMLElement;
  dispose: () => void;
}

export function pendingPassengerIntros(
  tierBefore: number | undefined,
  tierAfter: number | undefined,
  seen: readonly PassengerKind[],
): PassengerKind[] {
  if (tierBefore === undefined || tierAfter === undefined || tierAfter <= tierBefore) return [];
  const seenSet = new Set(seen);
  return newlyUnlockedPassengers(tierBefore, tierAfter).filter((kind) => !seenSet.has(kind));
}

export function passengerIntroDetail(kind: PassengerKind): PassengerIntroCopy {
  return (
    PASSENGER_INTRO_DETAILS[kind] ?? {
      colorName: PASSENGERS[kind].label || "Green",
      rulePitch:
        PASSENGERS[kind].pitch || "Pick up at the kerb and deliver before the timer runs out.",
      roadCue: "Follow the glowing kerb ring and minimap pin.",
    }
  );
}

export function passengerIntroView(
  kind: PassengerKind,
  { index, total, onContinue }: PassengerIntroOptions,
): PassengerIntroView {
  const accent = PASSENGER_HEX[kind];
  const spec = PASSENGERS[kind];
  const tier = tierSpec(PASSENGER_UNLOCK_TIER[kind]);
  const detail = passengerIntroDetail(kind);
  const titleId = `passenger-intro-title-${kind}`;
  const cta = el(
    "button",
    { type: "button", class: "btn btn-primary passenger-intro-cta" },
    index + 1 < total ? "Next unlock" : "Got it — Let's Drive!",
  );
  const onClick = () => onContinue();
  cta.addEventListener("click", onClick);

  const badgeText =
    total > 1
      ? `${tier.badge} ${tier.name.toUpperCase()} REWARD · ${index + 1} / ${total}`
      : `${tier.badge} ${tier.name.toUpperCase()} REWARD`;

  const card = el(
    "div",
    {
      class: "panel modal-card passenger-intro-card",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId,
      style: `--intro-accent:${accent}`,
    },
    el("p", { class: "passenger-intro-badge ink" }, badgeText),
    el("h2", { id: titleId, class: "passenger-intro-title ink" }, "NEW PASSENGER UNLOCKED!"),
    el(
      "div",
      { class: "passenger-intro-hero" },
      el(
        "div",
        { class: "passenger-intro-medallion", "aria-hidden": "true" },
        passengerIcon(kind, "passenger-intro-icon"),
      ),
      el(
        "div",
        { class: "passenger-intro-meta" },
        el("p", { class: "passenger-intro-name ink" }, spec.label.toUpperCase()),
        el("span", { class: "passenger-intro-chip" }, `${detail.colorName} kerb marker`),
      ),
    ),
    el("p", { class: "passenger-intro-rule" }, detail.rulePitch),
    el("p", { class: "passenger-intro-cue" }, detail.roadCue),
    el("div", { class: "passenger-intro-actions" }, cta),
  );

  return {
    card,
    focus: cta,
    dispose: () => cta.removeEventListener("click", onClick),
  };
}
