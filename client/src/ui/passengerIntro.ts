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
import { prefersReducedMotion, springAnimate, type SpringAnimateOptions } from "./spring.ts";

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

  const badge = el("p", { class: "passenger-intro-badge ink" }, badgeText);
  const medallion = el(
    "div",
    { class: "passenger-intro-medallion", "aria-hidden": "true" },
    passengerIcon(kind, "passenger-intro-icon"),
  );
  const rule = el("p", { class: "passenger-intro-rule" }, detail.rulePitch);
  const cue = el("p", { class: "passenger-intro-cue" }, detail.roadCue);

  const card = el(
    "div",
    {
      class: "panel modal-card passenger-intro-card",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId,
      style: `--intro-accent:${accent}`,
    },
    badge,
    el("h2", { id: titleId, class: "passenger-intro-title ink" }, "NEW PASSENGER UNLOCKED!"),
    el(
      "div",
      { class: "passenger-intro-hero" },
      medallion,
      el(
        "div",
        { class: "passenger-intro-meta" },
        el("p", { class: "passenger-intro-name ink" }, spec.label.toUpperCase()),
        el("span", { class: "passenger-intro-chip" }, `${detail.colorName} kerb marker`),
      ),
    ),
    rule,
    cue,
    el("div", { class: "passenger-intro-actions" }, cta),
  );

  const timers: ReturnType<typeof setTimeout>[] = [];
  const anims: Animation[] = [];
  const runSpring = (
    target: Element,
    mapper: (x: number, progress: number) => Keyframe,
    options?: SpringAnimateOptions,
  ) => {
    const anim = springAnimate(target, mapper, options);
    if (anim) anims.push(anim);
  };
  const after = (delayMs: number, fn: () => void) => {
    timers.push(setTimeout(fn, delayMs));
  };
  const fadeUp = (s: number, travel = 12): Keyframe => ({
    opacity: Math.min(1, s * 2.4),
    transform: `translateY(${((1 - s) * travel).toFixed(1)}px)`,
  });

  if (!prefersReducedMotion()) {
    runSpring(
      card,
      (s) => ({
        opacity: Math.min(1, s * 2.2),
        transform: `translateY(${((1 - s) * 18).toFixed(1)}px) scale(${(0.86 + s * 0.14).toFixed(3)})`,
      }),
      { duration: 380, stiffness: 320, damping: 16 },
    );
    after(60, () =>
      runSpring(
        badge,
        (s) => ({
          opacity: Math.min(1, s * 2.5),
          transform: `skewX(var(--slant)) scale(${(0.78 + s * 0.22).toFixed(3)})`,
        }),
        { duration: 320, stiffness: 380, damping: 14 },
      ),
    );
    after(110, () =>
      runSpring(
        medallion,
        (s) => ({
          opacity: Math.min(1, s * 2.4),
          transform: `scale(${(0.45 + s * 0.55).toFixed(3)}) rotate(${((1 - s) * -14).toFixed(1)}deg)`,
        }),
        { duration: 480, stiffness: 360, damping: 13 },
      ),
    );
    after(170, () => {
      for (const elNode of [rule, cue, cta]) {
        runSpring(elNode, (s) => fadeUp(s, 12), { duration: 320, stiffness: 300, damping: 16 });
      }
    });
  }

  return {
    card,
    focus: cta,
    dispose: () => {
      cta.removeEventListener("click", onClick);
      for (const id of timers) clearTimeout(id);
      for (const anim of anims) anim.cancel();
    },
  };
}
