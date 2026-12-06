import {
  COUNTS,
  VARIANTS,
  type CrowdCount,
  type CrowdParams,
  type CrowdVariant,
} from "./crowdParams.ts";

const VARIANT_LABELS: Record<CrowdVariant, string> = {
  morph: "A morph",
  vat: "B VAT",
  static: "C static",
};

export interface HudActions {
  variant(variant: CrowdVariant): void;
  count(count: CrowdCount): void;
  shadows(on: boolean): void;
  copy(): void;
}

export interface Hud {
  show(params: CrowdParams): void;
  readout(fps: string, lines: readonly string[]): void;
  summary(text: string): void;
  copied(ok: boolean): void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

export function createHud(actions: HudActions, shadowsAvailable: boolean, caps: string): Hud {
  const readout = element("section", "crowd-readout", document.body);
  const fps = element("div", "crowd-fps", readout);
  const lines = [0, 1, 2].map(() => element("div", "crowd-line", readout));
  const details = element("details", "crowd-details", readout);
  element("summary", "", details).textContent = "Device";
  element("pre", "crowd-caps", details).textContent = caps;
  details.open = true;

  const summary = element("textarea", "crowd-summary", document.body);
  summary.readOnly = true;
  summary.hidden = true;

  const controls = element("section", "crowd-controls", document.body);
  const button = (label: string, onPress: () => void): HTMLButtonElement => {
    const node = element("button", "", controls);
    node.type = "button";
    node.textContent = label;
    node.addEventListener("click", onPress);
    return node;
  };
  const variants = VARIANTS.map((variant) =>
    button(VARIANT_LABELS[variant], () => actions.variant(variant)),
  );
  const shadows = button("Shadows", () =>
    actions.shadows(shadows.getAttribute("aria-pressed") !== "true"),
  );
  shadows.disabled = !shadowsAvailable;
  const counts = COUNTS.map((count) => button(String(count), () => actions.count(count)));
  const copy = button("Copy results", actions.copy);

  let reset: ReturnType<typeof setTimeout> | undefined;
  return {
    show: (params) => {
      VARIANTS.forEach((variant, index) =>
        variants[index]!.setAttribute("aria-pressed", String(variant === params.variant)),
      );
      COUNTS.forEach((count, index) =>
        counts[index]!.setAttribute("aria-pressed", String(count === params.count)),
      );
      shadows.setAttribute("aria-pressed", String(params.shadows));
    },
    readout: (headline, rest) => {
      fps.textContent = headline;
      lines.forEach((line, index) => (line.textContent = rest[index] ?? ""));
    },
    summary: (text) => {
      summary.hidden = false;
      summary.value = text;
      summary.focus();
      summary.setSelectionRange(0, text.length);
    },
    copied: (ok) => {
      copy.textContent = ok ? "Copied" : "Long-press the line";
      clearTimeout(reset);
      reset = setTimeout(() => (copy.textContent = "Copy results"), 2500);
    },
  };
}
