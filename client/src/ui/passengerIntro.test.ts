import { afterEach, describe, expect, it, vi } from "vitest";
import {
  passengerIntroDetail,
  passengerIntroView,
  pendingPassengerIntros,
} from "./passengerIntro.ts";

interface MockNode {
  tag: string;
  textContent: string;
  attrs: Map<string, string>;
  children: unknown[];
  animate: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  click: () => void;
  getAttribute: (k: string) => string | null;
}

function setupMockDom() {
  const elements: MockNode[] = [];
  const makeElement = (tag: string) => {
    const attrs = new Map<string, string>();
    const listeners = new Map<string, Set<() => void>>();
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    const node: MockNode & {
      setAttribute: (k: string, v: string) => void;
      append: (...items: unknown[]) => void;
      addEventListener: (event: string, fn: () => void) => void;
      removeEventListener: (event: string, fn: () => void) => void;
    } = {
      tag,
      textContent: "",
      attrs,
      children: [],
      animate,
      cancel,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      append: (...items: unknown[]) => {
        node.children.push(...items);
        for (const item of items) {
          if (typeof item === "string") node.textContent += item;
          else if (item && typeof item === "object" && "textContent" in item) {
            node.textContent += String((item as { textContent: string }).textContent);
          }
        }
      },
      addEventListener: (event: string, fn: () => void) => {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
      },
      removeEventListener: (event: string, fn: () => void) => {
        listeners.get(event)?.delete(fn);
      },
      click: () => {
        for (const fn of listeners.get("click") ?? []) fn();
      },
    };
    elements.push(node);
    return node;
  };

  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: (tag: string) => makeElement(tag),
    createElementNS: (_ns: string, tag: string) => makeElement(tag),
  } as unknown as Document;

  return {
    elements,
    restore: () => {
      globalThis.document = previousDocument;
    },
  };
}

describe("pendingPassengerIntros", () => {
  it("returns empty when rank did not increase", () => {
    expect(pendingPassengerIntros(2, 2, [])).toEqual([]);
    expect(pendingPassengerIntros(undefined, 2, [])).toEqual([]);
  });

  it("queues newly unlocked passenger types across single and multi-tier jumps", () => {
    expect(pendingPassengerIntros(1, 2, [])).toEqual(["thrill"]);
    expect(pendingPassengerIntros(1, 4, [])).toEqual(["thrill", "tourist", "group"]);
    expect(pendingPassengerIntros(1, 5, ["thrill", "group"])).toEqual(["tourist", "nervous"]);
  });
});

describe("passengerIntroView", () => {
  const previousWindow = globalThis.window;

  afterEach(() => {
    vi.useRealTimers();
    globalThis.window = previousWindow;
  });

  it("renders accent, tier reward badge, rule copy, and wires the CTA", () => {
    const dom = setupMockDom();
    try {
      const onContinue = vi.fn();
      const view = passengerIntroView("thrill", { index: 0, total: 1, onContinue });
      expect(view.card.getAttribute("role") ?? dom.elements.at(-1)?.attrs.get("role")).toBe(
        "dialog",
      );
      expect(dom.elements.some((e) => e.textContent.includes("T2 CRUISER REWARD"))).toBe(true);
      expect(
        dom.elements.some((e) => e.textContent.includes(passengerIntroDetail("thrill").rulePitch)),
      ).toBe(true);
      (view.focus as unknown as { click: () => void }).click();
      expect(onContinue).toHaveBeenCalledTimes(1);
      view.dispose();
    } finally {
      dom.restore();
    }
  });

  it("runs card entrance immediately and staggers badge, medallion, and copy springs", () => {
    vi.useFakeTimers();
    const dom = setupMockDom();
    try {
      const view = passengerIntroView("tourist", { index: 0, total: 1, onContinue: vi.fn() });
      const cardNode = view.card as unknown as MockNode;
      expect(cardNode.animate).toHaveBeenCalledTimes(1);

      const totalCalls = () =>
        dom.elements.reduce((sum, el) => sum + el.animate.mock.calls.length, 0);
      expect(totalCalls()).toBe(1);

      vi.advanceTimersByTime(60);
      expect(totalCalls()).toBe(2);

      vi.advanceTimersByTime(50);
      expect(totalCalls()).toBe(3);

      vi.advanceTimersByTime(60);
      expect(totalCalls()).toBe(6);

      view.dispose();
      expect(dom.elements.some((el) => el.cancel.mock.calls.length > 0)).toBe(true);
    } finally {
      dom.restore();
    }
  });

  it("skips spring animations when prefers-reduced-motion matches", () => {
    vi.useFakeTimers();
    const dom = setupMockDom();
    globalThis.window = {
      matchMedia: () => ({ matches: true }),
    } as unknown as Window & typeof globalThis;

    try {
      const view = passengerIntroView("group", { index: 0, total: 1, onContinue: vi.fn() });
      vi.advanceTimersByTime(300);
      expect(dom.elements.every((el) => el.animate.mock.calls.length === 0)).toBe(true);
      view.dispose();
    } finally {
      dom.restore();
    }
  });
});
