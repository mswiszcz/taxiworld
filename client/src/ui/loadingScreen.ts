import { cityCard, type CityLabel } from "./cityCard.ts";
import { el, setText } from "./dom.ts";

const TIPS = [
  "Stop next to a waving customer to pick them up.",
  "Speedy drop-offs add 5 s to your shift clock.",
  "Drift, jump and near-miss traffic for style tips.",
  "Ram a rival cab to poach their passenger.",
  "The richest cab wears the crown. Poach it for a bounty.",
  "Grab a parcel for an item, then press Q to use it.",
  "Taxis don't swim. Use the bridges.",
  "Hold Shift to burn nitro.",
];
const TIP_SECONDS = 3200;
export const WARM_PROGRESS = 0.94;

export class LoadingScreen {
  readonly root: HTMLElement;
  private readonly fill = el("span", { class: "loading-fill" });
  private readonly bar = el(
    "div",
    {
      class: "loading-bar",
      role: "progressbar",
      "aria-label": "Loading London",
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": 0,
    },
    this.fill,
  );
  private readonly status = el("p", { class: "loading-status ink" }, "Calling the dispatcher…");
  private readonly tip = el("p", { class: "loading-tip" });
  private readonly actions = el("div", { class: "loading-actions" });
  private tipIndex = Math.floor(Math.random() * TIPS.length);
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(place?: CityLabel) {
    this.root = el(
      "div",
      { class: "screen loading" },
      el(
        "div",
        { class: "loading-card" },
        el(
          "h1",
          { class: "logo loading-logo", "aria-label": "Taxiworld" },
          el("span", { class: "logo-taxi ink", "aria-hidden": "true" }, "Taxi"),
          el("span", { class: "logo-world ink", "aria-hidden": "true" }, "world"),
        ),
        cityCard(place),
        this.status,
        this.bar,
        el(
          "div",
          { class: "loading-tip-wrap" },
          el("span", { class: "loading-tip-label ink" }, "Tip"),
          this.tip,
        ),
        this.actions,
      ),
    );
    this.showTip();
    this.timer = setInterval(() => {
      this.tipIndex = (this.tipIndex + 1) % TIPS.length;
      this.showTip();
    }, TIP_SECONDS);
  }

  progress(fraction: number, status: string): void {
    const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
    this.fill.style.transform = `scaleX(${(percent / 100).toFixed(2)})`;
    this.bar.setAttribute("aria-valuenow", String(percent));
    setText(this.status, status);
  }

  fail(message: string, action: HTMLElement): void {
    this.root.classList.add("is-failed");
    setText(this.status, message);
    this.status.setAttribute("role", "alert");
    this.actions.replaceChildren(action);
    action.focus();
  }

  dispose(): void {
    clearInterval(this.timer);
    this.root.remove();
  }

  private showTip(): void {
    this.tip.classList.remove("is-new");
    void this.tip.offsetWidth;
    this.tip.classList.add("is-new");
    setText(this.tip, TIPS[this.tipIndex]!);
  }
}
