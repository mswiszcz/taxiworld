import {
  WHEEL_SLICES,
  type WheelReward,
  type WheelSlice,
  type WheelSpinMode,
  type WheelSpinResponse,
  type WheelState,
} from "@taxiworld/shared";
import { el, setText } from "./dom.ts";
import { videoIcon } from "./icons.ts";
import { prefersReducedMotion, springAnimate } from "./spring.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const WHEEL_SIZE = 240;
const WHEEL_CENTER = WHEEL_SIZE / 2;
const WHEEL_RADIUS = 110;
const LABEL_RADIUS = 72;
const SPIN_MS = 2200;

const SLICE_COLORS = [
  "#2a3f7e",
  "#413280",
  "#1e5c6b",
  "#7b3f00",
  "#5a2a82",
  "#c47f00",
  "#8e245d",
  "#1b6b46",
];

export interface WheelModalOptions {
  initialState: WheelState;
  portalAds: boolean;
  reducedMotion?: boolean;
  spin: (mode: WheelSpinMode) => Promise<WheelSpinResponse | "unavailable" | "error">;
  onReward: (response: WheelSpinResponse) => void;
  onStateChange?: (state: WheelState) => void;
}

export interface WheelModal {
  dialog: HTMLDialogElement;
  open: (state?: WheelState) => void;
  close: () => void;
  dispose: () => void;
}

export function wheelTargetAngle(
  sliceIndex: number,
  sliceCount = WHEEL_SLICES.length,
  currentTurns = 0,
): number {
  const safeCount = Math.max(1, sliceCount);
  const safeIndex = ((sliceIndex % safeCount) + safeCount) % safeCount;
  const arc = 360 / safeCount;
  const centerClockwise = (safeIndex + 0.5) * arc;
  const offset = (360 - centerClockwise) % 360;
  return (currentTurns + 5) * 360 + offset;
}

function shortSliceLabel(slice: WheelSlice): string {
  switch (slice.kind) {
    case "coins":
      return `+${slice.amount}`;
    case "cosmetic":
      return "MYSTERY";
    case "boost":
      return "2× COINS";
  }
}

function buildWheelSvg(slices: readonly WheelSlice[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`);
  svg.setAttribute("class", "wheel-svg");
  svg.setAttribute("aria-hidden", "true");

  const arcRad = (Math.PI * 2) / slices.length;
  slices.forEach((slice, index) => {
    const start = -Math.PI / 2 + index * arcRad;
    const end = start + arcRad;
    const mid = start + arcRad / 2;
    const x1 = WHEEL_CENTER + Math.cos(start) * WHEEL_RADIUS;
    const y1 = WHEEL_CENTER + Math.sin(start) * WHEEL_RADIUS;
    const x2 = WHEEL_CENTER + Math.cos(end) * WHEEL_RADIUS;
    const y2 = WHEEL_CENTER + Math.sin(end) * WHEEL_RADIUS;

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute(
      "d",
      `M ${WHEEL_CENTER} ${WHEEL_CENTER} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${WHEEL_RADIUS} ${WHEEL_RADIUS} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
    );
    path.setAttribute("fill", SLICE_COLORS[index % SLICE_COLORS.length]!);
    path.setAttribute("stroke", "#1b1b1f");
    path.setAttribute("stroke-width", "2.5");
    svg.append(path);

    const lx = WHEEL_CENTER + Math.cos(mid) * LABEL_RADIUS;
    const ly = WHEEL_CENTER + Math.sin(mid) * LABEL_RADIUS;
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("x", lx.toFixed(1));
    text.setAttribute("y", ly.toFixed(1));
    text.setAttribute("fill", slice.id === "coins-250" ? "#ffe066" : "#ffffff");
    text.setAttribute("font-size", slice.kind === "coins" ? "15" : "11");
    text.setAttribute("font-weight", "800");
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    const deg = (mid * 180) / Math.PI + 90;
    text.setAttribute("transform", `rotate(${deg.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})`);
    text.textContent = shortSliceLabel(slice);
    svg.append(text);
  });

  const hub = document.createElementNS(SVG_NS, "circle");
  hub.setAttribute("cx", String(WHEEL_CENTER));
  hub.setAttribute("cy", String(WHEEL_CENTER));
  hub.setAttribute("r", "18");
  hub.setAttribute("fill", "#ffc21a");
  hub.setAttribute("stroke", "#1b1b1f");
  hub.setAttribute("stroke-width", "4");
  svg.append(hub);
  return svg;
}

export function wheelActionState(
  state: Pick<WheelState, "freeAvailable" | "adSpinsLeft">,
  portalAds: boolean,
): { showFree: boolean; showAd: boolean; showEmpty: boolean } {
  const showFree = state.freeAvailable;
  const showAd = !state.freeAvailable && portalAds && state.adSpinsLeft > 0;
  return { showFree, showAd, showEmpty: !showFree && !showAd };
}

export function wheelRewardMessage(reward: WheelReward): string {
  switch (reward.kind) {
    case "coins":
      return `Won +${reward.amount} Cab Coins! (${reward.label})`;
    case "cosmetic":
      return `Unlocked ${reward.name}!`;
    case "boost":
      return `Won 2× Cab Coins for ${reward.shifts} shift${reward.shifts === 1 ? "" : "s"}!`;
  }
}

export function createWheelModal(options: WheelModalOptions): WheelModal {
  let state = options.initialState;
  let spinning = false;
  let turns = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const slices = state.slices.length > 0 ? state.slices : WHEEL_SLICES;
  const svg = buildWheelSvg(slices);
  const result = el("p", { class: "wheel-result ink", role: "status" });
  const freeBtn = el(
    "button",
    { type: "button", class: "btn btn-primary wheel-spin-free" },
    "Spin Free!",
  );
  const adBtn = el(
    "button",
    { type: "button", class: "btn btn-reward wheel-spin-ad" },
    videoIcon("results-double-icon"),
    "Spin Again",
  );
  const emptyNote = el("p", { class: "muted wheel-empty" }, "Come back tomorrow for a free spin!");
  const closeBtn = el("button", { type: "button", class: "btn wheel-close" }, "Close");

  const dialog = el(
    "dialog",
    { class: "panel modal-card wheel-modal", "aria-labelledby": "wheel-title" },
    el("p", { class: "results-kicker ink" }, "Daily Bonus"),
    el("h2", { id: "wheel-title", class: "results-title ink" }, "Mystery Wheel"),
    el(
      "div",
      { class: "wheel-stage" },
      el("span", { class: "wheel-pointer", "aria-hidden": "true" }, "▼"),
      svg,
    ),
    result,
    el("div", { class: "wheel-actions" }, freeBtn, adBtn, emptyNote, closeBtn),
  );

  function closeDialog(): void {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    dialog.removeAttribute("open");
  }

  function renderButtons(): void {
    const { showFree, showAd, showEmpty } = wheelActionState(state, options.portalAds);
    freeBtn.hidden = !showFree;
    freeBtn.disabled = spinning || !showFree;

    adBtn.hidden = !showAd;
    adBtn.disabled = spinning || !showAd;
    if (showAd) {
      adBtn.replaceChildren(
        videoIcon("results-double-icon"),
        `Spin Again (${state.adSpinsLeft} left)`,
      );
    }

    emptyNote.hidden = !showEmpty;
    closeBtn.disabled = spinning;
  }

  async function triggerSpin(mode: WheelSpinMode): Promise<void> {
    if (spinning) return;
    spinning = true;
    setText(result, "");
    renderButtons();
    const outcome = await options.spin(mode);
    if (outcome === "unavailable" || outcome === "error") {
      spinning = false;
      setText(
        result,
        outcome === "unavailable" ? "No ad available right now" : "Couldn't spin right now.",
      );
      renderButtons();
      return;
    }

    const angle = wheelTargetAngle(outcome.sliceIndex, slices.length, turns);
    turns += 6;
    const reduced = options.reducedMotion ?? prefersReducedMotion();
    svg.style.transform = `rotate(${angle}deg)`;

    const finish = () => {
      timer = undefined;
      spinning = false;
      state = {
        ...state,
        freeAvailable: outcome.freeAvailable,
        adSpinsLeft: outcome.adSpinsLeft,
      };
      setText(result, wheelRewardMessage(outcome.reward));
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
      renderButtons();
    };

    if (reduced) {
      finish();
    } else {
      timer = setTimeout(finish, SPIN_MS);
    }
  }

  freeBtn.addEventListener("click", () => void triggerSpin("free"));
  adBtn.addEventListener("click", () => void triggerSpin("ad"));
  closeBtn.addEventListener("click", () => {
    if (!spinning) closeDialog();
  });
  dialog.addEventListener("cancel", (event) => {
    if (spinning) event.preventDefault();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && !spinning) closeDialog();
  });

  renderButtons();

  return {
    dialog,
    open(next?: WheelState) {
      if (next) state = next;
      setText(result, "");
      renderButtons();
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      if (!(options.reducedMotion ?? false)) {
        springAnimate(
          dialog,
          (s) => ({
            opacity: Math.min(1, s * 2.2),
            transform: `scale(${(0.86 + s * 0.14).toFixed(3)})`,
          }),
          { duration: 360, stiffness: 320, damping: 16 },
        );
      }
      const primary = !freeBtn.hidden ? freeBtn : !adBtn.hidden ? adBtn : closeBtn;
      primary.focus?.();
    },
    close() {
      closeDialog();
    },
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      dialog.remove();
    },
  };
}
