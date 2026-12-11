import { afterEach, describe, expect, it, vi } from "vitest";
import { STREAK_REWARDS, type StreakState } from "@taxiworld/shared";
import { createStreakModal, shouldAutoOpenStreak } from "./streakModal.ts";

interface MockNode {
  tag: string;
  className: string;
  textContent: string;
  hidden: boolean;
  disabled: boolean;
  open: boolean;
  children: MockNode[];
  attrs: Map<string, string>;
  classes: Set<string>;
  setAttribute: (k: string, v: string) => void;
  removeAttribute: (k: string) => void;
  append: (...items: (MockNode | string | null | undefined | false)[]) => void;
  replaceChildren: (...items: (MockNode | string | null | undefined | false)[]) => void;
  addEventListener: (event: string, fn: (event?: unknown) => void) => void;
  showModal: () => void;
  close: () => void;
  remove: () => void;
  focus: () => void;
  click: () => void;
}

function setupDom() {
  const all: MockNode[] = [];
  const make = (tag: string): MockNode => {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    let currentClassName = "";
    const listeners = new Map<string, Set<(event?: unknown) => void>>();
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
      hidden: false,
      disabled: false,
      open: false,
      children: [],
      attrs,
      classes,
      setAttribute(k, v) {
        if (k === "class") node.className = v;
        if (k === "open") node.open = true;
        attrs.set(k, v);
      },
      removeAttribute(k) {
        if (k === "open") node.open = false;
        attrs.delete(k);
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
      replaceChildren(...items) {
        node.children = [];
        node.textContent = "";
        node.append(...items);
      },
      addEventListener(event, fn) {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
      },
      showModal() {
        node.open = true;
      },
      close() {
        node.open = false;
      },
      remove: vi.fn(),
      focus: vi.fn(),
      click() {
        for (const fn of listeners.get("click") ?? []) fn({ target: node });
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

function makeState(overrides: Partial<StreakState> = {}): StreakState {
  return {
    today: "2026-12-11",
    activeDayIndex: 0,
    claimedToday: false,
    canClaim: true,
    graceUsed: false,
    reset: false,
    lastClaimedDate: null,
    rewards: STREAK_REWARDS,
    ...overrides,
  };
}

let restoreDom: (() => void) | undefined;
afterEach(() => {
  restoreDom?.();
  restoreDom = undefined;
});

describe("shouldAutoOpenStreak", () => {
  it("opens once per UTC day when claimable outside party invites", () => {
    const state = makeState();
    expect(shouldAutoOpenStreak({ state, party: false, lastAutoShownDay: null })).toBe(true);
    expect(shouldAutoOpenStreak({ state, party: false, lastAutoShownDay: "2026-12-10" })).toBe(
      true,
    );
    expect(shouldAutoOpenStreak({ state, party: false, lastAutoShownDay: "2026-12-11" })).toBe(
      false,
    );
    expect(shouldAutoOpenStreak({ state, party: true, lastAutoShownDay: null })).toBe(false);
    expect(
      shouldAutoOpenStreak({
        state: makeState({ canClaim: false, claimedToday: true }),
        party: false,
        lastAutoShownDay: null,
      }),
    ).toBe(false);
  });
});

describe("createStreakModal", () => {
  it("renders all 7 days and claims today's reward", async () => {
    const dom = setupDom();
    restoreDom = dom.restore;

    const claimedState = makeState({
      claimedToday: true,
      canClaim: false,
      lastClaimedDate: "2026-12-11",
    });
    const claim = vi.fn().mockResolvedValue({
      claimedDayIndex: 0,
      reward: { kind: "coins", amount: 100, label: "100 Coins" },
      state: claimedState,
      shop: {},
    });
    const onReward = vi.fn();
    const modal = createStreakModal({
      initialState: makeState({ graceUsed: true }),
      reducedMotion: true,
      claim,
      onReward,
    });

    modal.open();
    const grid = dom.all.find((n) => n.classes.has("streak-grid"))!;
    expect(grid.children).toHaveLength(7);

    const claimBtn = dom.all.find((n) => n.classes.has("streak-claim-btn"))!;
    expect(claimBtn.hidden).toBe(false);
    claimBtn.click();

    await vi.waitFor(() => expect(onReward).toHaveBeenCalledOnce());
    expect(claimBtn.hidden).toBe(true);
    const resultEl = dom.all.find((n) => n.classes.has("streak-result"))!;
    expect(resultEl.textContent).toContain("+100 Cab Coins");
  });
});
