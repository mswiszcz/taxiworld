import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RUSH_PASS_PREMIUM_PRICE_LABEL,
  RUSH_PASS_TIERS,
  cumulativeXpForTier,
  currentRushSeason,
  rushPassProgress,
  type RushPassState,
} from "@taxiworld/shared";
import { renderRushPassPanel } from "./rushPassView.ts";

interface MockNode {
  tag: string;
  className: string;
  textContent: string;
  disabled: boolean;
  attrs: Map<string, string>;
  classes: Set<string>;
  children: MockNode[];
  setAttribute: (k: string, v: string) => void;
  append: (...items: (MockNode | string | null | undefined | false)[]) => void;
  addEventListener: (event: string, fn: () => void) => void;
  click: () => void;
}

function setupDom() {
  const all: MockNode[] = [];
  const make = (tag: string): MockNode => {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    let currentClassName = "";
    const listeners = new Map<string, Set<() => void>>();
    const node: MockNode = {
      tag,
      get className() {
        return currentClassName;
      },
      set className(v: string) {
        currentClassName = v;
        classes.clear();
        for (const cls of v.split(/\s+/).filter(Boolean)) classes.add(cls);
      },
      textContent: "",
      disabled: false,
      attrs,
      classes,
      children: [],
      setAttribute(k, v) {
        if (k === "class") node.className = v;
        attrs.set(k, v);
      },
      append(...items) {
        for (const item of items) {
          if (!item) continue;
          if (typeof item === "string") node.textContent += item;
          else {
            node.children.push(item);
            node.textContent += item.textContent;
          }
        }
      },
      addEventListener(event, fn) {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
      },
      click() {
        for (const fn of listeners.get("click") ?? []) fn();
      },
    };
    all.push(node);
    return node;
  };
  const prevDoc = globalThis.document;
  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) => make(tag),
  };
  return {
    all,
    restore: () => {
      (globalThis as unknown as { document: unknown }).document = prevDoc;
    },
  };
}

function makePassState(): RushPassState {
  const xp = cumulativeXpForTier(2);
  const season = currentRushSeason(new Date("2026-12-11T12:00:00Z"));
  return {
    ...season,
    xp,
    ...rushPassProgress(xp),
    premiumUnlocked: false,
    claimedFree: [1],
    claimedPremium: [],
    tiers: RUSH_PASS_TIERS,
  };
}

let restoreDom: (() => void) | undefined;
afterEach(() => {
  restoreDom?.();
  restoreDom = undefined;
});

describe("renderRushPassPanel supportsIap gating", () => {
  it("renders only the free 30-tier track with zero Premium IAP UI when supportsIap is false (Poki)", async () => {
    const dom = setupDom();
    restoreDom = dom.restore;
    const onClaim = vi.fn().mockResolvedValue(undefined);

    const nodes = renderRushPassPanel(makePassState(), {
      supportsIap: false,
      onClaim,
    });
    const combinedText = nodes.map((n) => n.textContent).join(" ");

    expect(dom.all.filter((n) => n.classes.has("rush-tier-card"))).toHaveLength(30);
    expect(dom.all.filter((n) => n.classes.has("is-premium"))).toHaveLength(0);
    expect(dom.all.filter((n) => n.classes.has("rush-premium-banner"))).toHaveLength(0);
    expect(combinedText).not.toContain(RUSH_PASS_PREMIUM_PRICE_LABEL);

    // Tier 2 free is claimable
    const claimBtn = dom.all.find((n) => n.classes.has("rush-claim-btn"))!;
    expect(claimBtn.attrs.get("data-tier")).toBe("2");
    expect(claimBtn.attrs.get("data-track")).toBe("free");
    claimBtn.click();
    expect(onClaim).toHaveBeenCalledWith(2, "free");
  });

  it("renders both Free + Premium tracks and the Premium IAP banner when supportsIap is true", () => {
    const dom = setupDom();
    restoreDom = dom.restore;
    const onUnlockPremium = vi.fn();

    const nodes = renderRushPassPanel(makePassState(), {
      supportsIap: true,
      onClaim: vi.fn().mockResolvedValue(undefined),
      onUnlockPremium,
    });
    const combinedText = nodes.map((n) => n.textContent).join(" ");

    expect(dom.all.filter((n) => n.classes.has("is-premium"))).toHaveLength(30);
    expect(dom.all.filter((n) => n.classes.has("rush-premium-banner"))).toHaveLength(1);
    expect(combinedText).toContain(RUSH_PASS_PREMIUM_PRICE_LABEL);

    const premBtn = dom.all.find((n) => n.classes.has("rush-premium-btn"))!;
    premBtn.click();
    expect(onUnlockPremium).toHaveBeenCalledOnce();
  });
});
